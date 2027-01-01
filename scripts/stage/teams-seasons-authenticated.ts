// Exact signed-in release verification. All mutations target the guarded
// disposable verification database. No external requests or hosted writes.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { chromium, type Page } from "playwright";
import { emitSyntheticVisualEvidence } from "./emit-synthetic-visual-evidence";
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
const staffEndpoint=(id=team,season=currentTeam)=>base+"/api/teams/"+id+"/team-seasons/"+season+"/staff";
const staffId="team-qa-staff-assignment";
async function login(page:Page,loginEmail=email){
  const csrf=await page.request.get(base+"/api/auth/csrf");assert(csrf.ok());
  assert((await page.request.post(base+"/api/auth/callback/credentials",{form:{csrfToken:(await csrf.json()).csrfToken,email:loginEmail,password:password!,json:"true"}})).ok());
  assert.equal((await(await page.request.get(base+"/api/auth/session")).json()).user.email,loginEmail);
}
async function shot(page:Page,name:string){
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Overflow "+name);
  await page.screenshot({path:out+"/"+name+".png",fullPage:true});
}
async function verifyMobileRosterNav(page:Page,returnWidth:number){
  const nav=page.getByRole("navigation",{name:"Kader & Staff",exact:true});
  await nav.waitFor();
  for(const width of [320,390,430]){
    await page.setViewportSize({width,height:900});
    const geometry=()=>nav.evaluate(el=>{
      const bounds=el.getBoundingClientRect();
      const links=[];
      for(const a of el.querySelectorAll("a")){
        const b=a.getBoundingClientRect();links.push({x:b.x-bounds.x,y:b.y-bounds.y,w:b.width,h:b.height});
      }
      return {height:bounds.height,links,overflow:document.documentElement.scrollWidth>innerWidth+1};
    });
    const actual=await geometry();
    assert(!actual.overflow&&actual.links.length>=2);
    assert(Math.abs(actual.links[0].y-actual.links[1].y)<=1&&actual.links[0].h>=44&&actual.links[1].h>=44);
    if(actual.links.length===3)assert(actual.links[2].y>actual.links[0].y&&actual.links[2].h>=44);
    const original=await nav.evaluate(el=>{const previous=el.style.fontFamily;el.style.fontFamily="Arial, sans-serif";return previous;});
    try{
      const fallback=await geometry();
      assert.equal(fallback.height,actual.height,"Mobile subnavigation cannot change rows when font metrics change");
      assert.deepEqual(fallback.links,actual.links);
    }finally{await nav.evaluate((el,value)=>{el.style.fontFamily=value;},original);}
  }
  await page.setViewportSize({width:returnWidth,height:900});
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
  await db.person.create({data:{id:"team-qa-staff-person",tenantId,userId:readOnly,firstName:"Synthetic",lastName:"Staff",isActive:true}});
  await db.teamStaffAssignment.create({data:{id:staffId,teamSeasonId:currentTeam,personId:"team-qa-staff-person",role:"CARE",updatedBy:userId}});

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
      assert.equal(await header.getByRole("switch",{name:"Website",includeHidden:true}).count(),0,"Closed header does not mount visibility controls");
      await summary.click();
      const website=header.getByRole("switch",{name:"Website"});
      await website.waitFor({state:"visible"});
      assert.equal(await website.getAttribute("data-sce-switch-control"),"true");
      const websiteBox=await website.boundingBox();
      assert(websiteBox&&websiteBox.width>=44&&websiteBox.height>=44,"Canonical visibility switch touch target");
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
      // CR017: switch-only staff rights on the real authenticated route. Draft
      // changes do not affect the database, and only an explicit Save persists.
      await page.goto(base+"/dashboard/teams/"+team+"/trainerteam");
      await verifyMobileRosterNav(page,width);
      const staffPanel=page.getByRole("region",{name:"Staff-Rollen"});
      await staffPanel.getByRole("button",{name:"Synthetic Staff · Betreuung bearbeiten",exact:true}).click();
      const documents=staffPanel.getByRole("switch",{name:"Teamdokumente lesen",exact:true});
      const attendance=staffPanel.getByRole("switch",{name:"Anwesenheit erfassen",exact:true});
      const savedStaff=await db.teamStaffAssignment.findUniqueOrThrow({where:{id:staffId}});
      assert.equal(await documents.getAttribute("aria-checked"),String(savedStaff.readDocuments));
      assert.equal(await attendance.getAttribute("aria-checked"),String(savedStaff.recordAttendance));
      assert.equal(await staffPanel.getByRole("checkbox").count(),0);
      for(const size of [1440,390,320]) {
        await page.setViewportSize({width:size,height:900});
        for(const control of [documents,attendance]) {
          const box=await control.boundingBox();
          assert(box&&box.width>=44&&box.height>=44,JSON.stringify({scope:"staff rights",size,box}));
        }
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Staff rights fit the viewport");
      }
      await page.setViewportSize({width,height:900});
      await documents.focus();await page.keyboard.press("Space");
      assert.equal(await documents.getAttribute("aria-checked"),String(!savedStaff.readDocuments));
      await attendance.focus();await page.keyboard.press("Enter");
      assert.equal(await attendance.getAttribute("aria-checked"),String(!savedStaff.recordAttendance));
      assert.equal((await db.teamStaffAssignment.findUniqueOrThrow({where:{id:staffId}})).revision,savedStaff.revision);
      await shot(page,"staff-rights-switches-"+width);
      await emitSyntheticVisualEvidence(page,"staff-"+width,"/dashboard/teams/"+team+"/trainerteam");
      await staffPanel.getByRole("button",{name:"Speichern",exact:true}).click();
      await staffPanel.getByText("Rolle gespeichert.",{exact:true}).waitFor();
      const savedNext=await db.teamStaffAssignment.findUniqueOrThrow({where:{id:staffId}});
      assert.equal(savedNext.revision,savedStaff.revision+1);
      assert.equal(savedNext.readDocuments,!savedStaff.readDocuments);
      assert.equal(savedNext.recordAttendance,!savedStaff.recordAttendance);
      assert.equal(await db.auditLog.count({where:{tenantId,actorUserId:userId,entityType:"TeamStaffAssignment",entityId:staffId}}),width===1440?1:2);
      const foreignStaff=await page.request.post(staffEndpoint(foreign,foreign+"-current"),{data:{action:"update",id:staffId,revision:savedNext.revision,role:"CARE",readDocuments:true,recordAttendance:true}});
      assert.equal(foreignStaff.status(),404);

      // The real roster editor uses review switches without submitting a
      // transfer during this unrelated roster-planning fixture.
      const rosterId="team-qa-player-"+width+"-primary";
      await page.goto(base+"/dashboard/teams/"+team+"/kader");
      await verifyMobileRosterNav(page,width);
      const historySummary=page.getByText(/^Weitere Saisons \(/,{exact:false});
      await historySummary.waitFor({state:"visible"});
      const history=historySummary.locator("xpath=..");
      assert.equal(await history.getByText("Synthetic Future Season",{exact:true}).count(),0,"Closed archive does not mount a roster");
      await historySummary.click();
      await history.getByText("Synthetic Future Season",{exact:true}).first().waitFor({state:"visible"});
      await historySummary.click();
      await page.getByRole("button",{name:"Synthetic Roster"+width+" bearbeiten",exact:true}).click();
      const rosterSheet=page.getByRole("dialog",{name:"Spielerprofil"});
      await rosterSheet.waitFor({state:"visible"});
      await rosterSheet.getByRole("combobox",{name:"Aktion",exact:true}).selectOption("transfer");
      await rosterSheet.getByRole("combobox",{name:"Zielkader",exact:true}).selectOption(secondary+"-current");
      const confirmation=rosterSheet.getByRole("switch",{name:/Teamwechsel bestätigen · /});
      assert.equal(await confirmation.getAttribute("aria-checked"),"false");
      assert(await rosterSheet.getByRole("button",{name:"Wechseln",exact:true}).isDisabled());
      await confirmation.focus();await page.keyboard.press("Space");
      assert.equal(await confirmation.getAttribute("aria-checked"),"true");
      await rosterSheet.getByLabel("Rückennummer (optional)",{exact:true}).fill("19");
      assert.equal(await confirmation.getAttribute("aria-checked"),"false");
      await rosterSheet.getByLabel("Bemerkung für das neue Team (optional)",{exact:true}).fill("Synthetic review note");
      const noteShare=rosterSheet.getByRole("switch",{name:"Im Spielaufgebot für Teamverwaltung und Trainer dieses Teams anzeigen",exact:true});
      assert.equal(await noteShare.getAttribute("aria-checked"),"false");
      await confirmation.click();await noteShare.focus();await page.keyboard.press("Enter");
      assert.equal(await noteShare.getAttribute("aria-checked"),"true");
      assert.equal(await confirmation.getAttribute("aria-checked"),"false");
      assert(await rosterSheet.getByRole("button",{name:"Wechseln",exact:true}).isDisabled());
      assert.equal(await rosterSheet.getByRole("checkbox").count(),0);
      for(const size of [1440,390,320]) {
        await page.setViewportSize({width:size,height:900});
        for(const control of [confirmation,noteShare]) {
          const box=await control.boundingBox();
          assert(box&&box.width>=44&&box.height>=44,JSON.stringify({scope:"roster review",size,box}));
        }
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Roster review fits the viewport");
      }
      await page.setViewportSize({width,height:900});
      await shot(page,"roster-transfer-switches-"+width);
      await emitSyntheticVisualEvidence(page,"roster-"+width,"/dashboard/teams/"+team+"/kader");
      await rosterSheet.getByRole("button",{name:"Abbrechen",exact:true}).click();
      await rosterSheet.waitFor({state:"hidden"});
      assert.equal((await db.playerSquadMember.findUniqueOrThrow({where:{id:rosterId}})).teamSeasonId,currentTeam);
      assert.equal((await db.playerSquadMember.findUniqueOrThrow({where:{id:rosterId}})).shirtNumber,null);

      // The exact review revision rejects a changed source without registering it.
      if(width===1440){
        await page.goto(base+"/dashboard/seasons");
        await page.getByRole("searchbox",{name:"Saison suchen",exact:true}).fill("Synthetic Future Season");
        await page.getByRole("button",{name:"Teams übernehmen",exact:true}).click();
        await page.getByText("Synthetic Sporting Unit · Hauptzuordnung").waitFor();
        const selectedTeam=page.getByRole("switch",{name:/Synthetic Secondary/});
        assert.equal(await page.getByRole("switch",{name:/Synthetic Inactive/}).getAttribute("aria-checked"),"false");
        assert.equal(await page.getByRole("switch",{name:/Synthetic Unassigned/}).getAttribute("aria-checked"),"false");
        assert.equal(await selectedTeam.getAttribute("aria-checked"),"true");
        await selectedTeam.focus();await page.keyboard.press("Space");
        assert.equal(await selectedTeam.getAttribute("aria-checked"),"false");
        await page.keyboard.press("Enter");
        assert.equal(await selectedTeam.getAttribute("aria-checked"),"true");
        const rolloverList=page.getByRole("list",{name:"Teams für die Übernahme"});
        assert.equal(await rolloverList.getByRole("checkbox").count(),0);
        await shot(page,"rollover-review");
        await emitSyntheticVisualEvidence(page,"rollover-1440","/dashboard/seasons");
        await page.setViewportSize({width:390,height:900});
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
        await selectedTeam.scrollIntoViewIfNeeded();
        assert(await selectedTeam.isVisible());
        await shot(page,"rollover-review-mobile");
        await emitSyntheticVisualEvidence(page,"rollover-390","/dashboard/seasons");
        await page.setViewportSize({width:1440,height:900});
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
      await page.close();
    }
    const restricted=await browser.newPage();await login(restricted,readOnlyEmail);
    assert.equal((await restricted.request.get(rollover)).status(),403);
    assert.equal((await restricted.request.patch(publication(),{data:{websiteVisible:true}})).status(),403);
    const staffAfterBoth=await db.teamStaffAssignment.findUniqueOrThrow({where:{id:staffId}});
    assert.equal(staffAfterBoth.revision,3);
    assert.equal(staffAfterBoth.readDocuments,false);assert.equal(staffAfterBoth.recordAttendance,false);
    assert.equal((await restricted.request.post(staffEndpoint(),{data:{action:"update",id:staffId,revision:staffAfterBoth.revision,role:"CARE",readDocuments:true,recordAttendance:true}})).status(),403);
    await restricted.goto(base+"/dashboard/teams/"+team+"/trainerteam");
    const restrictedStaff=restricted.getByRole("region",{name:"Staff-Rollen"});
    await restrictedStaff.waitFor();
    assert.equal(await restrictedStaff.getByRole("switch").count(),0);
    assert.equal(await restrictedStaff.getByRole("button",{name:/bearbeiten|Rolle zuweisen/}).count(),0);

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
