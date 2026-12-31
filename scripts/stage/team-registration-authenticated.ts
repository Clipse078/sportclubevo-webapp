// Signed-in feature/security verification using only the disposable local database.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { chromium, type Page } from "playwright";
import { hashPassword } from "@/lib/auth/password";
import { assertSafeVerificationDatabase, assertVerificationMutationAuthorized } from "@/lib/test/safe-verification-database";
import { SCE_DS2_07G_VERIFICATION_TENANT_ID as tenantId, SCE_DS2_07G_VERIFICATION_TENANT_KEY as tenantKey, SCE_DS2_07G_VERIFICATION_PERSONA_EMAIL as email } from "@/lib/design-system/sce-ds2-07g-verification-fixture-constants";

const base = "http://127.0.0.1:3000", out = ".tmp/team-registration-auth";
const password = process.env.SCE_DS2_07G_VERIFICATION_PERSONA_PASSWORD;
assert(password && process.env.APP_ENV === "local" && process.env.CI === "true");
assertVerificationMutationAuthorized();
const url = assertSafeVerificationDatabase();
assert.equal(process.env.DATABASE_URL, url); assert.equal(process.env.DIRECT_URL, url);
const pool = new Pool({connectionString:url});
const db = new PrismaClient({adapter:new PrismaPg(pool)});
async function login(page: Page, loginEmail = email) {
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
  const season = "registration-qa-season";
  const units = ["registration-qa-alpha", "registration-qa-beta", "registration-qa-gamma"];
  const otherTenant = "registration-qa-other-club";
  const foreign = "registration-qa-foreign";
  const reader = "registration-qa-reader";
  await db.tenant.update({where:{id:tenantId},data:{websiteEnabled:true}});
  await db.tenant.create({data:{id:otherTenant,key:otherTenant,name:"Synthetic Other Club"}});
  await db.season.updateMany({where:{isActive:true},data:{isActive:false}});
  await db.season.create({data:{id:season,key:season,name:"Synthetic Current Season",startDate:new Date("2026-07-01"),endDate:new Date("2027-06-30"),isActive:true}});
  for(const unit of units) await db.orgUnit.create({data:{id:unit,tenantId,key:unit,name:unit}});
  await db.orgUnit.create({data:{id:foreign,key:foreign,tenantId:otherTenant,name:"Synthetic Foreign Unit"}});
  await actor(reader,[]);
  mkdirSync(out,{recursive:true});
  const browser=await chromium.launch({headless:true});
  try {
    async function newPage(loginEmail: string) {
      const page=await browser.newPage({viewport:{width:1440,height:900},locale:"de-CH",timezoneId:"Europe/Zurich"});
      page.setDefaultTimeout(30000);
      await page.route("**/*",r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
      await login(page,loginEmail);
      return page;
    }
    const page=await newPage(email);
    const path="/dashboard/teams/register";
    await page.goto(base+path);
    await page.getByTestId("team-registration-workspace").waitFor();
    await page.getByLabel("Teamname *",{exact:true}).fill("Synthetic registration draft");
    await page.getByLabel("Saison *",{exact:true}).selectOption(season);
    for(const unit of units) await page.getByLabel("Organisationseinheit hinzufügen").selectOption(unit);
    await page.getByRole("button",{name:"Einheit 2 nach oben"}).click();
    assert(await page.getByRole("switch",{name:"Website sichtbar"}).isDisabled());
    assert(await page.getByRole("switch",{name:"Infoboard freigeben"}).isDisabled());
    for(const width of [1920,1440,1280,430,390,360]){
      await page.setViewportSize({width,height:900});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Overflow "+width);
      await page.screenshot({path:out+"/register-"+width+".png",fullPage:true});
    }
    await page.setViewportSize({width:1440,height:900});
    await page.getByRole("button",{name:"Entwurf speichern"}).click();
    await page.waitForURL("**/dashboard/teams/*/administration");
    const draftTeam=await db.team.findUniqueOrThrow({where:{tenantId_slug:{tenantId,slug:"synthetic-registration-draft"}}});
    const draft=await db.teamSeason.findUniqueOrThrow({where:{teamId_seasonId:{teamId:draftTeam.id,seasonId:season}},include:{orgUnits:{orderBy:{displayOrder:"asc"}}}});
    assert.equal(draft.status,"INACTIVE"); assert(!draft.websiteVisible && !draft.infoboardVisible && !draftTeam.websiteVisible && !draftTeam.infoboardVisible);
    assert(!draft.squadWebsiteVisible && !draft.trainerTeamWebsiteVisible && !draft.trainingWebsiteVisible);
    assert.deepEqual(draft.orgUnits.map(row=>[row.orgUnitId,row.isPrimary,row.displayOrder]),[[units[1],true,0],[units[0],false,1],[units[2],false,2]]);
    const feedUrl=base+"/api/public/"+tenantKey+"/website/teams?seasonKey="+season;
    const privateFeed=await page.request.get(feedUrl); assert(privateFeed.ok()); assert(!(await privateFeed.text()).includes(draftTeam.slug));
    const activationPath="/api/teams/"+draftTeam.id+"/team-seasons/"+draft.id;
    const [activation]=await Promise.all([
      page.waitForResponse(response=>new URL(response.url()).pathname===activationPath && response.request().method()==="PATCH"),
      page.getByRole("button",{name:"Privat aktivieren"}).click(),
    ]);
    assert(activation.ok(), "Private activation failed: "+await activation.text());
    await page.getByRole("heading",{name:"Inaktive Team-Saisons"}).waitFor({state:"detached"});
    const activated=await db.teamSeason.findUniqueOrThrow({where:{id:draft.id}});
    assert.equal(activated.status,"ACTIVE"); assert(!activated.websiteVisible && !activated.infoboardVisible);
    await page.goto(base+path);
    await page.getByLabel("Teamname *",{exact:true}).fill("Synthetic registration public");
    await page.getByLabel("Saison *",{exact:true}).selectOption(season);
    await page.getByLabel("Organisationseinheit hinzufügen").selectOption(units[0]);
    await page.getByRole("switch",{name:"Team-Saison aktivieren"}).click();
    await page.getByRole("switch",{name:"Website sichtbar"}).click();
    const submit=page.getByRole("button",{name:"Team registrieren",exact:true});
    assert(await submit.isDisabled());
    const reviewToggle=page.getByRole("switch",{name:"Vorschau bestätigen"});
    assert(!await reviewToggle.isChecked());
    await reviewToggle.focus(); await page.keyboard.press("Space");
    assert(await reviewToggle.isChecked()); assert(await submit.isEnabled());
    await page.getByRole("switch",{name:"Infoboard freigeben"}).click();
    assert(await submit.isDisabled()); assert(!await reviewToggle.isChecked());
    await reviewToggle.click(); assert(await reviewToggle.isChecked());
    await submit.click();
    await page.waitForURL("**/dashboard/teams/*/administration");
    const publicTeam=await db.team.findUniqueOrThrow({where:{tenantId_slug:{tenantId,slug:"synthetic-registration-public"}}});
    const publicSeason=await db.teamSeason.findUniqueOrThrow({where:{teamId_seasonId:{teamId:publicTeam.id,seasonId:season}}});
    assert(publicTeam.websiteVisible && publicTeam.infoboardVisible && publicSeason.websiteVisible && publicSeason.infoboardVisible);
    assert(!publicSeason.squadWebsiteVisible && !publicSeason.trainerTeamWebsiteVisible && !publicSeason.trainingWebsiteVisible);
    const publishedFeed=await page.request.get(feedUrl); assert(publishedFeed.ok());
    const publicText=await publishedFeed.text(); assert(publicText.includes(publicTeam.slug)); assert(!publicText.includes(draftTeam.slug));
    const api=base+"/api/teams/register";
    const body={registrationMode:"DRAFT",seasonId:season,orgUnitIds:[units[0]],primaryOrgUnitId:units[0],team:{name:"Synthetic rejected"},participationType:"TRAINING",websiteVisible:false,infoboardVisible:false};
    for(const [changed,status] of [
      [{orgUnitIds:[units[0],units[0]]},400],
      [{primaryOrgUnitId:units[1]},400],
      [{orgUnitIds:[foreign],primaryOrgUnitId:foreign},403],
      [{websiteVisible:true},400],
      [{registrationMode:"ACTIVE",websiteVisible:true},409],
      [{registrationMode:"ACTIVE"},409],
      [{registrationMode:"ACTIVE",websiteVisible:true,publicationReview:{seasonId:season,existingTeamId:null,websiteVisible:true,infoboardVisible:false,seasonIsActive:false,tenantWebsiteEnabled:true,rootWebsiteVisible:true,rootInfoboardVisible:false}},409],
    ] as const){
      const response=await page.request.post(api,{data:{...body,...changed}});assert.equal(response.status(),status,await response.text());
    }
    const read=await newPage(reader+"@example.test");
    assert.equal((await read.request.post(api,{data:body})).status(),403);
    assert.equal(await db.team.count({where:{tenantId,name:"Synthetic rejected"}}),0);
    await read.close(); await page.close();
    console.log("PASS: ordered primary and secondary links, private inactive draft, explicit private activation, reviewed active publication, stale review and cross-tenant rejection, six viewports.");
  } catch (error) {
    for (const context of browser.contexts()) for (const page of context.pages()) {
      await page.screenshot({path:out+"/failure-"+browser.contexts().indexOf(context)+".png",fullPage:true}).catch(()=>{});
      console.error("Fixture failure URL:",page.url(),"alerts:",await page.getByRole("alert").allTextContents().catch(()=>[]));
    }
    throw error;
  } finally { await browser.close(); }
}
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{await db.$disconnect();await pool.end();});
