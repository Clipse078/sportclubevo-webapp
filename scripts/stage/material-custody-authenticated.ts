// Exact-candidate, signed-in browser verification. No operational DB or credentials.
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { chromium, type Page } from "playwright";
import { assertSafeVerificationDatabase, assertVerificationMutationAuthorized } from "@/lib/test/safe-verification-database";
import { hashPassword } from "@/lib/auth/password";
import {
  SCE_DS2_07G_VERIFICATION_TENANT_ID as tenantId,
  SCE_DS2_07G_VERIFICATION_USER_ID as userId,
  SCE_DS2_07G_VERIFICATION_PERSONA_EMAIL as email,
  SCE_DS2_07G_VERIFICATION_FIXTURE_IDS as ids,
} from "@/lib/design-system/sce-ds2-07g-verification-fixture-constants";

const base="http://127.0.0.1:3000";
const path="/vereinsleitung/material";
const team="custody-fixture-team";
const holder="team:"+team;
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
async function stock(){
  return db.$queryRaw<{id:string;revision:number;body:{stock:{total:number;repair:number;loans:Record<string,number>};batchId?:string}}[]>`
    SELECT DISTINCT ON (id) id, revision, body FROM "ClubOperation" WHERE tenant=${tenantId}
      AND kind='stock' AND id IN ('custody-fixture-ball','custody-fixture-shirt') ORDER BY id, revision DESC`;
}
async function main(){
  // Fixture-only role, already seeded by the existing isolated verifier.
  await db.role.update({where:{id:ids.clubAdminRoleId},data:{canAccessVereinsleitung:true}});
  await db.team.create({data:{id:team,tenantId,slug:team,name:"Synthetic Custody Team",category:"JUNIOREN",isActive:true}});
  const restricted="custody-restricted@example.test";
  await db.user.create({data:{id:"custody-restricted",email:restricted,firstName:"Synthetic",lastName:"Restricted",passwordHash:await hashPassword(password!),tenantId}});
  await db.tenantMembership.create({data:{tenantId,userId:"custody-restricted",isActive:true}});
  const restrictedRole=await db.role.create({data:{key:"custody-fixture-restricted-role",name:"Synthetic restricted role",scope:"TENANT",tenantId}});
  const teamsView=await db.permission.findUniqueOrThrow({where:{key:"teams.view"}});
  await db.rolePermission.create({data:{roleId:restrictedRole.id,permissionId:teamsView.id}});
  await db.userRole.create({data:{tenantId,userId:"custody-restricted",roleId:restrictedRole.id}});
  for(const [id,title] of [["custody-fixture-ball","Synthetic Ball"],["custody-fixture-shirt","Synthetic Shirt"]]){
    const body={title,category:"Synthetic",location:"Synthetic storage",note:"",detail:"",minimum:1,archived:false,stock:{total:10,repair:0,loans:{}},lots:[]};
    await db.$executeRaw`INSERT INTO "ClubOperation"(tenant,id,kind,revision,body,actor,action) VALUES(${tenantId},${id},'stock',1,${JSON.stringify(body)}::jsonb,${userId},'Fixture')`;
  }
  mkdirSync(".tmp/material-custody-auth",{recursive:true});
  const browser=await chromium.launch({headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1440,height:900},locale:"de-CH"});
    page.setDefaultTimeout(30000);
    // The browser never follows a request to an operational site or provider.
    await page.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    await login(page,email);
    await page.goto(base+path+"?batch=1&team="+team);
    await page.getByRole("heading",{name:"Sammelbuchung"}).waitFor();
    await page.getByTestId("team-custody-workspace").waitFor();
    await page.getByRole("heading",{name:"Synthetic Custody Team",exact:true}).waitFor();
    assert.equal(await page.getByRole("combobox",{name:"Team",exact:true}).inputValue(),holder);
    assert(await page.getByRole("combobox",{name:"Team",exact:true}).isDisabled());
    await page.getByRole("button",{name:"Verfügbaren Bestand laden"}).click();
    await page.getByRole("button",{name:/Synthetic Ball.*Hinzufügen/}).click();
    await page.getByRole("button",{name:/Synthetic Shirt.*Hinzufügen/}).click();
    await page.getByRole("button",{name:/Zur Buchung/}).click();
    assert.equal(await page.getByRole("button",{name:/Artikelauswahl/}).getAttribute("aria-expanded"),"false");
    assert.equal(await page.getByRole("button",{name:/Synthetic Ball.*Entfernen/}).isVisible(),false);
    await page.getByRole("button",{name:/Artikelauswahl/}).click();
    assert(await page.getByRole("button",{name:/Synthetic Ball.*Entfernen/}).isVisible());
    await page.getByRole("button",{name:/Zur Buchung/}).click();
    await page.getByRole("spinbutton",{name:/Menge/}).first().fill("3");
    const due=new Date(Date.now()+30*86400000).toISOString().slice(0,10);
    const dateField=page.getByRole("textbox",{name:"Rückgabe bis (TT.MM.JJJJ)",exact:true});
    await dateField.fill("31.02.2027");
    assert(await page.getByRole("button",{name:"Ausgabe bestätigen"}).isDisabled());
    await dateField.fill(due.split("-").reverse().join("."));
    for(const width of [1440,390]){
      await fit(page,width);
      await page.evaluate(()=>window.scrollTo(0,0));
      await page.screenshot({path:".tmp/material-custody-auth/issue-"+width+".png",fullPage:true});
    }
    await page.getByRole("button",{name:"Ausgabe bestätigen"}).click();
    await page.getByText("Sammelbuchung vollständig gespeichert.",{exact:true}).waitFor();
    const issued=await stock();
    assert.deepEqual(issued.map(row=>row.revision),[2,2]);
    assert.equal(issued[0].body.stock.loans[holder],3);
    assert.equal(issued[1].body.stock.loans[holder],1);
    assert(issued[0].body.batchId && issued[0].body.batchId===issued[1].body.batchId);
    assert(new URL(page.url()).searchParams.get("team")===team,"Successful booking stays in team context");
    await page.getByRole("heading",{name:"Synthetic Custody Team",exact:true}).waitFor();
    await page.getByRole("link",{name:"Rücknahme / Abgleich"}).click();
    await page.getByRole("button",{name:"Ausleihen laden"}).click();
    await page.getByRole("button",{name:/Synthetic Ball.*Hinzufügen/}).click();
    await page.getByRole("button",{name:/Zur Buchung/}).click();
    await page.getByRole("button",{name:"Weitere Teilrücknahme"}).click();
    await page.getByRole("textbox",{name:"Grund (Pflicht)"}).fill("Synthetic damage");
    await page.locator('dl[aria-label="Rücknahmeübersicht"]').waitFor();
    for(const width of [1440,390]){
      await fit(page,width);
      await page.evaluate(()=>window.scrollTo(0,0));
      await page.screenshot({path:".tmp/material-custody-auth/return-"+width+".png",fullPage:true});
    }
    await page.getByRole("button",{name:"Rücknahme bestätigen"}).click();
    await page.getByText("Sammelbuchung vollständig gespeichert.",{exact:true}).waitFor();
    const returned=await stock();
    assert.equal(returned[0].revision,3);
    assert.equal(returned[0].body.stock.loans[holder],1);
    assert.equal(returned[0].body.stock.repair,1);
    assert.equal(returned[1].revision,2);
    // A separate signed-in account without material authority must not
    // discover the stock editor by direct URL.
    const denied=await browser.newPage({viewport:{width:390,height:900}});
    await denied.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    await login(denied,restricted);
    await denied.goto(base+path+"?batch=1&team="+team);
    assert.equal(await denied.getByRole("heading",{name:"Sammelbuchung"}).count(),0);
    assert.equal(await denied.getByText("Synthetic Ball",{exact:true}).count(),0);
    console.log("Signed-in real application: issue, return, persisted revisions, two viewports and denied role verified.");
  }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1}).finally(async()=>{await db.$disconnect();await pool.end()});
