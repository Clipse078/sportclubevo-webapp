// Signed-in feature/security verification using only the disposable local database.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { chromium, type Page } from "playwright";
import { emitSyntheticVisualEvidence } from "./emit-synthetic-visual-evidence";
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
  const revokedEditor = "registration-qa-revoked-editor";
  await db.tenant.update({where:{id:tenantId},data:{websiteEnabled:true}});
  await db.tenant.create({data:{id:otherTenant,key:otherTenant,name:"Synthetic Other Club"}});
  await db.season.updateMany({where:{isActive:true},data:{isActive:false}});
  await db.season.create({data:{id:season,key:season,name:"Synthetic Current Season",startDate:new Date("2026-07-01"),endDate:new Date("2027-06-30"),isActive:true}});
  for(const unit of units) await db.orgUnit.create({data:{id:unit,tenantId,key:unit,name:unit}});
  await db.orgUnit.create({data:{id:foreign,key:foreign,tenantId:otherTenant,name:"Synthetic Foreign Unit"}});
  await actor(reader,[]);
  await actor(revokedEditor,["teams.manage"]);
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
    const actorId=(await(await page.request.get(base+"/api/auth/session")).json()).user.id;
    assert.equal(typeof actorId,"string");
    async function assertCreateAudit(teamId:string,expected:Record<string,unknown>){
      const records=await db.auditLog.findMany({where:{tenantId,actorUserId:actorId,moduleKey:"teams",entityType:"Team",entityId:teamId,action:"CREATE"},select:{afterJson:true}});
      assert.equal(records.length,1,"Exactly one transactional creation audit");
      const data=records[0].afterJson as Record<string,unknown>;
      for(const [key,value] of Object.entries(expected))assert.deepEqual(data[key],value,"Audit "+key);
    }
    const path="/dashboard/teams/register";
    const eligiblePath="/api/teams/register-eligible-data";
    const initialApi=await page.request.get(base+eligiblePath);assert(initialApi.ok());
    assert((initialApi.headers()["cache-control"]??"").includes("no-store"));
    const eligible=await initialApi.json();
    for(const unit of units)assert(eligible.orgUnits.some((row:{id:string})=>row.id===unit));
    assert(!eligible.orgUnits.some((row:{id:string})=>row.id===foreign));
    // Inspect actual authenticated server HTML before any browser JavaScript.
    const html=await page.request.get(base+path);assert(html.ok());
    const markup=await html.text();
    assert(markup.includes('data-testid="team-registration-workspace"'));
    assert(markup.includes("Synthetic Current Season")&&units.every(unit=>markup.includes(unit)));
    assert(!markup.includes("Synthetic Foreign Unit")&&!markup.includes(foreign));
    let duplicateReads=0;
    page.on("request",request=>{if(new URL(request.url()).pathname===eligiblePath)duplicateReads++;});
    await page.goto(base+path);
    await page.getByTestId("team-registration-workspace").waitFor();
    await page.getByLabel("Teamname *",{exact:true}).and(page.locator(":enabled")).waitFor();
    assert.equal(duplicateReads,0,"No redundant hydration-time eligible-data GET");
    await page.getByLabel("Teamname *",{exact:true}).fill("Synthetic registration draft");
    await page.getByLabel("Saison *",{exact:true}).selectOption(season);
    for(const unit of units) await page.getByLabel("Organisationseinheit hinzufügen").selectOption(unit);
    await page.getByRole("button",{name:"Einheit 2 nach oben"}).click();
    assert((await page.getByText("Primärorganisation",{exact:true}).locator("..").innerText()).includes(units[1]));
    assert.equal(await page.getByTestId("team-registration-workspace").locator("button[type=submit]").count(),1);
    assert(await page.getByRole("switch",{name:"Website sichtbar"}).isDisabled());
    assert(await page.getByRole("switch",{name:"Infoboard freigeben"}).isDisabled());
    assert.equal(await page.getByTestId("team-registration-workspace").getByRole("checkbox").count(),0);
    for(const width of [1920,1440,1280,430,390,360]){
      await page.setViewportSize({width,height:900});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Overflow "+width);
      const draftButton=page.getByRole("button",{name:"Entwurf speichern",exact:true});
      const draftBox=await draftButton.boundingBox();
      const headerBox=await page.getByTestId("team-registration-workspace").locator("header").boundingBox();
      assert(draftBox&&headerBox&&draftBox.height>=44);
      if(width>=1280)assert(Math.abs(draftBox.y-headerBox.y)<12,"Desktop header action "+width);
      else{
        assert(draftBox.y>headerBox.y+headerBox.height,"Touch action follows the review "+width);
        for(const label of ["Teamname *","Saison *","Organisationseinheit hinzufügen"]){
          const box=await page.getByLabel(label,{exact:true}).boundingBox();
          assert(box&&box.height>=44,"Touch field "+label+" "+width);
        }
      }
      await page.screenshot({path:out+"/register-"+width+".png",fullPage:true});
      if(width===1440||width===390) await emitSyntheticVisualEvidence(page,"registration-"+width,path);
      // The shell's lazy notification surface still renders the actual accessible
      // panel on keyboard intent and never obscures the registration route.
      const bell=page.getByRole("button",{name:/^Benachrichtigungen(?:,|$)/});
      await bell.focus();await page.keyboard.press("Enter");
      const notificationRefresh=page.getByRole("switch",{name:/In diesem Tab/});
      await notificationRefresh.waitFor({state:"visible"});
      assert.equal(await page.getByRole("link",{name:"Alle Benachrichtigungen",exact:true}).count(),1);
      await page.keyboard.press("Escape");
      await notificationRefresh.waitFor({state:"hidden"});
      assert.equal(await bell.getAttribute("aria-expanded"),"false");
    }
    await page.setViewportSize({width:1440,height:900});
    await page.getByRole("button",{name:"Entwurf speichern"}).click();
    await page.waitForURL("**/dashboard/teams/*/administration");
    const draftTeam=await db.team.findUniqueOrThrow({where:{tenantId_slug:{tenantId,slug:"synthetic-registration-draft"}}});
    const draft=await db.teamSeason.findUniqueOrThrow({where:{teamId_seasonId:{teamId:draftTeam.id,seasonId:season}},include:{orgUnits:{orderBy:{displayOrder:"asc"}}}});
    assert.equal(draft.status,"INACTIVE"); assert(!draft.websiteVisible && !draft.infoboardVisible && !draftTeam.websiteVisible && !draftTeam.infoboardVisible);
    assert(!draft.squadWebsiteVisible && !draft.trainerTeamWebsiteVisible && !draft.trainingWebsiteVisible);
    assert.deepEqual(draft.orgUnits.map(row=>[row.orgUnitId,row.isPrimary,row.displayOrder]),[[units[1],true,0],[units[0],false,1],[units[2],false,2]]);
    await assertCreateAudit(draftTeam.id,{registrationMode:"DRAFT",teamSeasonId:draft.id,primaryOrgUnitId:units[1],orgUnitIds:[units[1],units[0],units[2]],websiteVisible:false,infoboardVisible:false});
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
    await page.getByLabel("Teamname *",{exact:true}).and(page.locator(":enabled")).waitFor();
    assert.equal(duplicateReads,0,"A new route visit also renders fresh authorised choices without a duplicate GET");
    await page.getByLabel("Teamname *",{exact:true}).fill("Synthetic registration public");
    await page.getByLabel("Saison *",{exact:true}).selectOption(season);
    await page.getByLabel("Organisationseinheit hinzufügen").selectOption(units[0]);
    await page.getByRole("switch",{name:"Team-Saison aktivieren"}).click();
    await page.getByRole("switch",{name:"Website sichtbar"}).click();
    const submit=page.getByRole("button",{name:"Team registrieren",exact:true});
    assert(await submit.isDisabled());
    const review=page.getByRole("switch",{name:"Vorschau bestätigt"});
    assert.equal(await review.getAttribute("aria-checked"),"false");
    await review.focus();await page.keyboard.press("Space");
    assert.equal(await review.getAttribute("aria-checked"),"true");
    assert(await submit.isEnabled());
    await page.keyboard.press("Space");
    assert.equal(await review.getAttribute("aria-checked"),"false");assert(await submit.isDisabled());
    await page.keyboard.press("Enter");assert(await submit.isEnabled());
    await page.getByRole("switch",{name:"Infoboard freigeben"}).click();
    assert(await submit.isDisabled());assert.equal(await review.getAttribute("aria-checked"),"false");
    await review.focus();await page.keyboard.press("Space");assert(await submit.isEnabled());
    for(const width of [390,320,1440]){
      await page.setViewportSize({width,height:900});
      await review.scrollIntoViewIfNeeded();
      const switchBox=await review.boundingBox();
      assert(switchBox&&switchBox.width>=44&&switchBox.height>=44,JSON.stringify({scope:"publication review",width,switchBox}));
      assert(await review.isVisible());
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      assert.equal(await page.getByTestId("team-registration-workspace").getByRole("checkbox").count(),0);
      // Verify the real hit target, not only layout visibility under fixed mobile navigation.
      assert(await review.evaluate(node=>{
        const r=node.getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
        return !!hit&&(node===hit||node.contains(hit));
      }),"Publication review obscured at "+width);
      if(width===390||width===1440)await emitSyntheticVisualEvidence(page,"publication-review-"+width,path);
      // Native scrolling honours the form action’s fixed-navigation clearance, including after rotation/resize.
      await submit.evaluate(node=>node.scrollIntoView({block:"nearest",inline:"nearest",behavior:"instant"}));
      const reachability=await submit.evaluate(node=>{
        const r=node.getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
        const nav=document.querySelector("[data-sce-mobile-bottom-nav]");
        const visibleNav=nav?.getBoundingClientRect();
        return {hit:!!hit&&(node===hit||node.contains(hit)),bottom:r.bottom,navTop:visibleNav&&visibleNav.height>0?visibleNav.top:null,margin:getComputedStyle(node).scrollMarginBottom};
      });
      if(width===320)await emitSyntheticVisualEvidence(page,"publication-action-320",path);
      assert(reachability.hit&& (width>=768||reachability.navTop===null||reachability.bottom<=reachability.navTop-1),"Publication submit obscured at "+width+": "+JSON.stringify(reachability));
      if(width<768)assert(parseFloat(reachability.margin)>=60,"Missing fixed-navigation scroll clearance at "+width);
      await page.screenshot({path:out+"/publication-review-"+width+".png",fullPage:true});
    }
    await submit.click();
    await page.waitForURL("**/dashboard/teams/*/administration");
    const publicTeam=await db.team.findUniqueOrThrow({where:{tenantId_slug:{tenantId,slug:"synthetic-registration-public"}}});
    const publicSeason=await db.teamSeason.findUniqueOrThrow({where:{teamId_seasonId:{teamId:publicTeam.id,seasonId:season}}});
    assert(publicTeam.websiteVisible && publicTeam.infoboardVisible && publicSeason.websiteVisible && publicSeason.infoboardVisible);
    assert(!publicSeason.squadWebsiteVisible && !publicSeason.trainerTeamWebsiteVisible && !publicSeason.trainingWebsiteVisible);
    await assertCreateAudit(publicTeam.id,{registrationMode:"ACTIVE",teamSeasonId:publicSeason.id,websiteVisible:true,infoboardVisible:true,primaryOrgUnitId:units[0]});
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
      [{registrationMode:"ACTIVE",websiteVisible:true,publicationReview:{seasonId:season,existingTeamId:null,websiteVisible:true,infoboardVisible:false,seasonIsActive:false,tenantWebsiteEnabled:true,rootWebsiteVisible:true,rootInfoboardVisible:false}},409],
    ] as const){
      const response=await page.request.post(api,{data:{...body,...changed}});assert.equal(response.status(),status,await response.text());
    }
    const legacy={seasonId:season,orgUnitIds:[units[0]],team:{name:"Synthetic legacy private"},participationType:"TRAINING"};
    const legacyResponse=await page.request.post(api,{data:legacy});assert.equal(legacyResponse.status(),201,await legacyResponse.text());
    const legacyTeam=await db.team.findUniqueOrThrow({where:{tenantId_slug:{tenantId,slug:"synthetic-legacy-private"}}});
    const legacySeason=await db.teamSeason.findUniqueOrThrow({where:{teamId_seasonId:{teamId:legacyTeam.id,seasonId:season}}});
    assert.equal(legacySeason.status,"ACTIVE");assert(!legacySeason.websiteVisible&&!legacySeason.infoboardVisible&&!legacySeason.squadWebsiteVisible&&!legacySeason.trainerTeamWebsiteVisible&&!legacySeason.trainingWebsiteVisible);
    await assertCreateAudit(legacyTeam.id,{registrationMode:"ACTIVE",teamSeasonId:legacySeason.id,primaryOrgUnitId:units[0],websiteVisible:false,infoboardVisible:false});
    const bypass=await page.request.post(api,{data:{...legacy,team:{name:"Synthetic legacy public bypass"},websiteVisible:true}});
    assert.equal(bypass.status(),409,await bypass.text());
    assert.equal(await db.team.count({where:{tenantId,slug:"synthetic-legacy-public-bypass"}}),0);
    const read=await newPage(reader+"@example.test");
    assert.equal((await read.request.get(base+eligiblePath)).status(),403);
    const readerHtml=await (await read.request.get(base+path)).text();
    assert(!readerHtml.includes('data-testid="team-registration-workspace"')&&!readerHtml.includes(units[0]));
    assert.equal((await read.request.post(api,{data:body})).status(),403);
    assert.equal((await read.request.post(api,{data:legacy})).status(),403);
    const revoked=await newPage(revokedEditor+"@example.test");
    const manage=await db.permission.findUniqueOrThrow({where:{key:"teams.manage"}});
    await db.userPermissionOverride.create({data:{tenantId,userId:revokedEditor,permissionId:manage.id,effect:"DENY"}});
    assert.equal((await revoked.request.get(base+eligiblePath)).status(),403);
    const revokedHtml=await (await revoked.request.get(base+path)).text();
    assert(!revokedHtml.includes('data-testid="team-registration-workspace"')&&!revokedHtml.includes(units[0]));
    const denied=await revoked.request.post(api,{data:{...legacy,team:{name:"Synthetic revoked legacy"}}});
    assert.equal(denied.status(),403,await denied.text());
    assert.equal(await db.team.count({where:{tenantId,slug:"synthetic-revoked-legacy"}}),0);
    // Force just one synthetic audit write to fail in this disposable database.
    // Identity, season and association rows must all roll back with the audit.
    await db.$executeRaw`CREATE FUNCTION sce_registration_qa_reject_audit() RETURNS trigger LANGUAGE plpgsql AS $qa$ BEGIN RAISE EXCEPTION 'Synthetic audit failure'; END; $qa$`;
    try {
      await db.$executeRaw`CREATE TRIGGER sce_registration_qa_reject_audit BEFORE INSERT ON "AuditLog" FOR EACH ROW WHEN (NEW."moduleKey" = 'teams' AND NEW."afterJson"->>'slug' = 'synthetic-registration-audit-failure') EXECUTE FUNCTION sce_registration_qa_reject_audit()`;
      try {
        const broken=await page.request.post(api,{data:{...legacy,team:{name:"Synthetic registration audit failure"}}});
        assert.equal(broken.status(),500,await broken.text());
        assert.equal((await broken.json()).error,"Team konnte nicht registriert werden.");
        assert.equal(await db.team.count({where:{tenantId,slug:"synthetic-registration-audit-failure"}}),0);
        assert.equal(await db.teamSeason.count({where:{team:{tenantId,slug:"synthetic-registration-audit-failure"}}}),0);
      } finally { await db.$executeRaw`DROP TRIGGER sce_registration_qa_reject_audit ON "AuditLog"`; }
    } finally { await db.$executeRaw`DROP FUNCTION sce_registration_qa_reject_audit()`; }
    assert.equal(await db.team.count({where:{tenantId,name:"Synthetic rejected"}}),0);
    await revoked.close();await read.close(); await page.close();
    console.log("PASS: ordered primary and secondary links, private inactive draft, explicit private activation, keyboard review switch and active publication, stale and mode-less publication review, legacy fresh denial, exactly-once atomic audit and forced rollback, cross-tenant rejection, six viewports.");
  } catch (error) {
    for (const context of browser.contexts()) for (const page of context.pages()) {
      await page.screenshot({path:out+"/failure-"+browser.contexts().indexOf(context)+".png",fullPage:true}).catch(()=>{});
      console.error("Fixture failure URL:",page.url(),"alerts:",await page.getByRole("alert").allTextContents().catch(()=>[]));
    }
    throw error;
  } finally { await browser.close(); }
}
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{await db.$disconnect();await pool.end();});
