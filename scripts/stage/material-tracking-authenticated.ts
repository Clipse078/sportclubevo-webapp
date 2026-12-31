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

async function stock(title:string){
  return db.$queryRaw<{id:string;revision:number;body:Inventory;action:string}[]>`
    SELECT id,revision,body,action FROM (SELECT DISTINCT ON (id) id,revision,body,action FROM "ClubOperation" WHERE tenant=${tenantId} AND kind='stock' ORDER BY id,revision DESC) latest WHERE body->>'title'=${title}`;
}
async function create(page:Page,title:string,mode:"quantity"|"serialized"|"consumable",qty:string,serial=""){
  await page.goto(base+path+"?new=1");
  await page.getByLabel("Artikel",{exact:true}).fill(title);
  await page.getByLabel("Bestandsart",{exact:true}).selectOption(mode);
  if(serial)await page.locator('[name="serialNumber"]').fill(serial);
  await page.getByLabel("Anfangsbestand",{exact:true}).fill(qty);
  await page.getByRole("button",{name:"Speichern",exact:true}).click();
}
async function main(){
  await db.role.update({where:{id:ids.clubAdminRoleId},data:{canAccessVereinsleitung:true}});
  const facilitiesView=await db.permission.findUniqueOrThrow({where:{key:"facilities.view"}});
  await db.rolePermission.createMany({data:[{roleId:ids.clubAdminRoleId,permissionId:facilitiesView.id}],skipDuplicates:true});
  await db.team.create({data:{id:"tracking-fixture-team",tenantId,slug:"tracking-fixture-team",name:"Tracking Fixture Team",category:"JUNIOREN",isActive:true}});
  const reviewerId="tracking-fixture-reviewer",reviewerEmail="tracking-reviewer@example.test";
  await db.user.create({data:{id:reviewerId,email:reviewerEmail,firstName:"Synthetic",lastName:"Tracking reviewer",passwordHash:await hashPassword(password!),tenantId}});
  await db.tenantMembership.create({data:{tenantId,userId:reviewerId,isActive:true}});
  await db.userRole.create({data:{tenantId,userId:reviewerId,roleId:ids.clubAdminRoleId}});
  await db.season.create({data:{id:"tracking-fixture-season",key:"tracking-fixture-season",name:"Synthetic Tracking 2026/27",startDate:new Date("2026-07-01"),endDate:new Date("2027-06-30")}});
  await db.teamSeason.create({data:{id:"tracking-fixture-ts",teamId:"tracking-fixture-team",seasonId:"tracking-fixture-season",displayName:"Synthetic Tracking 2026/27"}});
  await db.person.create({data:{id:"tracking-fixture-custodian",tenantId,firstName:"Synthetic",lastName:"Tracking Custodian",isActive:true}});
  await db.facility.create({data:{id:"tracking-fixture-facility",tenantId,name:"Synthetic Tracking Facility",type:"PITCH"}});
  await db.facilityResource.createMany({data:[
    {id:"tracking-fixture-field",tenantId,facilityId:"tracking-fixture-facility",name:"Synthetic Tracking Field",code:"TRACK-F",type:"FULL_PITCH"},
    {id:"tracking-fixture-room",tenantId,facilityId:"tracking-fixture-facility",name:"Synthetic Tracking Room",code:"TRACK-R",type:"DRESSING_ROOM"}
  ]});
  mkdirSync(".tmp/material-tracking-auth",{recursive:true});
  const browser=await chromium.launch({headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1440,height:900},locale:"de-CH"});
    page.setDefaultTimeout(30000);
    await page.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    await login(page,email);
    await create(page,"Synthetic CAM","serialized","2","cam-001");
    await page.getByRole("alert").getByText(/Bestandsart und Menge prüfen/).waitFor();
    assert.equal((await stock("Synthetic CAM")).length,0);
    await page.getByLabel("Anfangsbestand",{exact:true}).fill("1");
    for(const width of [390,1440]){await fit(page,width);await page.screenshot({path:".tmp/material-tracking-auth/serialized-create-"+width+".png",fullPage:true});}
    await page.getByRole("button",{name:"Speichern",exact:true}).click();
    await page.getByText("Serienartikel · Seriennummer CAM-001",{exact:true}).waitFor();
    const camera=(await stock("Synthetic CAM"))[0];assert.equal(camera.body.stock.total,1);assert.equal(camera.body.trackingMode,"serialized");assert.equal(camera.body.serialNumber,"CAM-001");
    assert(await page.getByRole("option",{name:"Zugang",exact:true}).isDisabled());
    await page.getByText("Artikel bearbeiten",{exact:true}).click();
    await page.locator('form').filter({has:page.locator('input[name="title"]')}).evaluate(form=>{const input=document.createElement("input");input.type="hidden";input.name="trackingMode";input.value="quantity";form.append(input);});
    await page.getByRole("button",{name:"Speichern",exact:true}).click();
    await page.getByRole("alert").getByText(/Bestandsart und Menge prüfen/).waitFor();
    assert.deepEqual((await stock("Synthetic CAM"))[0],camera);
    await create(page,"Synthetic Duplicate","serialized","1","CAM-001");
    await page.getByRole("alert").getByText("Seriennummer bereits vergeben.",{exact:false}).waitFor();
    assert.equal((await stock("Synthetic Duplicate")).length,0);
    await create(page,"Synthetic Tape","consumable","10");
    await page.getByRole("heading",{name:"Synthetic Tape",exact:true}).waitFor();
    await page.getByText("Verbrauchsmaterial",{exact:true}).waitFor();
    assert.equal(await page.getByRole("heading",{name:"Material ausgeben",exact:true}).count(),0);
    await page.getByLabel("Bewegung",{exact:true}).selectOption("consume");
    await page.getByLabel("Menge",{exact:true}).fill("3");
    await page.getByLabel("Grund",{exact:true}).fill("Synthetic consumption");
    for(const width of [390,1440]){await fit(page,width);await page.screenshot({path:".tmp/material-tracking-auth/consume-"+width+".png",fullPage:true});}
    await page.getByRole("button",{name:"Verbrauch bestätigen",exact:true}).click();
    await page.getByText("7 / 7 verfügbar",{exact:true}).waitFor();
    const tape=(await stock("Synthetic Tape"))[0];assert.deepEqual(tape.body.stock,{total:7,repair:0,loans:{}});assert.equal(tape.action,"Verbrauch · 3");
    await page.goto(base+path+"?sicht=katalog&q=CAM-001");
    await page.getByRole("region",{name:"Artikelkatalog"}).getByText("Synthetic CAM",{exact:true}).first().waitFor();
    assert.equal(await page.getByRole("region",{name:"Artikelkatalog"}).getByText("Synthetic Tape",{exact:true}).count(),0);
    await page.goto(base+path+"?batch=1&team=tracking-fixture-team");
    await page.getByRole("button",{name:"Verfügbaren Bestand laden"}).click();
    await page.getByRole("button",{name:/Synthetic CAM.*Hinzufügen/}).waitFor();
    assert.equal(await page.getByRole("button",{name:/Synthetic Tape.*Hinzufügen/}).count(),0);
    // Serial identity must survive the existing real independent approval flow.
    const forms="/dashboard/formulare-freigaben",requestTitle="Synthetic serial request";
    await page.goto(base+forms);
    await page.getByText("+ Antrag erstellen",{exact:true}).click();
    await page.getByLabel("Betreff",{exact:true}).fill(requestTitle);
    await page.getByLabel("Antrag",{exact:true}).fill("Synthetic serial material request");
    const reviewerSelect=page.locator('select[name="reviewer"]:visible');
    await reviewerSelect.selectOption(reviewerId);
    await page.getByText("Material für ein Team anfordern",{exact:true}).click();
    const article=page.locator('[name="article"]');
    await article.selectOption(camera.id);
    assert((await article.locator('option:checked').textContent())?.includes("CAM-001"));
    assert.equal(await article.locator('option').filter({hasText:"Synthetic Tape"}).count(),0);
    await page.locator('[name="team"]').selectOption("tracking-fixture-team");
    await page.locator('[name="teamSeasonId"]').selectOption("tracking-fixture-ts");
    await page.getByRole("combobox",{name:"Verantwortliche Person suchen"}).fill("Tracking Custodian");
    await page.getByRole("option",{name:"Synthetic Tracking Custodian",exact:true}).click();
    await page.locator('[name="quantity"]').fill("2");
    await page.getByText("Für einen Serienartikel genau ein Stück anfordern.").waitFor();
    assert.equal(await page.getByRole("switch",{name:/Fehlmenge/}).count(),0);
    await page.locator('[name="quantity"]').fill("1");
    await page.locator('[name="due"]').fill(new Date(Date.now()+30*86400000).toISOString().slice(0,10));
    await page.getByRole("button",{name:"Einreichen",exact:true}).click();
    await page.getByRole("heading",{name:requestTitle,exact:true}).waitFor();
    const requestId=new URL(page.url()).searchParams.get("item");assert(requestId);
    const reserved=(await stock("Synthetic CAM"))[0];assert.equal(reserved.revision,camera.revision+1);assert.equal(reserved.body.serialNumber,"CAM-001");assert.deepEqual(reserved.body.stock,{total:1,repair:0,loans:{},reservations:{[requestId]:1}});
    const reviewer=await browser.newPage({viewport:{width:390,height:900},locale:"de-CH"});
    await reviewer.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    await login(reviewer,reviewerEmail);
    await reviewer.goto(base+forms+"?item="+encodeURIComponent(requestId));
    await reviewer.getByText("Synthetic Tracking 2026/27 · Synthetic Tracking Custodian",{exact:true}).waitFor();
    await reviewer.getByRole("radio",{name:"Genehmigen und ausgeben"}).check();
    await reviewer.getByLabel("Begründung",{exact:true}).fill("Synthetic serial issue confirmed");
    await reviewer.getByRole("button",{name:"Entscheidung bestätigen"}).click();
    await reviewer.locator("[data-sce-status-tone]").filter({hasText:/^Genehmigt$/}).waitFor();
    const issued=(await stock("Synthetic CAM"))[0];assert.equal(issued.revision,reserved.revision+1);assert.equal(issued.body.serialNumber,"CAM-001");assert.equal(issued.body.stock.loans["team:tracking-fixture-team"],1);assert.deepEqual(issued.body.stock.reservations,{});
    assert(issued.body.lots?.some(l=>l.custody?.teamSeasonId==="tracking-fixture-ts"&&l.custody.personId==="tracking-fixture-custodian"));
    await reviewer.close();
    for(const [sport,glyph] of [["VOLLEYBALL","volleyball-court"],["HOCKEY","hockey-rink"],["HANDBALL","handball-court"],["TENNIS","tennis-court"]] as const){
      await db.tenant.update({where:{id:tenantId},data:{sportCategory:sport}});
      await page.goto(base+"/dashboard/admin/facilities");
      const field=page.getByTestId("facility-resource-row").filter({hasText:"Synthetic Tracking Field"});
      const room=page.getByTestId("facility-resource-row").filter({hasText:"Synthetic Tracking Room"});
      await field.locator('[data-sce-sport-icon="'+glyph+'"]').waitFor();
      assert.equal(await field.locator('svg[aria-hidden=true]').count()>=1,true);
      assert.equal(await room.locator('[data-sce-sport-icon="'+glyph+'"]').count(),0);
      for(const width of [1440,390]){await fit(page,width);await page.screenshot({path:".tmp/material-tracking-auth/"+sport+"-"+width+".png",fullPage:true});}
      await page.emulateMedia({forcedColors:"active"});
      assert(!(await field.locator('[data-sce-sport-icon="'+glyph+'"]').evaluate(el=>getComputedStyle(el).stroke)).includes("url("));
      await page.emulateMedia({forcedColors:"none"});
    }
    console.log("Actual signed-in desktop/mobile: serial uniqueness and immutable mode, invalid quantity, consumable audit/no loans and batch/request exclusion, real independent serialized approval/issue, exact tenant sport venue variants and neutral rooms, forced-colour ink passed.");
  }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{await db.$disconnect();await pool.end();});
