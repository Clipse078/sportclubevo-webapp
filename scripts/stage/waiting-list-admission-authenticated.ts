// Signed-in feature/security verification using only the disposable local database.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { chromium, type Page } from "playwright";
import { hashPassword } from "@/lib/auth/password";
import { assertSafeVerificationDatabase, assertVerificationMutationAuthorized } from "@/lib/test/safe-verification-database";
import { SCE_DS2_07G_VERIFICATION_TENANT_ID as tenantId, SCE_DS2_07G_VERIFICATION_TENANT_KEY as tenantKey } from "@/lib/design-system/sce-ds2-07g-verification-fixture-constants";

const base = "http://127.0.0.1:3000", out = ".tmp/waiting-list-admission-auth";
const password = process.env.SCE_DS2_07G_VERIFICATION_PERSONA_PASSWORD;
assert(password && process.env.APP_ENV === "local" && process.env.CI === "true");
assertVerificationMutationAuthorized();
const url = assertSafeVerificationDatabase();
assert.equal(process.env.DATABASE_URL, url); assert.equal(process.env.DIRECT_URL, url);
const pool = new Pool({connectionString:url});
const db = new PrismaClient({adapter:new PrismaPg(pool)});
async function login(page: Page, loginEmail: string) {
  const csrf = await page.request.get(base+"/api/auth/csrf"); assert(csrf.ok());
  assert((await page.request.post(base+"/api/auth/callback/credentials",{form:{csrfToken:(await csrf.json()).csrfToken,email:loginEmail,password:password!,json:"true"}})).ok());
  assert.equal((await(await page.request.get(base+"/api/auth/session")).json()).user.email,loginEmail);
}
async function actor(id: string, keys: string[]) {
  const role = await db.role.create({data:{key:id,name:"Synthetic "+id,scope:"TENANT",tenantId}});
  for (const key of new Set(["workspace.view",...keys])) {
    const permission = await db.permission.findUniqueOrThrow({where:{key}});
    await db.rolePermission.create({data:{roleId:role.id,permissionId:permission.id}});
  }
  await db.user.create({data:{id,tenantId,email:id+"@example.test",firstName:"Synthetic",lastName:id,passwordHash:await hashPassword(password!)}});
  await db.tenantMembership.create({data:{tenantId,userId:id,isActive:true}});
  await db.userRole.create({data:{tenantId,userId:id,roleId:role.id}});
}
async function main() {
  const season = "admission-qa-season", category = "admission-qa-category", org = "admission-qa-org";
  const otherOrg = "admission-qa-other-org", otherTenant = "admission-qa-other-club";
  const editor = "admission-qa-editor", limited = "admission-qa-limited", rosterOnly = "admission-qa-roster";
  await db.tenant.create({data:{id:otherTenant,key:otherTenant,name:"Synthetic Other Club"}});
  await db.season.updateMany({where:{isActive:true},data:{isActive:false}});
  await db.season.create({data:{id:season,key:season,name:"Synthetic Current Season",startDate:new Date("2026-07-01"),endDate:new Date("2027-06-30"),isActive:true}});
  await db.membershipCategory.create({data:{id:category,tenantId,name:"Synthetic Junior Member",normalizedName:"synthetic junior member",colorHex:"#123456",legacyType:"ACTIVE_MEMBER"}});
  await db.orgUnit.create({data:{id:org,tenantId,key:org,name:"Synthetic Junior Organisation",defaultMembershipCategoryId:category}});
  await db.orgUnit.create({data:{id:otherOrg,tenantId,key:otherOrg,name:"Synthetic Other Organisation"}});
  async function team(id:string, owner=tenantId, unit:string|null=org, ageGroup="AKTIVE", status:"ACTIVE"|"INACTIVE"="ACTIVE"){
    await db.team.create({data:{id,tenantId:owner,name:"Synthetic "+id,slug:id,category:"JUNIOREN",ageGroup}});
    const row=await db.teamSeason.create({data:{id:id+"-season",teamId:id,seasonId:season,displayName:"Synthetic "+id,status}});
    if(unit) await db.teamSeasonOrgUnit.create({data:{tenantId:owner,teamSeasonId:row.id,orgUnitId:unit,isPrimary:true}});
    return row.id;
  }
  const destination=await team("admission-destination");
  const wrongOrg=await team("admission-wrong-org",tenantId,otherOrg);
  const foreign=await team("admission-foreign",otherTenant,null);
  const inactive=await team("admission-inactive",tenantId,org,"AKTIVE","INACTIVE");
  const wrongAge=await team("admission-age",tenantId,org,"A");
  const personId="admission-qa-person", guardianId="admission-qa-guardian";
  await db.person.create({data:{id:personId,tenantId,firstName:"Synthetic",lastName:"Admission Player",isPlayer:true,dateOfBirth:new Date("2019-01-01")}});
  await db.person.create({data:{id:guardianId,tenantId,firstName:"Synthetic",lastName:"Guardian"}});
  await db.guardianRelationship.create({data:{tenantId,childPersonId:personId,guardianPersonId:guardianId}});
  const group="admission-qa-target";
  await db.targetGroup.create({data:{id:group,tenantId,key:group,name:"Synthetic General Queue"}});
  async function entry(id:string, type:"SPIELERANMELDUNG"|"KONTAKTANFRAGE"="SPIELERANMELDUNG", exactOrg=true){
    const registration=await db.registration.create({data:{id:id+"-reg",tenantId,type,status:"WAITING",firstName:"Synthetic",lastName:"Admission Player",email:"admission@example.test",personId}});
    return db.waitingListEntry.create({data:{id,tenantId,registrationId:registration.id,personId,scopeType:exactOrg?"ORG_UNIT":"TARGET_GROUP",orgUnitId:exactOrg?org:null,targetGroupId:exactOrg?null:group}});
  }
  const mainEntry=await entry("admission-qa-main"), contact=await entry("admission-qa-contact","KONTAKTANFRAGE",false);
  const unscoped=await entry("admission-qa-noscope","SPIELERANMELDUNG",false);
  const mismatch=await entry("admission-qa-mismatch");
  await db.waitingListEntry.update({where:{id:mismatch.id},data:{personId:guardianId}});
  const rights=["registrations.view","registrations.edit","teams.manage","teams.view","people.view","finance.view","people.finance.view"];
  await actor(editor,rights); await actor(limited,["registrations.view","registrations.edit"]); await actor(rosterOnly,["registrations.view","registrations.edit","teams.manage"]);
  mkdirSync(out,{recursive:true});
  const browser=await chromium.launch({headless:true});
  try {
    async function newPage(loginEmail:string) {
      const page=await browser.newPage({viewport:{width:1440,height:900},locale:"de-CH",timezoneId:"Europe/Zurich"});
      page.setDefaultTimeout(30000);
      await page.route("**/*",r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
      await login(page,loginEmail);
      return page;
    }
    const page=await newPage(editor+"@example.test");
    const api=(id:string)=>base+"/api/tenants/"+tenantKey+"/waiting-list/"+id+"/place";
    const doPost=async(id:string, data:Record<string,unknown>, status:number, from=page)=>{
      const response=await from.request.post(api(id),{data}); assert.equal(response.status(),status,await response.text());return response.json();
    };
    const preview=(teamSeasonId:string|null)=>({action:"preview",teamSeasonId});
    for(const [target,status] of [[null,400],[foreign,400],[inactive,400],[wrongAge,400],[wrongOrg,409]] as const) await doPost(mainEntry.id,preview(target),status);
    await doPost(unscoped.id,preview(null),400);
    await doPost(mainEntry.id,{teamSeasonId:destination},400);
    await doPost(mainEntry.id,{action:"place",teamSeasonId:destination,revision:"0".repeat(64)},409);
    await doPost(mismatch.id,preview(destination),409);
    const denied=await newPage(limited+"@example.test"); await doPost(mainEntry.id,preview(destination),403,denied);
    const restricted=await newPage(rosterOnly+"@example.test");
    const limitedReview=(await doPost(mainEntry.id,preview(destination),200,restricted)).review;
    assert.equal(limitedReview.guardianCount,null); assert.equal(limitedReview.category,null); assert.equal(limitedReview.tariffLinks,null);
    await restricted.close(); await denied.close();
    const first=(await doPost(mainEntry.id,preview(destination),200)).review;
    assert.equal(first.category.id,category); assert.equal(first.category.source,"organisation"); assert.equal(first.guardianCount,1);
    await db.waitingListEntry.update({where:{id:mainEntry.id},data:{internalNote:"Changed since review"}});
    await doPost(mainEntry.id,{action:"place",teamSeasonId:destination,revision:first.revision},409);
    assert.equal(await db.playerSquadMember.count({where:{personId}}),0);
    assert.equal((await db.registration.findUniqueOrThrow({where:{id:mainEntry.registrationId}})).status,"WAITING");
    const patch=await page.request.patch(api(mainEntry.id).replace(/\/place$/,""),{data:{status:"PLACED"}}); assert(!patch.ok());
    // Browser workspace: the real admin drawer, including a review before write.
    await page.goto(base+"/dashboard/registrations/warteliste");
    // Hide the additional negative test rows in the disposable DB before opening the only active entry.
    await db.waitingListEntry.updateMany({where:{id:{in:[unscoped.id,mismatch.id,contact.id]}},data:{status:"ARCHIVED"}});
    await page.reload();
    await page.getByRole("row").filter({hasText:/Synthetic\s*Admission Player/}).first().click();
    const drawer=page.getByRole("complementary",{name:"Wartelistendetails"});
    await drawer.getByRole("button",{name:"Platzieren",exact:true}).last().click();
    await drawer.locator("select").filter({has:page.locator('option[value="'+destination+'"]')}).selectOption(destination);
    await drawer.getByRole("button",{name:"Aufnahme prüfen"}).click();
    const review=drawer.getByTestId("admission-review"); await review.waitFor();
    assert((await review.innerText()).includes("Synthetic Junior Member"));
    assert((await review.innerText()).includes("Erziehungsberechtigte: 1"));
    assert((await review.innerText()).includes("Keine automatische Mitgliedschaft"));
    for(const width of [1920,1440,1280,430,390,360]){
      await page.setViewportSize({width,height:900}); await review.scrollIntoViewIfNeeded();
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Overflow "+width);
      await page.screenshot({path:out+"/review-"+width+".png",fullPage:true});
    }
    await page.setViewportSize({width:1440,height:900});
    const [response]=await Promise.all([page.waitForResponse(r=>r.url()===api(mainEntry.id)&&r.request().method()==="POST"),drawer.getByRole("button",{name:"Geprüfte Aufnahme bestätigen"}).click()]);
    assert(response.ok(),await response.text());
    const member=await db.playerSquadMember.findUniqueOrThrow({where:{teamSeasonId_personId:{teamSeasonId:destination,personId}}});
    assert.equal(member.status,"ACTIVE"); assert.equal(member.isWebsiteVisible,false);
    assert.equal((await db.waitingListEntry.findUniqueOrThrow({where:{id:mainEntry.id}})).status,"PLACED");
    assert.equal((await db.registration.findUniqueOrThrow({where:{id:mainEntry.registrationId}})).status,"ACCEPTED");
    assert.equal(await db.personMembership.count({where:{personId}}),0);
    assert.equal(await db.trainerTeamMember.count({where:{personId}}),0);
    assert.equal(await db.guardianRelationship.count({where:{childPersonId:personId}}),1);
    assert.equal(await db.auditLog.count({where:{tenantId,entityId:mainEntry.id,action:"WAITING_LIST_PLACED"}}),1);
    await doPost(mainEntry.id,preview(destination),409);
    await db.waitingListEntry.update({where:{id:contact.id},data:{status:"WAITING"}});
    const nonplayer=(await doPost(contact.id,preview(null),200)).review;
    assert.equal(nonplayer.destination,null);
    await doPost(contact.id,{action:"place",teamSeasonId:null,revision:nonplayer.revision},200);
    assert.equal(await db.playerSquadMember.count({where:{personId}}),1);
    await page.close();
    console.log("Admission: exact reviewed private roster write, rejected stale/invalid/foreign/unauthorised requests, no guardian, role or membership grant, non-player admission and six responsive screenshots.");
  } finally {await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1}).finally(async()=>{await db.$disconnect();await pool.end()});
