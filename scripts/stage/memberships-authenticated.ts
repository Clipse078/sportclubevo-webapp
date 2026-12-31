import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { hashPassword } from "@/lib/auth/password";
import { chromium, type Page } from "playwright";
import { assertSafeVerificationDatabase, assertVerificationMutationAuthorized } from "@/lib/test/safe-verification-database";
import { SCE_DS2_07G_VERIFICATION_TENANT_ID as tenantId, SCE_DS2_07G_VERIFICATION_PERSONA_EMAIL as email } from "@/lib/design-system/sce-ds2-07g-verification-fixture-constants";

const base="http://127.0.0.1:3000", out=".tmp/memberships-auth";
const password=process.env.SCE_DS2_07G_VERIFICATION_PERSONA_PASSWORD;
assert(password && process.env.APP_ENV==="local" && process.env.CI==="true");
assertVerificationMutationAuthorized();
const url=assertSafeVerificationDatabase();
assert.equal(process.env.DATABASE_URL,url);assert.equal(process.env.DIRECT_URL,url);
const pool=new Pool({connectionString:url});
const db=new PrismaClient({adapter:new PrismaPg(pool)});
const catalog=base+"/api/membership-categories", recordReview=catalog+"/review/legacy", cataloguePage=base+"/dashboard/org-units?view=mitgliedschaftstypen";
const season="membership-qa-season",unit="membership-qa-unit",team="membership-qa-team",teamSeason=team+"-season",foreign="membership-qa-foreign";
async function login(page:Page,loginEmail=email){
  const csrf=await page.request.get(base+"/api/auth/csrf");assert(csrf.ok());
  assert((await page.request.post(base+"/api/auth/callback/credentials",{form:{csrfToken:(await csrf.json()).csrfToken,email:loginEmail,password:password!,json:"true"}})).ok());
  assert.equal((await(await page.request.get(base+"/api/auth/session")).json()).user.email,loginEmail);
}
async function shot(page:Page,name:string){
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Overflow "+name);
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.screenshot({path:out+"/"+name+".png",fullPage:true});
  // Only guarded synthetic fixture screenshots; never use hosted or customer data.
  if(process.env.SCE_FIRST_SIX_ENABLED==="true" && /^(legacy-detail-(320|390|1440|3440)|catalog-(390|1440)|tariff-(390|1440)|team-create-(390|1440)|roster-review-(390|1440))$/.test(name)){
    const encoded=(await page.screenshot({type:"jpeg",quality:50,fullPage:true,scale:"css"})).toString("base64");
    const chunks=encoded.match(/.{1,8000}/g)??[];
    chunks.forEach((chunk,index)=>console.log("SCE_VISUAL_EVIDENCE "+name+" "+(index+1)+"/"+chunks.length+" "+chunk));
  }
}
async function main(){
  await db.tenant.create({data:{id:foreign,key:foreign,name:"Synthetic Foreign Membership Club"}});
  const foreignCategory=await db.membershipCategory.create({data:{tenantId:foreign,name:"Private Foreign Category",normalizedName:"private foreign category",colorHex:"#123456",legacyType:"ACTIVE_MEMBER"}});
  await db.person.create({data:{id:foreign,tenantId:foreign,firstName:"Foreign",lastName:"Synthetic",isActive:true}});
  const foreignLegacy=await db.personMembership.create({data:{tenantId:foreign,personId:foreign,membershipType:"PASSIVE_MEMBER",status:"ACTIVE",startsAt:new Date("2020-01-01")}});
  await db.season.updateMany({where:{isActive:true},data:{isActive:false}});
  await db.season.create({data:{id:season,key:season,name:"Synthetic Membership Season",startDate:new Date("2026-07-01"),endDate:new Date("2027-06-30"),isActive:true}});
  await db.orgUnit.create({data:{id:unit,tenantId,key:unit,name:"Synthetic Membership Unit"}});
  await db.team.create({data:{id:team,tenantId,name:"Synthetic Membership Team",slug:team,category:"AKTIVE",ageGroup:"Aktive"}});
  await db.teamSeason.create({data:{id:teamSeason,teamId:team,seasonId:season,displayName:"Synthetic Membership Team",status:"ACTIVE",websiteVisible:false,infoboardVisible:false}});
  await db.teamSeasonOrgUnit.create({data:{tenantId,teamSeasonId:teamSeason,orgUnitId:unit,isPrimary:true}});
  const reader="membership-qa-reader", readerEmail=reader+"@example.test";
  const role=await db.role.create({data:{key:reader,name:"Synthetic Membership Reader",scope:"TENANT",tenantId}});
  for(const key of ["workspace.view","people.view","org.view"]){
    const permission=await db.permission.findUniqueOrThrow({where:{key}});
    await db.rolePermission.create({data:{roleId:role.id,permissionId:permission.id}});
  }
  await db.user.create({data:{id:reader,tenantId,email:readerEmail,firstName:"Synthetic",lastName:"Reader",passwordHash:await hashPassword(password!)}});
  await db.tenantMembership.create({data:{tenantId,userId:reader,isActive:true}});
  await db.userRole.create({data:{tenantId,userId:reader,roleId:role.id}});
  mkdirSync(out,{recursive:true});
  const browser=await chromium.launch({headless:true});
  try{
    for(const width of [1440,390]){
      const page=await browser.newPage({viewport:{width,height:900},locale:"de-CH",timezoneId:"Europe/Zurich"});
      page.setDefaultTimeout(30000);
      await page.route("**/*",r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
      await login(page);
      await page.goto(cataloguePage);
      if(width===1440){
        assert.equal(await db.membershipCategory.count({where:{tenantId}}),0);
        await page.getByRole("button",{name:"Mit Vorschlägen starten"}).click();
        await page.getByLabel("Bezeichnung 1").fill("Synthetic Players");
        await page.getByLabel("Hex-Farbwert 1").fill("#123456");
        assert.equal(await db.membershipCategory.count({where:{tenantId}}),0);
        await shot(page,"setup");
        await page.getByRole("button",{name:"4 Typen erstellen"}).click();
        await page.getByText("4 aktive Mitgliedschaftstypen",{exact:true}).waitFor();
        const repeat=await page.request.post(catalog,{data:{action:"initialize",categories:[{name:"Repeat",colorHex:"#123456",legacyType:"OTHER"}]}});
        assert.equal(repeat.status(),409);
        await page.getByRole("button",{name:"Typ hinzufügen"}).click();
        await page.getByLabel("Bezeichnung",{exact:true}).fill("Synthetic Extra");
        await page.getByLabel("Hex-Farbwert").fill("#AABBCC");
        await page.getByRole("button",{name:"Speichern",exact:true}).click();
        await page.getByRole("button",{name:"Synthetic Extra bearbeiten"}).click();
        await page.getByLabel("Bezeichnung",{exact:true}).fill("Synthetic Renamed");
        await page.getByRole("button",{name:"Speichern",exact:true}).click();
        await page.getByRole("button",{name:"Synthetic Renamed archivieren"}).waitFor();
        assert.equal(await db.membershipCategory.count({where:{tenantId,name:"Synthetic Renamed"}}),1);
        await page.getByRole("button",{name:"Synthetic Renamed archivieren"}).click();
        await page.getByRole("button",{name:"Jetzt archivieren"}).click();
        await page.getByText("4 aktive Mitgliedschaftstypen",{exact:true}).waitFor();
      }
      const player=await db.membershipCategory.findFirstOrThrow({where:{tenantId,name:"Synthetic Players"}});
      const patron=await db.membershipCategory.findFirstOrThrow({where:{tenantId,name:"Passivmitglied"}});
      assert.equal(player.colorHex,"#123456");
      await page.getByRole("searchbox",{name:"Mitgliedschaftstyp suchen"}).fill("Synthetic Players");
      await page.getByRole("button",{name:"Synthetic Players bearbeiten"}).waitFor();
      assert.equal(await page.getByRole("button",{name:"Passivmitglied bearbeiten"}).count(),0);
      await shot(page,"catalog-"+width);
      await db.orgUnit.update({where:{id:unit},data:{defaultMembershipCategoryId:player.id}});
      const person="membership-qa-person-"+width;
      await db.person.create({data:{id:person,tenantId,firstName:"Synthetic",lastName:"Member"+width,isPlayer:true,isActive:true}});
      await db.playerSquadMember.create({data:{id:person+"-primary",teamSeasonId:teamSeason,personId:person,status:"ACTIVE",isWebsiteVisible:false}});
      assert.equal(await db.$executeRaw`UPDATE "PlayerSquadMember" SET "rosterPrimarySeasonId"=${season} WHERE id=${person+"-primary"}`,1);
      const endpoint=base+"/api/people/"+person+"/memberships";
      const hint=async(day:string)=>await (await page.request.get(catalog+"?suggestFor="+person+"&onDate="+day)).json();
      await db.teamSeasonOrgUnit.updateMany({where:{tenantId,teamSeasonId:teamSeason,orgUnitId:unit},data:{membershipCategoryOverrideId:null}});
      assert.equal((await hint("2026-12-31")).suggestion?.categoryId,player.id);
      await db.teamSeasonOrgUnit.updateMany({where:{tenantId,teamSeasonId:teamSeason,orgUnitId:unit},data:{membershipCategoryOverrideId:patron.id}});
      assert.equal((await hint("2026-12-31")).suggestion?.categoryId,patron.id);
      assert.equal((await hint("2027-07-01")).suggestion,null);
      assert.equal((await page.request.get(catalog+"?suggestFor="+person+"&onDate=2027-02-30")).status(),400);
      assert.equal((await page.request.get(catalog+"?suggestFor="+foreign+"&onDate=2026-12-31").then(r=>r.json())).suggestion,null);
      assert(!(await hint("2026-12-31")).categories.some((x:{id:string})=>x.id===foreignCategory.id));
      assert.equal((await page.request.post(endpoint,{data:{categoryId:player.id,membershipType:"ACTIVE_MEMBER",startsAt:"2027-02-30"}})).status(),400);
      const record=await page.request.post(endpoint,{data:{categoryId:player.id,membershipType:"ACTIVE_MEMBER",startsAt:"2026-07-01",endsAt:"2026-12-31"}});
      assert.equal(record.status(),201,await record.text());
      assert.equal((await page.request.post(endpoint,{data:{categoryId:player.id,membershipType:"ACTIVE_MEMBER",startsAt:"2026-12-31"}})).status(),409);
      assert.equal((await page.request.post(endpoint,{data:{categoryId:foreignCategory.id,membershipType:"ACTIVE_MEMBER",startsAt:"2027-01-01"}})).status(),404);
      await page.goto(base+"/dashboard/persons/"+person+"?tab=mitgliedschaft");
      await page.getByRole("button",{name:"Mitgliedschaft Synthetic Players erneuern"}).waitFor();
      const pill=page.getByText("Synthetic Players",{exact:true}).first();
      const colors=await pill.evaluate(node=>({background:getComputedStyle(node).backgroundColor,foreground:getComputedStyle(node).color}));
      assert.deepEqual(colors,{background:"rgb(18, 52, 86)",foreground:"rgb(255, 255, 255)"});
      const dialog=page.getByRole("dialog");
      await page.getByRole("button",{name:"Mitgliedschaft bearbeiten",exact:true}).click();
      await dialog.getByLabel(/Eintrittsdatum/).fill("2026-07-02");
      await dialog.getByRole("button",{name:"Speichern"}).click();
      await dialog.waitFor({state:"hidden"});
      const edited=await db.personMembership.findFirstOrThrow({where:{tenantId,personId:person,categoryId:player.id}});
      assert.equal(edited.startsAt.toISOString().slice(0,10),"2026-07-02");
      await page.getByRole("button",{name:"Mitgliedschaft Synthetic Players erneuern"}).click();
      await dialog.getByRole("option",{name:"Synthetic Players",exact:true}).waitFor({state:"attached"});
      assert.equal(await dialog.getByLabel(/Eintrittsdatum/).inputValue(),"2027-01-01");
      await dialog.getByLabel(/Eintrittsdatum/).fill("2026-12-31");
      assert(await dialog.getByRole("button",{name:"Speichern"}).isDisabled());
      await dialog.getByLabel(/Eintrittsdatum/).fill("2027-01-01");
      await shot(page,"renew-"+width);
      await dialog.getByRole("button",{name:"Speichern"}).click();
      await dialog.waitFor({state:"hidden"});
      assert.equal(await db.personMembership.count({where:{tenantId,personId:person,categoryId:player.id}}),2);
      await page.getByRole("button",{name:"Mitgliedschaft erfassen"}).click();
      await dialog.getByLabel(/Eintrittsdatum/).fill("2027-01-01");
      await dialog.getByRole("button",{name:"Vorschlag aktualisieren"}).click();
      await dialog.getByText("Vorschlag: Passivmitglied").waitFor();
      assert.equal(await db.personMembership.count({where:{tenantId,personId:person}}),2);
      await dialog.getByRole("button",{name:"Übernehmen"}).click();
      assert.equal(await dialog.getByLabel("Mitgliedschaftstyp").inputValue(),"category:"+patron.id);
      await dialog.getByRole("button",{name:"Speichern"}).click();
      await dialog.waitFor({state:"hidden"});
      assert.equal(await db.personMembership.count({where:{tenantId,personId:person}}),3);
      const honorary=await db.membershipCategory.findFirstOrThrow({where:{tenantId,name:"Ehrenmitglied"}});
      const simultaneous=await Promise.all([1,2].map(()=>page.request.post(endpoint,{data:{categoryId:honorary.id,membershipType:"HONORARY_MEMBER",startsAt:"2027-01-01"}})));
      assert.deepEqual(simultaneous.map(r=>r.status()).sort(),[201,409]);
      const conflict=await simultaneous.find(r=>r.status()===409)!.json();
      assert.equal(typeof conflict.error,"string");
      assert(!/TransactionWriteConflict|SQLSTATE|40001/.test(conflict.error));
      assert.equal(await db.personMembership.count({where:{tenantId,personId:person,categoryId:honorary.id}}),1);
      await page.goto(cataloguePage);
      await page.getByRole("button",{name:"Synthetic Players archivieren"}).click();
      const count=await db.personMembership.count({where:{tenantId,categoryId:player.id}});
      assert.equal((await db.membershipCategory.findUniqueOrThrow({where:{id:player.id}})).archivedAt,null);
      await page.getByRole("button",{name:"Jetzt archivieren"}).click();
      await page.getByText("3 aktive Mitgliedschaftstypen",{exact:true}).waitFor();
      assert.equal(await db.personMembership.count({where:{tenantId,categoryId:player.id}}),count);
      await page.getByRole("switch",{name:"Archivierte anzeigen"}).click();
      await page.getByRole("button",{name:"Synthetic Players wiederherstellen"}).click();
      await page.getByRole("button",{name:"Jetzt wiederherstellen"}).click();
      await page.getByText("4 aktive Mitgliedschaftstypen",{exact:true}).waitFor();
      const legacyId="legacy-review-"+width;
      await db.person.create({data:{id:legacyId,tenantId,firstName:"Legacy",lastName:"Review",isActive:true}});
      const legacy=await db.personMembership.create({data:{tenantId,personId:legacyId,membershipType:"PASSIVE_MEMBER",status:"ACTIVE",startsAt:new Date("2020-01-01"),notes:"Synthetic original note"}});
      const review=page.getByRole("region",{name:"Mitgliedschaftsbestand prüfen"});
      await review.getByRole("button",{name:"Bestand prüfen"}).press("Enter");
      const missing=review.getByRole("button",{name:/Ohne Typ · [1-9]/});
      await missing.press("Space");
      assert.equal(await missing.getAttribute("aria-pressed"),"true");
      await review.getByText("Passivmitglied",{exact:true}).first().waitFor();
      assert(!(await review.innerText()).includes("Private Foreign Category"));
      for(const size of (width===1440?[1280,1440,1920]:[360,390,430])){
        await page.setViewportSize({width:size,height:900});
        await shot(page,"legacy-review-"+size);
      }
      await review.getByRole("button",{name:/Typ archiviert ·/}).click();
      await review.getByRole("button",{name:"Erneut prüfen"}).click();
      await review.getByRole("button",{name:/Alle aktiven ·/,pressed:true}).waitFor();
      assert.deepEqual(await db.personMembership.findUniqueOrThrow({where:{id:legacy.id}}),legacy);
      await review.getByRole("button",{name:/Ohne Typ ·/}).click();
      await review.getByRole("button",{name:"Datensätze prüfen"}).click();
      const records=review.getByRole("region",{name:"Import abgleichen"});
      await records.getByRole("button",{name:/Legacy Review/}).click();
      assert.equal(await records.getByRole("button",{name:"Zuordnung speichern"}).isDisabled(),true);
      assert.equal(await records.getByRole("option",{name:"Synthetic Players"}).count(),0);
      assert(!(await records.innerText()).includes("Foreign Synthetic"));
      const patch={personId:legacyId,membershipId:legacy.id,categoryId:patron.id,expectedUpdatedAt:legacy.updatedAt.toISOString()};
      assert.equal((await page.request.patch(recordReview,{data:{...patch,categoryId:player.id}})).status(),409);
      assert.equal((await page.request.patch(recordReview,{data:{...patch,categoryId:foreignCategory.id}})).status(),404);
      assert.equal((await page.request.patch(recordReview,{data:{...patch,personId:foreign,membershipId:foreignLegacy.id,expectedUpdatedAt:foreignLegacy.updatedAt.toISOString()}})).status(),404);
      assert.equal((await page.request.patch(recordReview,{data:{...patch,expectedUpdatedAt:new Date(0).toISOString()}})).status(),409);
      await records.getByLabel("Zieltyp").selectOption(patron.id);
      for(const size of (width===1440?[1440,3440]:[320,390])){
        await page.setViewportSize({width:size,height:900});
        await shot(page,"legacy-detail-"+size);
      }
      assert.deepEqual(await db.personMembership.findUniqueOrThrow({where:{id:legacy.id}}),legacy);
      await records.getByRole("button",{name:"Zuordnung speichern"}).click();
      await records.getByText(/Zuordnung gespeichert/).waitFor();
      const assigned=await db.personMembership.findUniqueOrThrow({where:{id:legacy.id}});
      assert.deepEqual(assigned,{...legacy,categoryId:patron.id,updatedAt:assigned.updatedAt});
      assert.equal(await db.auditLog.count({where:{tenantId,entityType:"PersonMembership",entityId:legacy.id,action:"membership_updated",afterJson:{path:["source"],equals:"legacy_reconciliation"}}}),1);
      assert.equal((await page.request.patch(recordReview,{data:patch})).status(),409);
      assert.deepEqual(await db.personMembership.findUniqueOrThrow({where:{id:foreignLegacy.id}}),foreignLegacy);
      await page.close();
    }
    const restricted=await browser.newPage();await login(restricted,readerEmail);
    assert.equal((await restricted.request.get(catalog+"?suggestFor=membership-qa-person-1440")).status(),403);
    assert.equal((await restricted.request.post(catalog,{data:{name:"Unauthorized",colorHex:"#123456",legacyType:"OTHER"}})).status(),403);
    assert.equal((await restricted.request.get(catalog+"?review=legacy")).status(),403);
    assert.equal((await restricted.request.get(recordReview)).status(),403);
    assert.equal((await restricted.request.patch(recordReview,{data:{personId:foreign,membershipId:foreignLegacy.id,categoryId:foreignCategory.id,expectedUpdatedAt:foreignLegacy.updatedAt.toISOString()}})).status(),403);
    await restricted.goto(cataloguePage);
    assert.equal(await restricted.getByRole("button",{name:"Typ hinzufügen"}).count(),0);
    assert.equal(await restricted.getByRole("button",{name:"Bestand prüfen"}).count(),0);
    const anon=await browser.newPage();
    assert.equal((await anon.request.get(catalog+"?review=legacy")).status(),401);
    assert.equal((await anon.request.get(recordReview)).status(),401);
    assert.equal((await anon.request.get(catalog+"?suggestFor=membership-qa-person-1440")).status(),401);
    console.log("Authenticated desktop/mobile catalogue, setup, dated defaults, independent periods, renewal and tenant isolation passed.");
  }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{await db.$disconnect();await pool.end();});
