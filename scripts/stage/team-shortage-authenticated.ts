// Exact-candidate, signed-in browser verification. No operational DB or credentials.
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { chromium, type Page } from "playwright";
import { assertSafeVerificationDatabase, assertVerificationMutationAuthorized } from "@/lib/test/safe-verification-database";
import type { Inventory } from "@/lib/club-operations/inventory";
import {hashPassword} from "@/lib/auth/password";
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
  const trainerId="cart-fixture-trainer",trainerEmail="cart-trainer@example.test";
  await db.role.update({where:{id:ids.clubAdminRoleId},data:{canAccessVereinsleitung:true}});
  await db.user.create({data:{id:trainerId,email:trainerEmail,firstName:"Synthetic",lastName:"Trainer",passwordHash:await hashPassword(password!),tenantId}});
  await db.tenantMembership.create({data:{tenantId,userId:trainerId,isActive:true}});
  const role=await db.role.create({data:{id:"cart-fixture-role",key:"cart-fixture-role",name:"Synthetic trainer",scope:"TENANT",tenantId}});
  const teamView=await db.permission.findUniqueOrThrow({where:{key:"teams.view"}});
  await db.rolePermission.create({data:{roleId:role.id,permissionId:teamView.id}});
  await db.userRole.create({data:{tenantId,userId:trainerId,roleId:role.id}});
  await db.person.create({data:{id:"cart-fixture-person",tenantId,userId:trainerId,firstName:"Synthetic",lastName:"Trainer",isActive:true}});
  await db.season.updateMany({where:{isActive:true},data:{isActive:false}});
  await db.season.create({data:{id:"cart-fixture-season",key:"cart-fixture-season",name:"Synthetic Cart Season",isActive:true,startDate:new Date("2026-07-01"),endDate:new Date("2027-06-30")}});
  for(const [id,name] of [["cart-team-one","Synthetic Cart Team"],["cart-team-other","Synthetic Other Team"]]){
    await db.team.create({data:{id,tenantId,slug:id,name,category:"JUNIOREN",isActive:true}});
    await db.teamSeason.create({data:{id:id+"-season",teamId:id,seasonId:"cart-fixture-season",displayName:"Synthetic Cart Season"}});
  }
  const adminActor=await db.user.findUniqueOrThrow({where:{email},select:{id:true}});
  const finance=await db.permission.findMany({where:{key:{in:["finance.view","finance.admin"]}},select:{id:true}});
  assert.equal(finance.length,2);
  await db.rolePermission.createMany({data:finance.map(p=>({roleId:ids.clubAdminRoleId,permissionId:p.id})),skipDuplicates:true});
  await db.clubFinanceParty.create({data:{tenantId,id:"cart-supplier",identity:"cart-supplier",name:"Synthetic Cart Supplier",email:"private@example.test",address:{street:"Private address"},customer:false,supplier:true,archived:false,updatedBy:adminActor.id}});
  const assignment=await db.trainerTeamMember.create({data:{teamSeasonId:"cart-team-one-season",personId:"cart-fixture-person",status:"ACTIVE"}});
  for(const [id,title,scope] of [["cart-ball","Synthetic Ball","cart-team-one-season"],["cart-bib","Synthetic Bib","cart-team-one-season"],["cart-private","Synthetic Other Article","cart-team-other-season"]]){
    const body:Inventory={title,category:"Training",location:"Private store",note:"Private note",minimum:0,archived:false,detail:"",stock:{total:2,repair:0,loans:{}},kitTargets:[{teamSeasonId:scope,minimum:1,target:5}]};
    await db.$executeRaw`INSERT INTO "ClubOperation"(tenant,id,kind,revision,body,actor,action) VALUES(${tenantId},${id},'stock',1,${JSON.stringify(body)}::jsonb,${trainerId},'Synthetic fixture')`;
  }
  const read=()=>db.$queryRaw<{id:string;revision:number;body:Record<string,unknown>}[]>`SELECT id,revision,body FROM "ClubOperation" WHERE tenant=${tenantId} AND kind='request' AND body->>'type'='team-material-cart-v1' ORDER BY revision`;
  const stockBefore=await db.$queryRaw`SELECT id,revision,body FROM "ClubOperation" WHERE tenant=${tenantId} AND kind='stock' ORDER BY id,revision`;
  const teamPath="/dashboard/teams/cart-team-one/material";
  mkdirSync(".tmp/team-shortage-auth",{recursive:true});
  const browser=await chromium.launch({headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1440,height:900},locale:"de-CH"});
    await page.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    await login(page,trainerEmail);
    await page.goto(base+teamPath);
    await page.getByRole("region",{name:"Materialbedarf Warenkorb"}).waitFor();
    assert.equal(await page.getByText("Synthetic Other Article",{exact:true}).count(),0);
    assert.equal(await page.getByText("Private store",{exact:true}).count(),0);
    await page.getByLabel("Menge Synthetic Ball",{exact:true}).fill("4");
    await page.getByLabel("Menge Synthetic Bib",{exact:true}).fill("3");
    for(const width of [1440,390]){await fit(page,width);await page.screenshot({path:".tmp/team-shortage-auth/cart-"+width+".png",fullPage:true});}
    await page.getByRole("button",{name:"Materialbedarf einreichen"}).click();
    await page.getByRole("region",{name:"Eingereichter Materialbedarf"}).waitFor();
    const rows=await read();assert.equal(rows.length,1);assert.equal(rows[0].body.orderOwner,trainerId);assert.equal(rows[0].body.cartState,"submitted");assert(!("owner" in rows[0].body)&&!("reviewer" in rows[0].body));assert.equal((rows[0].body.lines as unknown[]).length,2);
    assert.deepEqual(await db.$queryRaw`SELECT id,revision,body FROM "ClubOperation" WHERE tenant=${tenantId} AND kind='stock' ORDER BY id,revision`,stockBefore);
    const admin=await browser.newPage({viewport:{width:1440,height:900},locale:"de-CH"});
    await admin.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    await login(admin,email);
    await admin.goto(base+path+"?sicht=teambedarf");
    await admin.getByRole("heading",{name:"Synthetic Cart Team · Synthetic Cart Season"}).waitFor();
    await admin.getByText("Synthetic Ball",{exact:true}).waitFor();
    await admin.getByText("Verantwortlich: Synthetic Trainer",{exact:true}).waitFor();
    const ball=admin.getByRole("region",{name:"Synthetic Ball",exact:true});
    await ball.getByText("Lager frei 2 · 2 Bedarf ausser Lager").waitFor();
    for(const width of [1440,390]){await fit(admin,width);await admin.screenshot({path:".tmp/team-shortage-auth/manager-"+width+".png",fullPage:true});}
    const stale=await browser.newPage({viewport:{width:1440,height:900}});
    await stale.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    await login(stale,email);await stale.goto(base+path+"?sicht=teambedarf");
    const staleBall=stale.getByRole("region",{name:"Synthetic Ball",exact:true});
    await staleBall.getByLabel("Rückgabedatum").fill("2027-06-30");
    await ball.getByLabel("Rückgabedatum").fill("2027-06-30");
    await ball.getByRole("button",{name:"Aus Lager buchen"}).click();
    await admin.getByText("Lagerausgabe gespeichert.").waitFor();
    await admin.getByRole("region",{name:"Synthetic Ball",exact:true}).getByText("4 beantragt · 2 ausgegeben · 2 offen").waitFor();
    await staleBall.getByRole("button",{name:"Aus Lager buchen"}).click();
    await stale.getByRole("alert").getByText(/Zuständigkeit geändert/).waitFor();
    assert.equal((await read()).length,2);
    const [stock]=await db.$queryRaw<{revision:number;body:Inventory}[]>`SELECT revision,body FROM "ClubOperation" WHERE tenant=${tenantId} AND kind='stock' AND id='cart-ball' ORDER BY revision DESC LIMIT 1`;
    assert.equal(stock.revision,2);assert.equal(stock.body.stock.loans["team:cart-team-one"],2);
    assert.equal(stock.body.lots?.[0].custody?.teamSeasonId,"cart-team-one-season");assert.equal(stock.body.lots?.[0].custody?.personId,"cart-fixture-person");
    const after=await read();assert.equal(after[1].body.cartState,"reviewed");
    assert.equal((after[1].body.lines as {issued?:number}[])[0].issued,2);
    const ballAfter=admin.getByRole("region",{name:"Synthetic Ball",exact:true});
    await ballAfter.getByRole("button",{name:"Fehlmenge für Planung prüfen"}).click();
    await admin.getByText("Fehlmenge für die Lieferantenplanung geprüft.").waitFor();
    const reviewedRows=await read();assert.equal(reviewedRows.length,3);
    assert.equal((reviewedRows[2].body.lines as {reviewedShortage?:number}[])[0].reviewedShortage,2);
    const ledgerAfter=await db.$queryRaw<unknown[]>`SELECT id,revision,body FROM "ClubOperation" WHERE tenant=${tenantId} AND kind='stock' ORDER BY id,revision`;
    assert.equal(ledgerAfter.length,(stockBefore as unknown[]).length+1);
    await admin.goto(base+path+"?sicht=lieferanten&quelle=geprueft");
    const selector=admin.getByLabel("Lieferant Synthetic Ball Synthetic Cart Team Synthetic Cart Season",{exact:true});
    await selector.selectOption("cart-supplier");
    assert.equal(await admin.getByLabel("Menge Synthetic Bib Synthetic Cart Team Synthetic Cart Season",{exact:true}).count(),0);
    await admin.getByLabel("Menge Synthetic Ball Synthetic Cart Team Synthetic Cart Season",{exact:true}).fill("2");
    await admin.getByRole("button",{name:"Entwurf prüfen"}).click();
    const preview=admin.getByRole("region",{name:"Geprüfte Lieferantenvorschau"});
    await preview.getByRole("heading",{name:"Synthetic Cart Supplier"}).waitFor();
    await preview.getByRole("region",{name:"Artikelvorschau"}).getByText("2",{exact:true}).waitFor();
    assert(!(await preview.getByRole("region",{name:"Artikelvorschau"}).innerText()).includes("Synthetic Cart Team"));
    for(const width of [1440,390]){await fit(admin,width);await admin.screenshot({path:".tmp/team-shortage-auth/preview-"+width+".png",fullPage:true});}
    await db.trainerTeamMember.update({where:{id:assignment.id},data:{status:"INACTIVE"}});
    await admin.getByRole("button",{name:"Entwurf prüfen"}).click();
    await admin.getByRole("alert").getByText(/Bedarf, Lagerbestand oder Lieferant geändert/).waitFor();
    assert.equal((await read()).length,3);
    assert.deepEqual(await db.$queryRaw`SELECT id,revision,body FROM "ClubOperation" WHERE tenant=${tenantId} AND kind='stock' ORDER BY id,revision`,ledgerAfter);
    console.log("Authenticated team shortage planning: actual cart issue and explicit zero-stock review, only reviewed lines in supplier preview, product-only export projection, exact active trainer revocation rejected, no purchase/financial/stock writes during review/preview, 1440/390.");
  }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{await db.$disconnect();await pool.end();});
