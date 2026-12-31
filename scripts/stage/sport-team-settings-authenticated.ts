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

const base = "http://127.0.0.1:3000", out = ".tmp/sport-team-settings-auth";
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
  const season="sport-qa-season", org="sport-qa-org", category="sport-qa-category", override="sport-qa-override";
  const editor="sport-qa-editor", limited="sport-qa-limited";
  await db.tenant.update({where:{id:tenantId},data:{sportCategory:"FOOTBALL"}});
  await db.season.updateMany({where:{isActive:true},data:{isActive:false}});
  await db.season.create({data:{id:season,key:season,name:"Synthetic Current Season",startDate:new Date("2026-07-01"),endDate:new Date("2027-06-30"),isActive:true}});
  for(const [id,name] of [[category,"Synthetic Organisation Member"],[override,"Synthetic Team Member"]]){
    await db.membershipCategory.create({data:{id,tenantId,name,normalizedName:name.toLowerCase(),colorHex:"#123456",legacyType:"ACTIVE_MEMBER"}});
  }
  await db.orgUnit.create({data:{id:org,tenantId,key:org,name:"Synthetic Sport Organisation",defaultMembershipCategoryId:category}});
  const existing=await db.team.create({data:{tenantId,name:"Synthetic Existing Team",slug:"synthetic-existing-team",category:"AKTIVE"}});
  const existingSeason=await db.teamSeason.create({data:{teamId:existing.id,seasonId:season,displayName:existing.name,standingsEnabled:true}});
  await actor(editor,["teams.view","teams.manage","people.view","people.manage","org.manage","users.manage_memberships"]);
  await actor(limited,["teams.view","teams.manage"]);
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
    const restricted=await newPage(limited+"@example.test");
    const eligibility=await restricted.request.get(base+"/api/teams/register-eligible-data"); assert(eligibility.ok());
    assert.equal((await eligibility.json()).organisationDefaults,null);
    assert.equal((await restricted.request.patch(base+"/api/branding/sport-profile",{data:{sportCategory:"BASKETBALL",expectedSportCategory:"FOOTBALL"}})).status(),403);
    await restricted.goto(base+"/dashboard/admin/branding");
    assert.equal(await restricted.getByLabel("Sportart des Vereins").count(),0);
    await restricted.close();
    await page.goto(base+"/dashboard/admin/branding");
    assert.equal(new URL(page.url()).pathname,"/dashboard/admin/branding");
    assert.equal(await page.getByLabel("Logo-URL").count(),0,"Sport profile must not expand existing logo upload access");
    const sport=page.getByLabel("Sportart des Vereins"); await sport.selectOption("BASKETBALL");
    const onboarding=page.getByTestId("sport-profile-onboarding"); await onboarding.waitFor();
    assert((await onboarding.innerText()).includes("Rangliste als Vorschlag aus"));
    await page.getByRole("button",{name:"Sportprofil speichern"}).click();
    await page.getByText("Sportprofil gespeichert.",{exact:true}).waitFor();
    assert.equal((await db.tenant.findUniqueOrThrow({where:{id:tenantId}})).sportCategory,"BASKETBALL");
    assert.equal((await db.teamSeason.findUniqueOrThrow({where:{id:existingSeason.id}})).standingsEnabled,true);
    const existingApi=base+"/api/teams/"+existing.id+"/team-seasons/"+existingSeason.id+"/publication";
    const reviewed={websiteVisible:existingSeason.websiteVisible,infoboardVisible:existingSeason.infoboardVisible,showNextMatch:existingSeason.showNextMatch,showNextTournament:existingSeason.showNextTournament,standingsEnabled:existingSeason.standingsEnabled,tournamentOnly:existingSeason.tournamentOnly,squadWebsiteVisible:existingSeason.squadWebsiteVisible,trainerTeamWebsiteVisible:existingSeason.trainerTeamWebsiteVisible,trainingWebsiteVisible:existingSeason.trainingWebsiteVisible};
    const concurrent=await Promise.all([
      page.request.patch(existingApi,{data:{expected:reviewed,showNextMatch:!reviewed.showNextMatch}}),
      page.request.patch(existingApi,{data:{expected:reviewed,showNextTournament:!reviewed.showNextTournament}}),
    ]);
    assert.deepEqual(concurrent.map(r=>r.status()).sort(),[200,409],"Only one reviewed snapshot may win");
    const afterRace=await db.teamSeason.findUniqueOrThrow({where:{id:existingSeason.id}});
    assert.equal(Number(afterRace.showNextMatch!==reviewed.showNextMatch)+Number(afterRace.showNextTournament!==reviewed.showNextTournament),1);
    console.log("PASS: own tenant role sport profile, denied restricted actor and atomic reviewed write race");
    await onboarding.getByRole("link",{name:"Team konfigurieren"}).click();
    await page.getByTestId("team-registration-workspace").waitFor();
    await page.getByLabel("Teamname *",{exact:true}).fill("Synthetic Sport Profile Team");
    await page.getByLabel("Saison *",{exact:true}).selectOption(season);
    await page.getByLabel("Organisationseinheit hinzufügen").selectOption(org);
    assert((await page.getByTestId("registration-membership-default").innerText()).includes("Synthetic Organisation Member"));
    const presets=page.getByTestId("sport-offer-presets");
    const standings=page.getByRole("switch",{name:"Ranglisten erlauben"});
    await presets.getByRole("button",{name:"Ligabetrieb"}).click();
    assert.equal(await page.getByLabel("Teilnahmetyp").inputValue(),"COMPETITION"); assert.equal(await standings.getAttribute("aria-checked"),"false");
    await presets.getByRole("button",{name:"Turnierbetrieb"}).click();
    assert(await standings.isDisabled()); assert.equal(await standings.getAttribute("aria-checked"),"false");
    await presets.getByRole("button",{name:"Training",exact:true}).click();
    assert.equal(await page.getByLabel("Teilnahmetyp").inputValue(),"TRAINING");
    assert(await standings.isEnabled()); assert.equal(await standings.getAttribute("aria-checked"),"false");
    await standings.click(); // explicitly override a recommended default, without granting publication
    assert.equal(await standings.getAttribute("aria-checked"),"true");
    await page.getByRole("switch",{name:"Team-Saison aktivieren"}).click();
    const review=page.getByRole("switch",{name:"Vorschau bestätigen"});
    assert.equal(await review.getAttribute("aria-checked"),"false","Activation must not silently confirm publication review");
    assert(await page.getByRole("button",{name:"Team registrieren",exact:true}).isDisabled());
    await review.click();
    assert.equal(await review.getAttribute("aria-checked"),"true");
    assert(await page.getByRole("button",{name:"Team registrieren",exact:true}).isEnabled());
    for(const width of [1920,1440,1280,430,390,360]){
      await page.setViewportSize({width,height:900});await presets.scrollIntoViewIfNeeded();
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Registration overflow "+width);
      await page.screenshot({path:out+"/register-"+width+".png",fullPage:true});
    }
    await page.setViewportSize({width:1440,height:900});
    await page.getByRole("button",{name:"Team registrieren",exact:true}).click();
    await page.waitForURL("**/dashboard/teams/*/administration");
    const team=await db.team.findUniqueOrThrow({where:{tenantId_slug:{tenantId,slug:"synthetic-sport-profile-team"}}});
    const teamSeason=await db.teamSeason.findUniqueOrThrow({where:{teamId_seasonId:{teamId:team.id,seasonId:season}}});
    assert.equal(teamSeason.standingsEnabled,true);assert(!teamSeason.websiteVisible&&!teamSeason.infoboardVisible&&!teamSeason.squadWebsiteVisible&&!teamSeason.trainingWebsiteVisible);
    console.log("PASS: private sport neutral registration and explicit override");
    const api=base+"/api/teams/"+team.id+"/team-seasons/"+teamSeason.id+"/publication";
    const expected={websiteVisible:teamSeason.websiteVisible,infoboardVisible:teamSeason.infoboardVisible,showNextMatch:teamSeason.showNextMatch,showNextTournament:teamSeason.showNextTournament,standingsEnabled:teamSeason.standingsEnabled,tournamentOnly:teamSeason.tournamentOnly,squadWebsiteVisible:teamSeason.squadWebsiteVisible,trainerTeamWebsiteVisible:teamSeason.trainerTeamWebsiteVisible,trainingWebsiteVisible:teamSeason.trainingWebsiteVisible};
    const stale=await page.request.patch(api,{data:{standingsEnabled:false,expected:{...expected,showNextMatch:!expected.showNextMatch}}});
    assert.equal(stale.status(),409,await stale.text());assert((await db.teamSeason.findUniqueOrThrow({where:{id:teamSeason.id}})).standingsEnabled);
    await page.goto(base+"/dashboard/teams/"+team.id);
    await page.getByText("Team verwalten",{exact:true}).click();
    await page.getByTestId("team-settings-edit-button").click();
    const settings=page.getByTestId("team-settings-card");
    const effective=settings.getByTestId("effective-sport-offer"); await effective.waitFor();
    assert((await effective.innerText()).includes("gültige Liga-Datenquelle fehlt"));
    await effective.getByRole("button",{name:"Sportprofil-Vorschlag übernehmen"}).click();
    assert((await effective.innerText()).includes("Rangliste in dieser Saison deaktiviert"));
    const [saved]=await Promise.all([page.waitForResponse(r=>r.url()===api&&r.request().method()==="PATCH"),settings.getByRole("button",{name:"Team speichern"}).first().click()]);
    assert(saved.ok(),await saved.text());
    assert.equal((await db.teamSeason.findUniqueOrThrow({where:{id:teamSeason.id}})).standingsEnabled,false);
    await effective.waitFor();
    for(const width of [1920,1440,1280,430,390,360]){
      await page.setViewportSize({width,height:900});await effective.scrollIntoViewIfNeeded();
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Settings overflow "+width);
      await page.screenshot({path:out+"/settings-"+width+".png",fullPage:true});
    }
    await page.setViewportSize({width:1440,height:900});
    await settings.getByText("Mitgliedschaftsvorschlag",{exact:true}).click();
    const membership=settings.getByTestId("effective-membership-default"); await membership.waitFor();
    assert((await membership.innerText()).includes("Synthetic Organisation Member"));
    const membershipSelect=settings.getByRole("combobox",{name:"Mitgliedschaftstyp für Synthetic Sport Organisation"});
    await membershipSelect.selectOption(override);
    await settings.getByRole("button",{name:"Vorschlag speichern"}).click();
    await membership.getByText("Synthetic Team Member",{exact:true}).waitFor();
    const link=await db.teamSeasonOrgUnit.findUniqueOrThrow({where:{teamSeasonId_orgUnitId:{teamSeasonId:teamSeason.id,orgUnitId:org}}});
    assert.equal(link.membershipCategoryOverrideId,override);
    await membershipSelect.selectOption("");
    await settings.getByRole("button",{name:"Vorschlag speichern"}).click();
    await membership.getByText("Synthetic Organisation Member",{exact:true}).waitFor();
    assert.equal((await db.teamSeasonOrgUnit.findUniqueOrThrow({where:{id:link.id}})).membershipCategoryOverrideId,null);
    await page.close();
    console.log("Sport profile: role-gated onboarding and inheritance, real neutral presets and explicit season override, private registration, stale snapshot rejection, confirmed settings and membership override/revert, six desktop/mobile widths each.");
  } catch(error) {
    for (const context of browser.contexts()) for (const page of context.pages()) {
      await page.screenshot({path:out+"/failure-"+browser.contexts().indexOf(context)+".png",fullPage:true}).catch(()=>{});
      console.error("Synthetic fixture failure URL:",page.url(),"alerts:",await page.getByRole("alert").allTextContents().catch(()=>[]));
    }
    throw error;
  } finally { await browser.close(); }
}
main().catch(error=>{console.error(error);process.exitCode=1}).finally(async()=>{await db.$disconnect();await pool.end()});
