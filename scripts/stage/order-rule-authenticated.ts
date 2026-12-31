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
  const trainerId="rule-fixture-trainer",trainerEmail="rule-trainer@example.test";
  await db.role.update({where:{id:ids.clubAdminRoleId},data:{canAccessVereinsleitung:true}});
  await db.user.create({data:{id:trainerId,email:trainerEmail,firstName:"Synthetic",lastName:"Trainer",passwordHash:await hashPassword(password!),tenantId}});
  await db.tenantMembership.create({data:{tenantId,userId:trainerId,isActive:true}});
  const role=await db.role.create({data:{id:"rule-fixture-role",key:"rule-fixture-role",name:"Synthetic trainer",scope:"TENANT",tenantId}});
  const teamView=await db.permission.findUniqueOrThrow({where:{key:"teams.view"}});
  await db.rolePermission.create({data:{roleId:role.id,permissionId:teamView.id}});
  await db.userRole.create({data:{tenantId,userId:trainerId,roleId:role.id}});
  await db.person.create({data:{id:"rule-fixture-person",tenantId,userId:trainerId,firstName:"Synthetic",lastName:"Trainer",isActive:true}});
  await db.season.updateMany({where:{isActive:true},data:{isActive:false}});
  await db.season.create({data:{id:"rule-fixture-season",key:"rule-fixture-season",name:"Synthetic Rule Season",isActive:true,startDate:new Date("2026-07-01"),endDate:new Date("2027-06-30")}});
  await db.team.create({data:{id:"rule-team",tenantId,slug:"rule-team",name:"Synthetic Rule Team",category:"JUNIOREN",isActive:true}});
  await db.teamSeason.create({data:{id:"rule-team-season",teamId:"rule-team",seasonId:"rule-fixture-season",displayName:"Synthetic Rule Season"}});
  await db.trainerTeamMember.create({data:{teamSeasonId:"rule-team-season",personId:"rule-fixture-person",status:"ACTIVE"}});
  const body:Inventory={title:"Synthetic Cones",category:"Training",location:"Private storage",note:"Private fixture note",minimum:0,archived:false,detail:"",stock:{total:3,repair:0,loans:{}}};
  await db.$executeRaw`INSERT INTO "ClubOperation"(tenant,id,kind,revision,body,actor,action) VALUES(${tenantId},'rule-article','stock',1,${JSON.stringify(body)}::jsonb,${trainerId},'Synthetic fixture')`;
  const read=()=>db.$queryRaw<{revision:number;body:Inventory}[]>`SELECT revision,body FROM "ClubOperation" WHERE tenant=${tenantId} AND id='rule-article' AND kind='stock' ORDER BY revision`;
  // This journey also runs after other independent synthetic cart journeys.
  // Scope counts to its exact team-season; assert foreign cart history remains
  // untouched throughout the publication and withdrawal journey.
  const carts=()=>db.$queryRaw<{id:string}[]>`SELECT id FROM "ClubOperation" WHERE tenant=${tenantId} AND kind='request' AND body->>'type'='team-material-cart-v1' AND body->>'teamId'='rule-team' AND body->>'teamSeasonId'='rule-team-season'`;
  const foreignCarts=()=>db.$queryRaw<{id:string;revision:number}[]>`SELECT id,revision FROM "ClubOperation" WHERE tenant=${tenantId} AND kind='request' AND body->>'type'='team-material-cart-v1' AND (body->>'teamId'<>'rule-team' OR body->>'teamSeasonId'<>'rule-team-season') ORDER BY id,revision`;
  const foreignBefore=await foreignCarts();
  const teamPath="/dashboard/teams/rule-team/material",articlePath=path+"?item=rule-article";
  mkdirSync(".tmp/order-rule-auth",{recursive:true});
  const browser=await chromium.launch({headless:true});
  try{
    const trainer=await browser.newPage({viewport:{width:390,height:900},locale:"de-CH"});
    await trainer.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    await login(trainer,trainerEmail);
    await trainer.goto(base+teamPath);
    await trainer.getByRole("region",{name:"Materialbedarf Warenkorb"}).waitFor();
    assert.equal(await trainer.getByText("Synthetic Cones",{exact:true}).count(),0);
    const admin=await browser.newPage({viewport:{width:1440,height:900},locale:"de-CH"});
    await admin.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    await login(admin,email);await admin.goto(base+articlePath);
    const sw=admin.getByRole("switch",{name:"Für Trainer im eigenen Team-Katalog veröffentlichen"});
    await sw.waitFor();assert.equal(await sw.isChecked(),false);
    await sw.press("Space");
    const limit=admin.getByLabel("Maximale Menge je Warenkorb",{exact:true});
    await limit.fill("1001");await limit.evaluate(el=>el.removeAttribute("max"));
    await admin.getByRole("button",{name:"Bestellregel speichern"}).click();
    await admin.getByRole("alert").getByText(/Trainerkatalog und Bestelllimit prüfen/).waitFor();
    assert.equal((await read()).length,1);
    await limit.fill("4");
    for(const width of [1440,390]){await fit(admin,width);await admin.screenshot({path:".tmp/order-rule-auth/settings-"+width+".png",fullPage:true});}
    await admin.getByRole("button",{name:"Bestellregel speichern"}).click();
    await admin.getByText("Katalog veröffentlicht · Limit 4",{exact:true}).waitFor();
    assert.deepEqual((await read()).at(-1)?.body.orderRule,{visible:true,limit:4});
    await trainer.reload();
    const qty=trainer.getByLabel("Menge Synthetic Cones",{exact:true});await qty.waitFor();
    assert.equal(await trainer.getByText("Private storage",{exact:true}).count(),0);
    assert.equal(await trainer.getByText("Private fixture note",{exact:true}).count(),0);
    await qty.fill("5");assert(await trainer.getByRole("button",{name:"Materialbedarf einreichen"}).isDisabled());
    await qty.fill("4");
    await admin.getByLabel("Maximale Menge je Warenkorb",{exact:true}).fill("2");
    await admin.getByRole("button",{name:"Bestellregel speichern"}).click();
    await admin.getByText("Katalog veröffentlicht · Limit 2",{exact:true}).waitFor();
    await trainer.getByRole("button",{name:"Materialbedarf einreichen"}).click();
    await trainer.getByRole("alert").getByText(/Warenkorb oder Bestand geändert/).waitFor();
    assert.equal((await carts()).length,0);
    await trainer.reload();await qty.fill("2");
    for(const width of [1440,390]){await fit(trainer,width);await trainer.screenshot({path:".tmp/order-rule-auth/catalogue-"+width+".png",fullPage:true});}
    await trainer.getByRole("button",{name:"Materialbedarf einreichen"}).click();
    await trainer.getByRole("region",{name:"Eingereichter Materialbedarf"}).waitFor();
    await sw.press("Space");
    await admin.getByRole("button",{name:"Bestellregel speichern"}).click();
    await admin.getByText("Nicht allgemein veröffentlicht · bestehende Kit-Ziele bleiben sichtbar",{exact:true}).waitFor();
    await trainer.getByRole("button",{name:"Bedarf zurückziehen"}).click();
    await trainer.getByRole("region",{name:"Materialbedarf Warenkorb"}).waitFor();
    assert.equal(await trainer.getByText("Synthetic Cones",{exact:true}).count(),0);
    const revisions=await read();assert.equal(revisions.length,4);
    for(const r of revisions)assert.deepEqual(r.body.stock,body.stock);
    assert.equal(revisions.at(-1)?.body.orderRule,undefined);
    await trainer.goto(base+articlePath);
    assert.equal(await trainer.getByRole("button",{name:"Bestellregel speichern"}).count(),0);
    assert.deepEqual(await foreignCarts(),foreignBefore);
    console.log("Actual signed-in order rule: unpublished default, keyboard toggle, forged limit rejected, exact publication, private fields excluded, stale limit rejects, submit within cap, disable and withdrawal, no stock quantity writes, 1440/390px.");
  }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{await db.$disconnect();await pool.end();});
