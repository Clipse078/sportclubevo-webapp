// Exact signed-in release verification. All mutations target the guarded
// disposable verification database. No external requests or hosted writes.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { chromium, type Page } from "playwright";
import { hashPassword } from "@/lib/auth/password";
import { assertSafeVerificationDatabase, assertVerificationMutationAuthorized } from "@/lib/test/safe-verification-database";
import { SCE_DS2_07G_VERIFICATION_TENANT_ID as tenantId, SCE_DS2_07G_VERIFICATION_PERSONA_EMAIL as email,
  SCE_DS2_07G_VERIFICATION_TENANT_KEY as tenantKey, SCE_DS2_07G_VERIFICATION_USER_ID as userId } from "@/lib/design-system/sce-ds2-07g-verification-fixture-constants";
import { workflowRolePrerequisites } from "@/lib/permissions/workflow-role-prerequisites";

const base="http://127.0.0.1:3000", out=".tmp/teams-seasons-auth";
const password=process.env.SCE_DS2_07G_VERIFICATION_PERSONA_PASSWORD;
assert(password && process.env.APP_ENV==="local" && process.env.CI==="true");
assertVerificationMutationAuthorized();
const url=assertSafeVerificationDatabase();
assert.equal(process.env.DATABASE_URL,url);assert.equal(process.env.DIRECT_URL,url);
const pool=new Pool({connectionString:url});
const db=new PrismaClient({adapter:new PrismaPg(pool)});
const previous="team-qa-previous", current="team-qa-current", future="team-qa-future", unit="team-qa-unit", foreign="team-qa-foreign";
const team="team-qa-live", inactive="team-qa-inactive", unassigned="team-qa-unassigned", secondary="team-qa-secondary";
const currentTeam=team+"-current", futureTeam=team+"-future";
const planning="/dashboard/org-units?view=kaderplanung&from="+current+"&to="+future;
const rollover=base+"/api/seasons/"+future+"/team-rollover";
const publication=(id=team,season=currentTeam)=>base+"/api/teams/"+id+"/team-seasons/"+season+"/publication";
async function login(page:Page,loginEmail=email){
  const csrf=await page.request.get(base+"/api/auth/csrf");assert(csrf.ok());
  assert((await page.request.post(base+"/api/auth/callback/credentials",{form:{csrfToken:(await csrf.json()).csrfToken,email:loginEmail,password:password!,json:"true"}})).ok());
  assert.equal((await(await page.request.get(base+"/api/auth/session")).json()).user.email,loginEmail);
}
async function shot(page:Page,name:string){
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Overflow "+name);
  await page.screenshot({path:out+"/"+name+".png",fullPage:true});
  // Only guarded synthetic fixture screenshots; never use hosted or customer data.
  if(process.env.SCE_FIRST_SIX_ENABLED==="true" && /^(legacy-detail-(320|390|1440|3440)|catalog-(390|1440)|tariff-(390|1440)|team-create-(320|390|1440|3440)|roster-review-(390|1440))$/.test(name)){
    const encoded=(await page.screenshot({type:"jpeg",quality:50,fullPage:true,scale:"css"})).toString("base64");
    const chunks=encoded.match(/.{1,8000}/g)??[];
    chunks.forEach((chunk,index)=>console.log("SCE_VISUAL_EVIDENCE "+name+" "+(index+1)+"/"+chunks.length+" "+chunk));
  }
}
async function main(){
  await db.tenant.update({where:{id:tenantId},data:{websiteEnabled:true}});
  await db.tenant.create({data:{id:foreign,key:foreign,name:"Synthetic Foreign Team Club"}});
  // Verification database only: select a single canonical active period.
  await db.season.updateMany({where:{isActive:true},data:{isActive:false}});
  await db.season.createMany({data:[
    {id:previous,key:"qa-2025-26",name:"Synthetic Previous Season",startDate:new Date("2025-07-01"),endDate:new Date("2026-06-30")},
    {id:current,key:"qa-2026-27",name:"Synthetic Current Season",startDate:new Date("2026-07-01"),endDate:new Date("2027-06-30"),isActive:true},
    {id:future,key:"qa-2027-28",name:"Synthetic Future Season",startDate:new Date("2027-07-01"),endDate:new Date("2028-06-30")},
  ]});
  await db.orgUnit.create({data:{id:unit,tenantId,key:unit,name:"Synthetic Sporting Unit"}});
  await db.orgUnit.create({data:{id:unit+"-second",tenantId,key:unit+"-second",name:"Synthetic Second Unit"}});
  await db.orgUnit.create({data:{id:foreign+"-unit",tenantId:foreign,key:foreign+"-unit",name:"Synthetic Private Unit"}});
  for(const [id,name,owner] of [[team,"Synthetic Red",tenantId],[inactive,"Synthetic Inactive",tenantId],[unassigned,"Synthetic Unassigned",tenantId],
    [secondary,"Synthetic Secondary",tenantId],[foreign,"Synthetic Private Foreign",foreign]]){
    await db.team.create({data:{id,tenantId:owner,name,slug:id,category:"AKTIVE",ageGroup:"Aktive",websiteVisible:true,infoboardVisible:true}});
  }
  for(const [id,name,status] of [[team,"Synthetic Red","ACTIVE"],[inactive,"Synthetic Inactive","INACTIVE"],[secondary,"Synthetic Secondary","ACTIVE"],[foreign,"Synthetic Private Foreign","ACTIVE"]] as const){
    await db.teamSeason.create({data:{id:id+"-current",teamId:id,seasonId:current,displayName:name,status,websiteVisible:false,infoboardVisible:true}});
  }
  await db.teamSeason.create({data:{id:inactive+"-previous",teamId:inactive,seasonId:previous,displayName:"Synthetic Inactive",status:"ACTIVE",websiteVisible:false,infoboardVisible:false}});
  await db.teamSeason.create({data:{id:futureTeam,teamId:team,seasonId:future,displayName:"Synthetic Red Future",websiteVisible:false,infoboardVisible:false}});
  await db.teamSeasonOrgUnit.create({data:{tenantId,teamSeasonId:secondary+"-current",orgUnitId:unit,isPrimary:true}});
  // Historic and upcoming same-team occurrences verify real month queries.
  for(const [id,title,date] of [["nov","Synthetic November Training","2026-11-03"],["jan","Synthetic January Training","2027-01-05"]]){
    const series="programme-qa-"+id;
    await db.trainingSeries.create({data:{id:series,tenantId,teamSeasonId:currentTeam,title,startsAt:"17:00",endsAt:"18:00",timezone:"Europe/Zurich",planningStage:"APPROVED"}});
    await db.trainingSession.create({data:{id:series+"-session",tenantId,trainingSeriesId:series,teamSeasonId:currentTeam,date:new Date(date+"T00:00:00Z"),weekday:"TUESDAY",startAt:new Date(date+"T16:00:00Z"),endAt:new Date(date+"T17:00:00Z"),timezone:"Europe/Zurich"}});
  }
  for(const width of [1440,390]){
    const id="team-qa-player-"+width;
    await db.person.create({data:{id,tenantId,firstName:"Synthetic",lastName:"Roster"+width,isPlayer:true,isActive:true}});
    await db.playerSquadMember.createMany({data:[
      {id:id+"-primary",teamSeasonId:currentTeam,personId:id,status:"ACTIVE",isWebsiteVisible:false},
      {id:id+"-secondary",teamSeasonId:secondary+"-current",personId:id,status:"INJURED",isWebsiteVisible:false},
    ]});
    assert.equal(await db.$executeRaw`UPDATE "PlayerSquadMember" SET "rosterPrimarySeasonId"=${current} WHERE id=${id+"-primary"}`,1);
  }
  const readOnly="team-qa-reader", readOnlyEmail=readOnly+"@example.test";
  const role=await db.role.create({data:{key:readOnly,name:"Synthetic Team Reader",scope:"TENANT",tenantId}});
  for(const key of new Set(["workspace.view",...workflowRolePrerequisites.rosterRead.keys])){
    const permission=await db.permission.findUniqueOrThrow({where:{key}});
    await db.rolePermission.create({data:{roleId:role.id,permissionId:permission.id}});
  }
  await db.user.create({data:{id:readOnly,tenantId,email:readOnlyEmail,firstName:"Synthetic",lastName:"Reader",passwordHash:await hashPassword(password!)}});
  await db.tenantMembership.create({data:{tenantId,userId:readOnly,isActive:true}});
  await db.userRole.create({data:{tenantId,userId:readOnly,roleId:role.id}});
  mkdirSync(out,{recursive:true});
  const browser=await chromium.launch({headless:true});
  const timings:{width:number;route:string;ms:number;lcp:number|null}[]=[];
  try{
    for(const width of [1440,390]){
      const page=await browser.newPage({viewport:{width,height:900},locale:"de-CH",timezoneId:"Europe/Zurich"});
      page.setDefaultTimeout(30000);
      await page.route("**/*",r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
      await page.addInitScript(()=>{
        (window as Window & {qaLcp?:number}).qaLcp=0;
        new PerformanceObserver(list=>{const e=list.getEntries().at(-1);if(e)(window as Window & {qaLcp?:number}).qaLcp=e.startTime;})
          .observe({type:"largest-contentful-paint",buffered:true});
      });
      await login(page);
      async function visit(path:string,marker:string){
        const start=performance.now();await page.goto(base+path);await page.getByTestId(marker).first().waitFor();
        timings.push({width,route:path,ms:performance.now()-start,lcp:await page.evaluate(()=>(window as Window & {qaLcp?:number}).qaLcp||null)});
      }
      await visit("/dashboard/teams","teams-overview-grid");
      // The shared search trigger stays immediately available; the actual search
      // code is only mounted on demand. Check native focus, exact team scope, and reset.
      const searchTrigger=page.getByRole("button",{name:"Verein durchsuchen",exact:true});
      assert.equal(await page.getByRole("combobox",{name:"Verein durchsuchen"}).count(),0);
      if(width===1440) { await searchTrigger.focus(); await searchTrigger.press("Control+k"); }
      else await searchTrigger.click();
      const searchInput=page.getByRole("combobox",{name:"Verein durchsuchen"});
      await searchInput.waitFor();
      await page.waitForFunction(()=>document.activeElement?.getAttribute("role")==="combobox" &&
        document.activeElement?.getAttribute("aria-label")==="Verein durchsuchen");
      await searchInput.fill("Team Synthetic Red");
      await page.getByRole("option",{name:/Synthetic Red/}).first().waitFor();
      assert.equal(await page.getByRole("option",{name:/Synthetic Private Foreign/}).count(),0);
      if(width===1440) await searchInput.press("Escape");
      else await page.getByRole("button",{name:"Suche schliessen"}).click();
      await searchInput.waitFor({state:"detached"});
      await page.waitForFunction(()=>document.activeElement?.getAttribute("aria-label")==="Verein durchsuchen");
      await searchTrigger.click();
      await searchInput.waitFor();
      assert.equal(await searchInput.inputValue(),"");
      await page.getByRole("button",{name:"Suche schliessen"}).click();
      await searchInput.waitFor({state:"detached"});
      const row=page.getByTestId("team-directory-row-"+team);
      assert((await row.textContent())?.includes("Intern"));
      assert((await page.getByTestId("team-directory-row-"+inactive).textContent())?.includes("Inaktiv"));
      assert((await page.getByTestId("team-directory-row-"+unassigned).textContent())?.includes("Nicht zugeordnet"));
      assert.equal(await page.getByTestId("team-directory-row-"+foreign).count(),0);
      await page.getByLabel("Teamstatus").selectOption("inactive");
      await row.waitFor({state:"detached"});
      await page.getByLabel("Teamstatus").selectOption("");
      await shot(page,"directory-"+width);
      await row.click();
      const header=page.getByTestId("team-cockpit-header-bar");
      await header.waitFor();
      const summary=header.locator("summary");
      assert((await summary.textContent())?.includes("Intern"));
      await summary.click();
      const website=header.getByRole("switch",{name:"Website"});
      const next=await website.getAttribute("aria-checked")!=="true";
      const change=page.waitForResponse(r=>r.url()===publication()&&r.request().method()==="PATCH");
      await website.click();
      assert((await change).ok());
      await page.waitForFunction(next=>document.querySelector('[data-testid="team-cockpit-channel-state"]')?.textContent?.includes(next?"Web an":"Web aus"),next);
      assert.equal((await db.teamSeason.findUniqueOrThrow({where:{id:currentTeam}})).websiteVisible,next);
      const pub=await page.request.get(base+"/api/public/"+tenantKey+"/website/teams");
      assert(pub.ok(),"Public teams "+pub.status());
      const values=(await pub.json()).data.teams as {slug:string}[];
      assert.equal(values.some(t=>t.slug===team),next);
      assert(!values.some(t=>t.slug===foreign||t.slug===inactive));
      await shot(page,"cockpit-"+width);
      if(width===1440) await page.getByTestId("team-cockpit-nav-programm").click();
      else await page.getByLabel("Teambereich").selectOption("programm");
      await page.waitForURL("**/dashboard/teams/"+team+"/programm");
      await header.waitFor();await shot(page,"programme-"+width);
      await page.getByTestId("team-programme-capabilities").waitFor();
      await page.getByTestId("team-programme-sporting").waitFor();
      assert(await page.getByRole("link",{name:"Sportangebot verwalten"}).isVisible());
      assert.equal(await page.getByRole("link",{name:/Rangliste — Details/}).count(),0);
      const programme=base+"/dashboard/teams/"+team+"/programm";
      await page.goto(programme+"?monat=2026-11&typ=TRAINING");
      await page.getByTestId("team-programme-workspace").getByText("Synthetic November Training",{exact:true}).first().waitFor();
      assert.equal(await page.getByText("Synthetic January Training",{exact:true}).count(),0);
      const filter=page.getByRole("navigation",{name:"Aktivitäten filtern"});
      await filter.getByRole("link",{name:"Turniere"}).click();
      await page.waitForURL(/typ=TOURNAMENT/);
      assert.equal(await page.getByText("Synthetic November Training",{exact:true}).count(),0);
      await page.goto(programme+"?ansicht=kalender&monat=2026-11&typ=TRAINING");
      const day=page.getByTestId("programme-calendar-day-2026-11-03");
      await day.waitFor();assert((await day.getAttribute("aria-label"))?.includes("1 Aktivitäten"));await day.click();
      await page.getByText("Synthetic November Training",{exact:true}).first().waitFor();
      for(const size of width===1440?[1920,1440,1280]:[430,390,360]){
        await page.setViewportSize({width:size,height:900});
        await shot(page,"programme-month-"+size);
      }
      await page.setViewportSize({width,height:900});
      await page.goto(programme+"?monat=2027-01&typ=TRAINING");
      await page.getByText("Synthetic January Training",{exact:true}).first().waitFor();
      assert.equal(await page.getByText("Synthetic November Training",{exact:true}).count(),0);

      assert.equal((await page.request.patch(publication(foreign,foreign+"-current"),{data:{websiteVisible:true}})).status(),404);
      // The exact review revision rejects a changed source without registering it.
      if(width===1440){
        await page.goto(base+"/dashboard/seasons");
        await page.getByRole("searchbox",{name:"Saison suchen",exact:true}).fill("Synthetic Future Season");
        await page.getByRole("button",{name:"Teams übernehmen",exact:true}).click();
        await page.getByText("Synthetic Sporting Unit · Hauptzuordnung").waitFor();
        assert.equal(await page.getByRole("list",{name:"Teams für die Übernahme"}).getByRole("checkbox").count(),0,"Rollover must use toggles");
        assert.equal(await page.getByRole("switch",{name:/Synthetic Inactive/}).isChecked(),false);
        assert.equal(await page.getByRole("switch",{name:/Synthetic Unassigned/}).isChecked(),false);
        assert.equal(await page.getByRole("switch",{name:/Synthetic Secondary/}).isChecked(),true);
        await shot(page,"rollover-review");
        const candidates=await(await page.request.get(rollover)).json();
        const picked=candidates.candidates.find((c:{id:string})=>c.id===secondary);
        assert(picked?.sourceRevision && picked.hasImmediateActiveSource);
        const old=candidates.candidates.find((c:{id:string})=>c.id===inactive);
        assert.equal(old?.sourceSeasonName,"Synthetic Previous Season");
        assert.equal(old?.hasImmediateActiveSource,false);
        assert(!candidates.candidates.some((c:{id:string})=>c.id===foreign));
        await db.orgUnit.update({where:{id:unit},data:{name:"Synthetic Changed Unit"}});
        const stale=await page.request.post(rollover,{data:{teamIds:[secondary],sourceRevisions:{[secondary]:picked.sourceRevision}}});
        assert(stale.ok());assert.equal((await stale.json()).rejectedCount,1);
        assert.equal(await db.teamSeason.count({where:{teamId:secondary,seasonId:future}}),0);
        const reloaded=await(await page.request.get(rollover)).json();
        const fresh=reloaded.candidates.find((c:{id:string})=>c.id===secondary);
        const saved=await page.request.post(rollover,{data:{teamIds:[secondary],sourceRevisions:{[secondary]:fresh.sourceRevision}}});
        assert(saved.ok());assert.equal((await saved.json()).createdCount,1);
        const placed=await db.teamSeason.findUniqueOrThrow({where:{teamId_seasonId:{teamId:secondary,seasonId:future}}});
        assert(!placed.websiteVisible&&!placed.infoboardVisible);
        assert.equal(await db.teamSeasonOrgUnit.count({where:{teamSeasonId:placed.id,orgUnitId:unit,isPrimary:true}}),1);
      }
      const person="team-qa-player-"+width;
      await page.goto(base+planning);
      const choose=page.getByRole("combobox",{name:"Zielteam für Synthetic Roster"+width});
      await choose.waitFor();await choose.selectOption(futureTeam);
      const extra=await db.teamSeason.findUniqueOrThrow({where:{teamId_seasonId:{teamId:secondary,seasonId:future}}});
      const extraSelect=page.getByRole("combobox",{name:"Zusatzteam für Synthetic Roster"+width});
      await extraSelect.selectOption(extra.id);
      const status=width===1440?"INJURED":"ABSENT";
      const statusSelect=page.getByRole("combobox",{name:"Spielerstatus für Synthetic Roster"+width,exact:true});
      await statusSelect.selectOption(status);
      await page.getByRole("button",{name:"Entwurf speichern"}).click();
      const openReview=page.getByRole("button",{name:"Kader übernehmen"});
      await openReview.waitFor();
      await page.waitForFunction(()=>Array.from(document.querySelectorAll("button")).some(b=>b.textContent==="Kader übernehmen"&&!b.disabled));
      assert.equal(await db.playerSquadMember.count({where:{personId:person,teamSeasonId:futureTeam}}),0);
      await page.reload();
      assert.equal(await choose.inputValue(),futureTeam);
      assert.equal(await extraSelect.inputValue(),extra.id);
      assert.equal(await statusSelect.inputValue(),status);
      await openReview.click();
      await page.getByRole("region",{name:"Kaderübernahme bestätigen"}).waitFor();
      await shot(page,"roster-review-"+width);
      await page.getByRole("button",{name:"Jetzt intern übernehmen"}).click();
      await choose.waitFor({state:"detached"});
      assert.equal(await db.playerSquadMember.count({where:{personId:person,teamSeasonId:futureTeam,isWebsiteVisible:false,status}}),1);
      assert.equal(await db.playerSquadMember.count({where:{personId:person,teamSeasonId:extra.id,isWebsiteVisible:false,status}}),1);
      assert.equal(await db.playerSquadMember.count({where:{personId:person,teamSeasonId:secondary+"-current",status:"INJURED"}}),1);
      const marks=await db.$queryRaw<{rosterPrimarySeasonId:string}[]>`SELECT "rosterPrimarySeasonId" FROM "PlayerSquadMember" WHERE "personId"=${person} AND "rosterPrimarySeasonId" IS NOT NULL ORDER BY "rosterPrimarySeasonId"`;
      assert.deepEqual(marks.map(x=>x.rosterPrimarySeasonId),[current,future]);
      assert.equal(await db.auditLog.count({where:{tenantId,actorUserId:userId,entityType:"PlayerSquadMember",metadataJson:{path:["personId"],equals:person}}}),2);
      await shot(page,"roster-published-"+width);
      const eligible=await page.request.get(base+"/api/teams/register-eligible-data");
      assert.equal(eligible.status(),200,await eligible.text());
      const eligibleBody=await eligible.json();
      assert(eligible.headers()["cache-control"]?.includes("no-store"));
      assert(eligibleBody.orgUnits.some((entry:{id:string})=>entry.id===unit));
      assert(eligibleBody.orgUnits.some((entry:{id:string})=>entry.id===unit+"-second"));
      assert(!eligibleBody.orgUnits.some((entry:{id:string})=>entry.id===foreign+"-unit"));
      let initialEligibilityRequests=0;
      const observeEligibility=(request:import("playwright").Request)=>{if(request.url()===base+"/api/teams/register-eligible-data")initialEligibilityRequests++;};
      page.on("request",observeEligibility);
      await page.goto(base+"/dashboard/teams/register");
      await page.getByRole("heading",{name:"Team registrieren",exact:true}).waitFor();
      await page.locator("form[data-sce-team-registration-hydrated=true]").waitFor();
      assert.equal(initialEligibilityRequests,0,"Live server eligibility must not trigger a duplicate browser request");
      assert.equal(await page.locator("[data-sce-workspace-chrome] main[data-sce-page-shell]").count(),1,"Registration must render actual canonical workspace landmark");
      const bell=page.getByRole("button",{name:/^Benachrichtigungen(?:,|$)/});
      await bell.waitFor();
      await bell.focus();await page.keyboard.press("Enter");
      const notificationRefresh=page.getByRole("switch",{name:/In diesem Tab/});
      await notificationRefresh.waitFor({state:"visible"});
      assert.equal(await page.getByRole("link",{name:"Alle Benachrichtigungen",exact:true}).count(),1);
      await page.keyboard.press("Escape");
      await notificationRefresh.waitFor({state:"hidden"});
      assert.equal(await bell.getAttribute("aria-expanded"),"false");

      const formSession=(await(await page.request.get(base+"/api/auth/session")).json()).user;
      assert.equal(formSession.activeTenantId,tenantId);
      const formScope=encodeURIComponent(JSON.stringify([formSession.id,formSession.activeTenantId,formSession.activeMembershipId]));
      const wrongScope=encodeURIComponent(JSON.stringify([formSession.id,foreign,formSession.activeMembershipId]));
      const deniedScope=await page.request.get(base+"/api/teams/register-eligible-data",{headers:{"x-sce-team-registration-context":wrongScope}});
      assert.equal(deniedScope.status(),409);assert(!("orgUnits" in await deniedScope.json()));
      // One-page STAGE successor: the optional federation select starts absent,
      // mounts after real keyboard disclosure, and shares the same scoped read with competition.
      const federationSummary=page.locator("summary").filter({hasText:"Verbandsteam zuordnen (optional)"});
      const manualPath=page.getByLabel("Verbandsteam (optional)",{exact:true});
      assert.equal(await manualPath.count(),0,"Closed optional mapping must not mount hidden rows");
      const requestedOptional=page.waitForResponse(response=>response.url()===base+"/api/teams/register-eligible-data"&&response.request().method()==="GET");
      await federationSummary.focus();await page.keyboard.press("Enter");
      const optionalResponse=await requestedOptional;
      assert(optionalResponse.ok());assert.equal(optionalResponse.request().headers()["x-sce-team-registration-context"],formScope);
      await manualPath.waitFor({state:"visible"});assert(await manualPath.isEnabled());
      assert.equal(await federationSummary.evaluate(el=>el.parentElement?.hasAttribute("open")),true);
      await federationSummary.focus();await page.keyboard.press("Enter");
      await manualPath.waitFor({state:"hidden"});
      assert.equal(await manualPath.count(),1,"Closing preserves the mounted mapping workflow");
      const participation=page.getByLabel("Teilnahmetyp",{exact:true});
      const competitionPanel=page.getByLabel("Wettkampf",{exact:true});
      assert.equal(await competitionPanel.count(),0);
      await participation.selectOption("COMPETITION");
      assert.equal(await participation.inputValue(),"COMPETITION");
      await competitionPanel.waitFor({state:"visible"});assert(await competitionPanel.isEnabled());
      await participation.selectOption("TRAINING");
      assert.equal(await participation.inputValue(),"TRAINING");await competitionPanel.waitFor({state:"detached"});
      page.off("request",observeEligibility);
      assert.equal(initialEligibilityRequests,1,"Federation and competition share one deliberately requested scoped lookup");

      const statusField=page.getByRole("switch",{name:"Team-Saison aktivieren",exact:true});
      await statusField.waitFor();assert(!await statusField.isChecked());
      const draftWebsite=page.getByRole("switch",{name:"Website sichtbar",exact:true});
      const draftInfoboard=page.getByRole("switch",{name:"Infoboard freigeben",exact:true});
      for(const toggle of [draftWebsite,draftInfoboard]){
        assert(await toggle.isVisible());assert(await toggle.isDisabled());assert(!await toggle.isChecked());
      }
      await page.getByLabel("Teamname *",{exact:true}).fill("Synthetic Draft "+width);
      await page.getByLabel("Saison *",{exact:true}).selectOption(current);
      await shot(page,"team-create-unselected-"+width);
      const orgGroup=page.getByRole("region",{name:"Organisationszuordnung",exact:true});
      const unitSelect=orgGroup.getByLabel("Organisationseinheit hinzufügen",{exact:true});
      const primaryChoice=unitSelect.locator('option[value="'+unit+'"]');
      const secondaryChoice=unitSelect.locator('option[value="'+unit+'-second"]');
      assert.match(await primaryChoice.textContent()??"",/^Synthetic Changed Unit/);
      assert.match(await secondaryChoice.textContent()??"",/^Synthetic Second Unit/);
      assert.equal(await unitSelect.locator('option[value="'+foreign+'-unit"]').count(),0);
      assert.equal(await orgGroup.getByRole("listitem").count(),0);
      await unitSelect.selectOption(unit);
      assert.equal(await primaryChoice.count(),0);
      const selectedPrimary=orgGroup.getByRole("listitem").filter({hasText:"Synthetic Changed Unit"});
      assert.match(await selectedPrimary.innerText(),/Hauptorganisationseinheit/);
      await unitSelect.selectOption(unit+"-second");
      assert.equal(await secondaryChoice.count(),0);
      const selectedSecondary=orgGroup.getByRole("listitem").filter({hasText:"Synthetic Second Unit"});
      assert.match(await selectedSecondary.innerText(),/Sekundäre Organisationseinheit/);
      const promote=orgGroup.getByRole("button",{name:"Einheit 2 nach oben",exact:true});
      await promote.focus();await page.keyboard.press("Enter");
      assert.match(await selectedSecondary.innerText(),/Hauptorganisationseinheit/);
      assert.match(await selectedPrimary.innerText(),/Sekundäre Organisationseinheit/);
      assert.equal(await page.getByRole("checkbox").count(),0,"Team creation must never expose checkboxes");
      await statusField.click();
      const confirm=page.getByRole("switch",{name:"Vorschau bestätigen",exact:true});
      await confirm.waitFor();
      assert.equal(await page.getByRole("checkbox").count(),0,"Active team review must use toggles");
      assert(!await draftWebsite.isChecked());assert(!await draftInfoboard.isChecked());
      assert(await draftWebsite.isEnabled());assert(await draftInfoboard.isEnabled());
      assert(!await confirm.isChecked());await confirm.focus();await page.keyboard.press("Space");
      assert(await confirm.isChecked());
      await draftWebsite.click();assert(await draftWebsite.isChecked());
      assert(!await confirm.isChecked(),"Changing visibility must invalidate prior review");
      await page.getByRole("region",{name:"Vorschau",exact:true}).scrollIntoViewIfNeeded();
      await shot(page,"team-active-preview-"+width);
      await statusField.click();assert(await draftWebsite.isDisabled());assert(!await draftWebsite.isChecked());
      await statusField.click();assert(!await confirm.isChecked());
      await statusField.click();
      for(const size of (width===1440?[1440,3440]:[320,390])){
        await page.setViewportSize({width:size,height:900});
        assert(await orgGroup.evaluate(el=>{
          const bounds=el.getBoundingClientRect();
          return el.scrollWidth<=el.clientWidth+1 && [...el.querySelectorAll("button,label,select")].every(control=>{
            const box=control.getBoundingClientRect();
            return box.left>=bounds.left-1 && box.right<=bounds.right+1;
          });
        }),"Clipped organisation choice/primary action at "+size);
        const pubRegion=page.getByRole("region",{name:"Status und Veröffentlichung",exact:true});
        const previewRegion=page.getByRole("region",{name:"Vorschau",exact:true});
        const identityRegion=page.getByRole("region",{name:"Identität und Saison",exact:true});
        const [pubBounds,previewBounds,identityBounds]=await Promise.all([pubRegion.boundingBox(),previewRegion.boundingBox(),identityRegion.boundingBox()]);
        assert(pubBounds&&previewBounds&&identityBounds);
        assert(previewBounds.y>=pubBounds.y+pubBounds.height-1,"Preview must not overlap publication");
        if(size>=1440){assert(pubBounds.x>=identityBounds.x+identityBounds.width-1&&Math.abs(pubBounds.y-identityBounds.y)<=2,"Desktop publication belongs beside identity");}
        else {assert(pubBounds.y>=identityBounds.y+identityBounds.height-1,"Mobile publication follows main form");}
        await page.evaluate(()=>window.scrollTo(0,0));
        await shot(page,"team-create-"+size);
      }
      await page.setViewportSize({width,height:900});
      const draftResponse=page.waitForResponse(response=>response.url()===base+"/api/teams/register"&&response.request().method()==="POST");
      await page.getByRole("button",{name:"Entwurf speichern",exact:true}).click();
      const response=await draftResponse;
      assert.equal(response.status(),201,await response.text());
      assert.equal(response.request().headers()["x-sce-team-registration-context"],formScope);
      const created=await response.json();
      const saved=await db.teamSeason.findUniqueOrThrow({where:{id:created.teamSeasonId},include:{orgUnits:true,team:true}});
      assert.equal(saved.status,"INACTIVE");assert.equal(saved.websiteVisible,false);assert.equal(saved.infoboardVisible,false);
      assert.equal(saved.team.tenantId,tenantId);assert.equal(saved.team.websiteVisible,false);
      assert.equal(saved.orgUnits.find(x=>x.isPrimary)?.orgUnitId,unit+"-second");
      assert.equal(saved.orgUnits.length,2);
      assert.equal(await db.auditLog.count({where:{tenantId,actorUserId:userId,entityType:"Team",entityId:created.teamId,action:"CREATE"}}),1);
      const payload={seasonId:current,orgUnitIds:[unit],primaryOrgUnitId:unit,team:{name:"Synthetic Unsafe "+width},
        participationType:"TRAINING",draft:true,websiteVisible:true,infoboardVisible:false};
      const staleName="Synthetic Stale Context "+width;
      const stale=await page.request.post(base+"/api/teams/register",{headers:{"x-sce-team-registration-context":wrongScope},data:{...payload,team:{name:staleName},websiteVisible:false}});
      assert.equal(stale.status(),409);assert.equal((await stale.json()).code,"REGISTRATION_CONTEXT_CHANGED");
      assert.equal(await db.team.count({where:{tenantId,name:staleName}}),0);
      assert.equal((await page.request.post(base+"/api/teams/register",{data:payload})).status(),400);
      assert.equal((await page.request.post(base+"/api/teams/register",{data:{...payload,websiteVisible:false,orgUnitIds:[foreign+"-unit"],primaryOrgUnitId:foreign+"-unit"}})).status(),403);
      await page.close();
    }
    const restricted=await browser.newPage();await login(restricted,readOnlyEmail);
    assert.equal((await restricted.request.get(rollover)).status(),403);
    assert.equal((await restricted.request.get(base+"/api/teams/register-eligible-data")).status(),403);
    assert.equal((await restricted.request.post(base+"/api/teams/register",{data:{}})).status(),403);
    assert.equal((await restricted.request.patch(publication(),{data:{websiteVisible:true}})).status(),403);
    await restricted.goto(base+planning);assert.equal(await restricted.getByRole("button",{name:"Kader übernehmen"}).count(),0);
    await restricted.goto(base+"/dashboard/teams/"+team+"/programm");
    await restricted.getByTestId("team-programme-capabilities").waitFor();
    assert.equal(await restricted.getByRole("link",{name:"Sportangebot verwalten"}).count(),0);
    await restricted.goto(base+"/dashboard/teams/"+foreign+"/programm");
    assert.equal(await restricted.getByTestId("team-programme-workspace").count(),0);

    const anon=await browser.newPage();
    assert.equal((await anon.request.get(rollover)).status(),401);
    assert.equal((await anon.request.patch(publication(),{data:{websiteVisible:true}})).status(),401);
    writeFileSync(out+"/timings.json",JSON.stringify(timings,null,2));
    console.log("Signed-in Teams, cockpit, reviewed rollover, roster publish and isolation passed.");
  }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{await db.$disconnect();await pool.end();});
