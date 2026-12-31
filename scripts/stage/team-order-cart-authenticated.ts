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
  const assignment=await db.trainerTeamMember.create({data:{teamSeasonId:"cart-team-one-season",personId:"cart-fixture-person",status:"ACTIVE"}});
  for(const [id,title,scope] of [["cart-ball","Synthetic Ball","cart-team-one-season"],["cart-bib","Synthetic Bib","cart-team-one-season"],["cart-private","Synthetic Other Article","cart-team-other-season"]]){
    const body:Inventory={title,category:"Training",location:"Private store",note:"Private note",minimum:0,archived:false,detail:"",stock:{total:2,repair:0,loans:{}},kitTargets:[{teamSeasonId:scope,minimum:1,target:5}]};
    await db.$executeRaw`INSERT INTO "ClubOperation"(tenant,id,kind,revision,body,actor,action) VALUES(${tenantId},${id},'stock',1,${JSON.stringify(body)}::jsonb,${trainerId},'Synthetic fixture')`;
  }
  const read=()=>db.$queryRaw<{id:string;revision:number;body:Record<string,unknown>}[]>`SELECT id,revision,body FROM "ClubOperation" WHERE tenant=${tenantId} AND kind='request' AND body->>'type'='team-material-cart-v1' ORDER BY revision`;
  const stockBefore=await db.$queryRaw`SELECT id,revision,body FROM "ClubOperation" WHERE tenant=${tenantId} AND kind='stock' ORDER BY id,revision`;
  const teamPath="/dashboard/teams/cart-team-one/material";
  mkdirSync(".tmp/team-order-cart-auth",{recursive:true});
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
    for(const width of [1440,390]){await fit(page,width);await page.screenshot({path:".tmp/team-order-cart-auth/cart-"+width+".png",fullPage:true});}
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
    assert.equal(await admin.getByText("Synthetic Trainer",{exact:true}).count(),0);
    await admin.goto(base+"/dashboard/formulare-freigaben?item="+rows[0].id);
    assert.equal(await admin.getByRole("button",{name:"Entscheidung bestätigen"}).count(),0);
    assert.equal(await admin.getByText("Synthetic Ball",{exact:true}).count(),0);
    await admin.close();
    await page.getByRole("button",{name:"Bedarf zurückziehen"}).click();
    await page.getByRole("region",{name:"Materialbedarf Warenkorb"}).waitFor();
    const after=await read();assert.equal(after.length,2);assert.equal(after[1].body.cartState,"withdrawn");
    await page.goto(base+"/dashboard/teams/cart-team-other/material");
    // A streamed Next route may return HTTP 200 before the nested notFound boundary renders.
    // Assert the real denied state and absence of all protected data/actions, not status alone.
    await page.getByText(/This page could not be found|Seite nicht gefunden|404/i).first().waitFor();
    assert.equal(await page.getByRole("region",{name:"Materialbedarf Warenkorb"}).count(),0);
    assert.equal(await page.getByText("Synthetic Other Article",{exact:true}).count(),0);
    assert.equal(await page.getByRole("button",{name:"Materialbedarf einreichen"}).count(),0);
    await page.goto(base+teamPath);
    await page.getByLabel("Menge Synthetic Ball",{exact:true}).fill("1");
    await db.trainerTeamMember.update({where:{id:assignment.id},data:{status:"INACTIVE"}});
    await page.getByRole("button",{name:"Materialbedarf einreichen"}).click();
    await page.getByRole("alert").getByText(/Berechtigung/).waitFor();
    assert.equal((await read()).length,2);
    assert.deepEqual(await db.$queryRaw`SELECT id,revision,body FROM "ClubOperation" WHERE tenant=${tenantId} AND kind='stock' ORDER BY id,revision`,stockBefore);
    console.log("Actual signed-in trainer cart: own active team-season only, safe catalogue, multi-line atomic submit, separate admin queue, generic approval excluded, withdrawal, other team and revoked assignment denied, no stock changes, 1440/390px.");
  }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{await db.$disconnect();await pool.end();});
