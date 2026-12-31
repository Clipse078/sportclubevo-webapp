// Exact-candidate, signed-in browser verification. No operational DB or credentials.
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { chromium, type Page } from "playwright";
import { assertSafeVerificationDatabase, assertVerificationMutationAuthorized } from "@/lib/test/safe-verification-database";
import type { Inventory } from "@/lib/club-operations/inventory";
import {
  SCE_DS2_07G_VERIFICATION_TENANT_ID as tenantId,
  SCE_DS2_07G_VERIFICATION_PERSONA_EMAIL as email,
  SCE_DS2_07G_VERIFICATION_FIXTURE_IDS as ids,
} from "@/lib/design-system/sce-ds2-07g-verification-fixture-constants";

const base="http://127.0.0.1:3000";
const path="/vereinsleitung/material";

const password=process.env.SCE_DS2_07G_VERIFICATION_PERSONA_PASSWORD;
assert(password && process.env.APP_ENV==="local" && process.env.CI==="true");
assertVerificationMutationAuthorized();
const dbUrl=assertSafeVerificationDatabase();
assert.equal(process.env.DATABASE_URL,dbUrl);
assert.equal(process.env.DIRECT_URL,dbUrl);
const pool=new Pool({connectionString:dbUrl});
const db=new PrismaClient({adapter:new PrismaPg(pool)});

async function login(page:Page, account:string){
  const csrf=await page.request.get(base+"/api/auth/csrf");
  assert(csrf.ok());
  const token=(await csrf.json()).csrfToken;
  const response=await page.request.post(base+"/api/auth/callback/credentials",{form:{csrfToken:token,email:account,password:password!,json:"true"}});
  assert(response.ok());
  const session=await page.request.get(base+"/api/auth/session");
  const body=await session.json();
  assert(body?.user?.email===account,"Expected real signed-in fixture account");
}
async function fit(page:Page,width:number){
  await page.setViewportSize({width,height:900});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),"Horizontal overflow at "+width);
}

async function main(){
  const actor=await db.user.findUniqueOrThrow({where:{email},select:{id:true}});
  await db.role.update({where:{id:ids.clubAdminRoleId},data:{canAccessVereinsleitung:true}});
  const permissions=await db.permission.findMany({where:{key:{in:["finance.view","finance.admin"]}},select:{id:true,key:true}});
  assert.equal(permissions.length,2);
  await db.rolePermission.createMany({data:permissions.map(p=>({roleId:ids.clubAdminRoleId,permissionId:p.id})),skipDuplicates:true});
  await db.season.create({data:{id:"supplier-fixture-season",key:"supplier-fixture-season",name:"Synthetic Procurement 2026/27",startDate:new Date("2026-07-01"),endDate:new Date("2027-06-30")}});
  for(const [id,name] of [["supplier-team-a","Synthetic Team A"],["supplier-team-b","Synthetic Team B"]]){
    await db.team.create({data:{id,tenantId,slug:id,name,category:"JUNIOREN",isActive:true}});
    await db.teamSeason.create({data:{id:id+"-season",teamId:id,seasonId:"supplier-fixture-season",displayName:"Synthetic Procurement 2026/27"}});
  }
  const body:Inventory={title:"Synthetic Training Ball",category:"",location:"",note:"Private fixture note",minimum:0,archived:false,detail:"",stock:{total:2,repair:0,loans:{}},kitTargets:[{teamSeasonId:"supplier-team-a-season",minimum:2,target:4},{teamSeasonId:"supplier-team-b-season",minimum:2,target:5}]};
  await db.$executeRaw`INSERT INTO "ClubOperation"(tenant,id,kind,revision,body,actor,action) VALUES(${tenantId},'supplier-fixture-ball','stock',1,${JSON.stringify(body)}::jsonb,${actor.id},'Synthetic fixture')`;
  for(const [id,name,supplier,archived] of [["supplier-preview-one","Synthetic Supplier",true,false],["supplier-preview-old","Synthetic Archived",true,true],["supplier-preview-customer","Synthetic Customer",false,false]] as const){
    await db.clubFinanceParty.create({data:{tenantId,id,identity:id,name,email:"private@example.test",address:{street:"Private address"},customer:!supplier,supplier,archived,updatedBy:actor.id}});
  }
  const getCount=async()=>Number((await db.$queryRaw<{count:bigint}[]>`SELECT COUNT(*) as count FROM "ClubOperation" WHERE tenant=${tenantId}`)[0].count);
  await db.financeConfiguration.upsert({where:{tenantId},create:{tenantId,baseCurrency:"CHF"},update:{baseCurrency:"CHF"}});
  await db.financeCommitmentApprovalPolicy.upsert({where:{tenantId},create:{tenantId,enabled:true,thresholdAmountMinor:15000,thresholdCurrency:"CHF"},update:{enabled:true,thresholdAmountMinor:15000,thresholdCurrency:"CHF"}});
  const ledgerCounts=async()=>[await getCount(),await db.financeCommitment.count({where:{tenantId}}),await db.financeActualEntry.count({where:{tenantId}})];
  const before=await getCount(),financialBefore=await ledgerCounts();
  mkdirSync(".tmp/supplier-quote-auth",{recursive:true});
  const browser=await chromium.launch({headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1440,height:900},locale:"de-CH"});
    await page.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    await login(page,email);
    await page.goto(base+path);
    await page.getByRole("link",{name:"Lieferantenentwürfe",exact:true}).click();
    await page.waitForURL(url=>url.pathname===path&&url.searchParams.get("sicht")==="lieferanten");
    await page.getByRole("heading",{name:"Lieferantenentwürfe"}).waitFor();
    const first=page.getByLabel("Lieferant Synthetic Training Ball Synthetic Team A Synthetic Procurement 2026/27",{exact:true});
    assert.equal(await first.locator("option").filter({hasText:"Synthetic Archived"}).count(),0);
    assert.equal(await first.locator("option").filter({hasText:"Synthetic Customer"}).count(),0);
    await first.selectOption("supplier-preview-one");
    const a=page.getByLabel("Menge Synthetic Training Ball Synthetic Team A Synthetic Procurement 2026/27",{exact:true});
    const b=page.getByLabel("Menge Synthetic Training Ball Synthetic Team B Synthetic Procurement 2026/27",{exact:true});
    await a.fill("4");await b.fill("5");
    assert(await page.getByRole("button",{name:"Entwurf prüfen"}).isDisabled());
    await a.fill("3");await b.fill("4");
    await page.getByRole("button",{name:"Entwurf prüfen"}).click();
    const preview=page.getByRole("region",{name:"Geprüfte Lieferantenvorschau"});
    await preview.getByRole("heading",{name:"Synthetic Supplier"}).waitFor();
    const products=preview.getByRole("region",{name:"Artikelvorschau"});
    await products.getByText("7",{exact:true}).waitFor();
    const content=await products.innerText();assert(!content.includes("Team")&&!content.includes("Private")&&!content.includes("example.test"));
    await preview.getByText("Interne Bedarfszuordnung",{exact:true}).click();
    await preview.getByText(/Synthetic Team A/).waitFor();
    for(const width of [1440,390]){await fit(page,width);await page.screenshot({path:".tmp/supplier-quote-auth/supplier-"+width+".png",fullPage:true});}
    const quote=preview.getByRole("region",{name:"Angebotsprüfung Synthetic Supplier",exact:true});
    const amount=quote.getByLabel("Bruttobetrag Synthetic Supplier",{exact:true});
    const currency=quote.getByLabel("Währung Synthetic Supplier",{exact:true});
    const evaluate=quote.getByRole("button",{name:"Freigabegrenze prüfen",exact:true});
    await amount.fill("149,99");await currency.fill("CHF");await evaluate.click();
    await quote.getByText("Unter der Freigabegrenze",{exact:true}).waitFor();
    await amount.fill("150.00");await evaluate.click();
    await quote.getByText("Unabhängige Freigabe einplanen",{exact:true}).waitFor();
    await currency.fill("EUR");await evaluate.click();
    await quote.getByText("Währungsabweichung – unabhängige Freigabe einplanen",{exact:true}).waitFor();
    await currency.fill("CHF");
    await db.financeCommitmentApprovalPolicy.update({where:{tenantId},data:{enabled:false}});
    await evaluate.click();await quote.getByText("Tenant-Richtlinie deaktiviert",{exact:true}).waitFor();
    for(const width of [1440,390]){await fit(page,width);await page.screenshot({path:".tmp/supplier-quote-auth/quote-"+width+".png",fullPage:true});}
    await db.financeCommitmentApprovalPolicy.update({where:{tenantId},data:{enabled:true}});
    // The isolated fixture catalog does not seed every later commitment permission.
    // Seed the exact canonical permission, then exercise a real explicit DENY.
    const policyPermission=await db.permission.upsert({where:{key:"finance.commitment.view"},create:{key:"finance.commitment.view",name:"Finanzverpflichtungen anzeigen",module:"FINANCE",scope:"TENANT"},update:{},select:{id:true}});
    await db.userPermissionOverride.upsert({where:{tenantId_userId_permissionId:{tenantId,userId:actor.id,permissionId:policyPermission.id}},create:{tenantId,userId:actor.id,permissionId:policyPermission.id,effect:"DENY"},update:{effect:"DENY"}});
    await evaluate.click();await quote.getByRole("alert").getByText(/Berechtigung, Angebot oder Bedarf prüfen/).waitFor();
    assert.equal(await quote.getByText("Tenant-Richtlinie deaktiviert",{exact:true}).count(),0);
    await db.userPermissionOverride.delete({where:{tenantId_userId_permissionId:{tenantId,userId:actor.id,permissionId:policyPermission.id}}});
    await db.clubFinanceParty.update({where:{tenantId_id:{tenantId,id:"supplier-preview-one"}},data:{version:{increment:1}}});
    await evaluate.click();await quote.getByRole("alert").getByText(/Aktuelle Finanzwährung, Richtlinie, Bedarf oder Lieferant prüfen/).waitFor();
    assert.deepEqual(await ledgerCounts(),financialBefore);
    await page.getByRole("button",{name:"Entwurf prüfen"}).click();
    await page.getByRole("alert").getByText(/Bedarf, Lagerbestand oder Lieferant geändert/).waitFor();
    assert.equal(await getCount(),before);
    await db.rolePermission.deleteMany({where:{roleId:ids.clubAdminRoleId,permissionId:permissions.find(p=>p.key==="finance.admin")!.id}});
    const response=await page.goto(base+path+"?sicht=lieferanten");
    assert.equal(response?.status(),404);
    assert.equal(await page.getByText("Synthetic Supplier",{exact:true}).count(),0);
    assert.equal(await getCount(),before);
    console.log("PASS signed-in supplier quotation preview: actual canonical tenant policy below/exact boundary, currency mismatch, fresh policy disabled, explicit commitment source denial, stale supplier rejection, no financial or stock ledger writes, desktop/mobile.");
  }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{await db.$disconnect();await pool.end();});
