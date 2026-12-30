import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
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
const catalog=base+"/api/membership-categories", cataloguePage=base+"/dashboard/org-units?view=mitgliedschaftstypen";
const season="membership-qa-season",unit="membership-qa-unit",team="membership-qa-team",teamSeason=team+"-season",foreign="membership-qa-foreign";
async function login(page:Page){
  const csrf=await page.request.get(base+"/api/auth/csrf");assert(csrf.ok());
  assert((await page.request.post(base+"/api/auth/callback/credentials",{form:{csrfToken:(await csrf.json()).csrfToken,email,password:password!,json:"true"}})).ok());
  assert.equal((await(await page.request.get(base+"/api/auth/session")).json()).user.email,email);
}
async function shot(page:Page,name:string){
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Overflow "+name);
  await page.screenshot({path:out+"/"+name+".png",fullPage:true});
}
async function main(){
  await db.tenant.create({data:{id:foreign,key:foreign,name:"Synthetic Foreign Membership Club"}});
  const foreignCategory=await db.membershipCategory.create({data:{tenantId:foreign,name:"Private Foreign Category",normalizedName:"private foreign category",colorHex:"#123456",legacyType:"ACTIVE_MEMBER"}});
  await db.person.create({data:{id:foreign,tenantId:foreign,firstName:"Foreign",lastName:"Synthetic",isActive:true}});
  await db.season.updateMany({where:{isActive:true},data:{isActive:false}});
  await db.season.create({data:{id:season,key:season,name:"Synthetic Membership Season",startDate:new Date("2026-07-01"),endDate:new Date("2027-06-30"),isActive:true}});
  await db.orgUnit.create({data:{id:unit,tenantId,key:unit,name:"Synthetic Membership Unit"}});
  await db.team.create({data:{id:team,tenantId,name:"Synthetic Membership Team",slug:team,category:"AKTIVE",ageGroup:"Aktive"}});
  await db.teamSeason.create({data:{id:teamSeason,teamId:team,seasonId:season,displayName:"Synthetic Membership Team",status:"ACTIVE",websiteVisible:false,infoboardVisible:false}});
  await db.teamSeasonOrgUnit.create({data:{tenantId,teamSeasonId:teamSeason,orgUnitId:unit,isPrimary:true}});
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
      const record=await page.request.post(endpoint,{data:{categoryId:player.id,membershipType:"ACTIVE_MEMBER",startsAt:"2026-07-01",endsAt:"2026-12-31"}});
      assert.equal(record.status(),201,await record.text());
      assert.equal((await page.request.post(endpoint,{data:{categoryId:player.id,membershipType:"ACTIVE_MEMBER",startsAt:"2026-12-31"}})).status(),409);
      assert.equal((await page.request.post(endpoint,{data:{categoryId:foreignCategory.id,membershipType:"ACTIVE_MEMBER",startsAt:"2027-01-01"}})).status(),404);
      await page.goto(base+"/dashboard/persons/"+person+"?tab=mitgliedschaft");
      await page.getByRole("button",{name:"Mitgliedschaft Synthetic Players erneuern"}).waitFor();
      await page.getByRole("button",{name:"Mitgliedschaft Synthetic Players erneuern"}).click();
      const dialog=page.getByRole("dialog");
      await dialog.getByRole("option",{name:"Synthetic Players",exact:true}).waitFor({state:"attached"});
      assert.equal(await dialog.getByLabel(/Eintrittsdatum/).inputValue(),"2027-01-01");
      await dialog.getByLabel(/Eintrittsdatum/).fill("2026-12-31");
      assert(await dialog.getByRole("button",{name:"Speichern"}).isDisabled());
      await dialog.getByLabel(/Eintrittsdatum/).fill("2027-01-01");
      await shot(page,"renew-"+width);
      await dialog.getByRole("button",{name:"Speichern"}).click();
      await dialog.waitFor({state:"hidden"});
      assert.equal(await db.personMembership.count({where:{tenantId,personId:person,categoryId:player.id}}),2);
      assert.equal((await page.request.post(endpoint,{data:{categoryId:patron.id,membershipType:"PASSIVE_MEMBER",startsAt:"2027-01-01"}})).status(),201);
      assert.equal(await db.personMembership.count({where:{tenantId,personId:person}}),3);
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
      await page.close();
    }
    const anon=await browser.newPage();
    assert.equal((await anon.request.get(catalog+"?suggestFor=membership-qa-person-1440")).status(),401);
    console.log("Authenticated desktop/mobile catalogue, setup, dated defaults, independent periods, renewal and tenant isolation passed.");
  }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{await db.$disconnect();await pool.end();});
