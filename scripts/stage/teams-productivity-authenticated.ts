// Exact-candidate, signed-in browser verification. No operational DB or credentials.
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { chromium, type Page } from "playwright";
import { assertSafeVerificationDatabase, assertVerificationMutationAuthorized } from "@/lib/test/safe-verification-database";
import { hashPassword } from "@/lib/auth/password";
import {
  SCE_DS2_07G_VERIFICATION_TENANT_ID as tenantId,
  SCE_DS2_07G_VERIFICATION_USER_ID as userId,
  SCE_DS2_07G_VERIFICATION_PERSONA_EMAIL as email,
  SCE_DS2_07G_VERIFICATION_FIXTURE_IDS as ids,
} from "@/lib/design-system/sce-ds2-07g-verification-fixture-constants";

import { PERMISSIONS } from "@/lib/permissions/permissions";
import { workflowRolePrerequisites } from "@/lib/permissions/workflow-role-prerequisites";
import { resolveLiveTaskDeadlineWindow } from "@/lib/tasks/live-task-deadline-window";
import { PERSONAL_TASK_CHANGE_CHANNEL } from "@/lib/tasks/notify-personal-task-change";

const base="http://127.0.0.1:3000";
const password=process.env.SCE_DS2_07G_VERIFICATION_PERSONA_PASSWORD;
assert(password && process.env.APP_ENV==="local" && process.env.CI==="true");
assertVerificationMutationAuthorized();
const dbUrl=assertSafeVerificationDatabase();
assert.equal(process.env.DATABASE_URL,dbUrl);
assert.equal(process.env.DIRECT_URL,dbUrl);
const pool=new Pool({connectionString:dbUrl});
const db=new PrismaClient({adapter:new PrismaPg(pool)});
const restricted="productivity-restricted@example.test";
const season="productivity-season";
const season2="productivity-season-previous";
const alpha="productivity-team-alpha";
const beta="productivity-team-beta";
const archived="productivity-team-archived";
const org="productivity-org";
const taskIds=["productivity-task-1","productivity-task-2","productivity-task-3"];
async function login(page:Page, account:string){
  const csrf=await page.request.get(base+"/api/auth/csrf");
  assert(csrf.ok());
  const response=await page.request.post(base+"/api/auth/callback/credentials",{form:{csrfToken:(await csrf.json()).csrfToken,email:account,password:password!,json:"true"}});
  assert(response.ok());
  const body=await (await page.request.get(base+"/api/auth/session")).json();
  assert.equal(body?.user?.email,account,"Expected real signed-in fixture account");
}
async function fit(page:Page,width:number){
  await page.setViewportSize({width,height:900});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),"Horizontal overflow at "+width);
}
async function main(){
  const permissions=[...workflowRolePrerequisites.rosterRead.keys,PERMISSIONS.PEOPLE_VIEW,PERMISSIONS.TASKS_VIEW,PERMISSIONS.FINANCE_VIEW,PERMISSIONS.FINANCE_ADMIN];
  for(const key of permissions){
    const p=await db.permission.findUniqueOrThrow({where:{key}});
    await db.rolePermission.createMany({data:[{roleId:ids.clubAdminRoleId,permissionId:p.id}],skipDuplicates:true});
  }
  await db.user.create({data:{id:"productivity-restricted",email:restricted,firstName:"Synthetic",lastName:"Restricted",passwordHash:await hashPassword(password!),tenantId}});
  await db.tenantMembership.create({data:{tenantId,userId:"productivity-restricted",isActive:true}});
  const role=await db.role.create({data:{key:"productivity-fixture-team-reader",name:"Synthetic team-only reader",scope:"TENANT",tenantId}});
  const teamsView=await db.permission.findUniqueOrThrow({where:{key:PERMISSIONS.TEAMS_VIEW}});
  await db.rolePermission.create({data:{roleId:role.id,permissionId:teamsView.id}});
  await db.userRole.create({data:{tenantId,userId:"productivity-restricted",roleId:role.id}});
  await db.season.createMany({data:[
    {id:season,key:season,name:"Synthetic current season",startDate:new Date("2026-07-01"),endDate:new Date("2027-06-30")},
    {id:season2,key:season2,name:"Synthetic previous season",startDate:new Date("2025-07-01"),endDate:new Date("2026-06-30")},
  ]});
  await db.orgUnit.create({data:{id:org,tenantId,key:org,name:"Synthetic Juniors"}});
  await db.team.createMany({data:[
    {id:alpha,tenantId,slug:alpha,name:"Synthetic Alpha",category:"JUNIOREN",websiteVisible:true,infoboardVisible:true},
    {id:beta,tenantId,slug:beta,name:"Synthetic Beta",category:"JUNIOREN",websiteVisible:true,infoboardVisible:true},
    {id:archived,tenantId,slug:archived,name:"Synthetic Archived",category:"JUNIOREN",isActive:false,websiteVisible:true,infoboardVisible:true},
  ]});
  await db.teamSeason.createMany({data:[
    {id:alpha+"-s",teamId:alpha,seasonId:season,displayName:"Synthetic Alpha",websiteVisible:true,infoboardVisible:true},
    {id:beta+"-s",teamId:beta,seasonId:season,displayName:"Synthetic Beta",websiteVisible:false,infoboardVisible:true},
    {id:archived+"-s",teamId:archived,seasonId:season,displayName:"Synthetic Archived",websiteVisible:true,infoboardVisible:true},
    {id:beta+"-old",teamId:beta,seasonId:season2,displayName:"Synthetic Beta historical",websiteVisible:true,infoboardVisible:true},
  ]});
  await db.teamSeasonOrgUnit.create({data:{tenantId,teamSeasonId:alpha+"-s",orgUnitId:org,isPrimary:true}});
  await db.playerSquadMember.create({data:{teamSeasonId:alpha+"-s",personId:ids.personId,status:"ACTIVE"}});
  await db.task.createMany({data:taskIds.map((id,i)=>({id,tenantId,title:"Synthetic assigned task "+(i+1)}))});
  await db.taskAssignee.create({data:{tenantId,userId,taskId:taskIds[0]}});
  await db.task.create({data:{id:"productivity-other-account-task",tenantId,title:"Synthetic other account private priority",priority:"URGENT",visibilityScope:"ASSIGNEES_ONLY"}});
  await db.taskAssignee.create({data:{tenantId,userId:"productivity-restricted",taskId:"productivity-other-account-task"}});
  mkdirSync(".tmp/teams-productivity-auth",{recursive:true});
  const browser=await chromium.launch({headless:true});
  try{
    const context=await browser.newContext({viewport:{width:1440,height:900},locale:"de-CH"});
    await context.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    const page=await context.newPage();page.setDefaultTimeout(30000);
    await login(page,email);
    await page.goto(base+"/dashboard/teams?season="+season);
    const analytics=page.getByRole("complementary",{name:"Saisonanalyse",exact:true});
    await analytics.waitFor();
    const summary=page.locator('dl[aria-label="Saisonkennzahlen"]');
    assert.match(await summary.innerText(),/Aktive Teams\s+2/);
    assert.match(await summary.innerText(),/Kaderplätze\s+1/);
    await analytics.getByRole("button",{name:/Synthetic Juniors/}).click();
    await page.getByTestId("team-directory-row-"+alpha).waitFor();
    assert.equal(await page.getByTestId("team-directory-row-"+beta).count(),0);
    await analytics.getByRole("button",{name:"Alle",exact:true}).click();
    await analytics.getByRole("button",{name:/Website sichtbar/}).click();
    await page.getByTestId("team-directory-row-"+alpha).waitFor();
    assert.equal(await page.getByTestId("team-directory-row-"+beta).count(),0);
    assert.equal(await page.getByTestId("team-directory-row-"+archived).count(),0);
    await analytics.getByRole("button",{name:/Website sichtbar/}).click();
    for(const width of [1440,390]){
      await fit(page,width);await page.evaluate(()=>window.scrollTo(0,0));
      if(width===390){const toggle=analytics.getByRole("button",{name:"Saisonanalyse",exact:true});await toggle.waitFor();assert.equal(await toggle.getAttribute("aria-expanded"),"false");await page.screenshot({path:".tmp/teams-productivity-auth/teams-390-compact.png",fullPage:true});await toggle.click();}
      await page.screenshot({path:".tmp/teams-productivity-auth/teams-"+width+".png",fullPage:true});
    }
    await page.getByLabel("Saison",{exact:true}).selectOption(season2);
    await page.waitForURL(url=>url.searchParams.get("season")===season2);
    await page.getByRole("complementary",{name:"Saisonanalyse",exact:true}).waitFor();
    await page.waitForFunction(()=>/Aktive Teams\s*1/.test(document.querySelector('dl[aria-label="Saisonkennzahlen"]')?.textContent??""));
    assert.match(await summary.innerText(),/Aktive Teams\s+1/);
    const deniedContext=await browser.newContext({viewport:{width:390,height:900},locale:"de-CH"});
    await deniedContext.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    const denied=await deniedContext.newPage();denied.setDefaultTimeout(30000);
    await login(denied,restricted);await denied.goto(base+"/dashboard/teams?season="+season);
    await denied.getByTestId("team-directory-row-"+alpha).waitFor();
    assert.equal(await denied.getByRole("complementary",{name:"Saisonanalyse",exact:true}).count(),0);
    await denied.goto(base+"/dashboard");
    assert.equal(await denied.getByText("Synthetic other account private priority",{exact:true}).count(),0);
    assert.equal(await denied.getByText("Synthetic assigned task 1",{exact:true}).count(),0);
    await db.clubFinanceParty.createMany({data:Array.from({length:36},(_,i)=>{
      const id="register-check-"+String(i).padStart(2,"0");
      return {tenantId,id,identity:id,name:"Isolated supplier "+id,email:"",address:{},
        supplier:true,customer:false,updatedBy:userId};
    })});
    const registerUrl=base+"/dashboard/finance/invoices?register=suppliers";
    await denied.goto(registerUrl);
    await denied.waitForURL(url=>url.pathname==="/dashboard");
    assert.equal(await denied.getByRole("searchbox",{name:"Kontakte und Rechnungen suchen"}).count(),0);
    await deniedContext.close();
    await page.goto(base+"/dashboard");
    const tasks=page.getByTestId("personal-dashboard-tasks-section");
    await tasks.getByText("Synthetic assigned task 1",{exact:true}).waitFor();
    assert.equal(await tasks.getByText("Synthetic other account private priority",{exact:true}).count(),0);
    const baselineCount=await db.task.count({where:{tenantId,status:{in:["OPEN","IN_PROGRESS"]},assignees:{some:{tenantId,userId}}}});
    assert.match(await tasks.innerText(),new RegExp("\\b"+baselineCount+" offen\\b"));
    assert.equal(await tasks.getByText("Synthetic assigned task 2",{exact:true}).count(),0);
    assert.equal(await tasks.getByText("Synthetic assigned task 3",{exact:true}).count(),0);
    // Mutate only the disposable DB, then exercise the browser invalidation
    // transport. This is not evidence of remote-device push or mutation UI.
    const sender=await context.newPage();await sender.goto(base+"/dashboard/teams?season="+season);
    await page.bringToFront();
    await db.taskAssignee.createMany({data:taskIds.slice(1).map(taskId=>({tenantId,userId,taskId}))});
    await sender.evaluate(channel=>{const bc=new BroadcastChannel(channel);bc.postMessage("changed");bc.close();},PERSONAL_TASK_CHANGE_CHANNEL);
    await tasks.getByText("Synthetic assigned task 2",{exact:true}).waitFor({timeout:5000});
    await tasks.getByText("Synthetic assigned task 3",{exact:true}).waitFor({timeout:5000});
    assert.match(await tasks.innerText(),new RegExp("\\b"+(baselineCount+2)+" offen\\b"));
    await sender.close();
    for(const width of [1440,390]){
      await fit(page,width);
      assert.equal(await tasks.getByTestId("task-ring").count(),await tasks.getByRole("listitem").count());
      const visual=await tasks.screenshot({type:"jpeg",quality:82});
      const parts=visual.toString("base64").match(/.{1,10000}/g)??[];
      parts.forEach((part,i)=>console.log("CR083_RENDER "+width+" "+i+" "+part));
      await tasks.screenshot({path:".tmp/teams-productivity-auth/tasks-"+width+".png"});
    }
    // A separate Chromium context cannot receive the first context's
    // BroadcastChannel message. No focus or navigation after the commit.
    const remoteContext=await browser.newContext({viewport:{width:390,height:900},locale:"de-CH"});
    await remoteContext.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    const remote=await remoteContext.newPage();remote.setDefaultTimeout(30000);
    await login(remote,email);await remote.goto(base+"/dashboard");
    const remoteTasks=remote.getByTestId("personal-dashboard-tasks-section");
    await remoteTasks.getByText("Synthetic assigned task 3",{exact:true}).waitFor();
    assert.equal(await remoteTasks.getByText("Synthetic other account private priority",{exact:true}).count(),0);
    await db.task.create({data:{id:"productivity-cross-device-task",tenantId,title:"Synthetic remote assignment"}});
    await db.taskAssignee.create({data:{tenantId,userId,taskId:"productivity-cross-device-task"}});
    const committed=performance.now();
    await remoteTasks.getByText("Synthetic remote assignment",{exact:true}).waitFor({timeout:6500});
    const elapsed=performance.now()-committed;
    console.log("Cross-device task commit-to-render ms: "+Math.round(elapsed));
    assert(elapsed<=5000,"Cross-device commit-to-render exceeds 5 seconds");
    assert.match(await remoteTasks.innerText(),new RegExp("\\b"+(baselineCount+3)+" offen\\b"));
    const tenant=await db.tenant.findUniqueOrThrow({where:{id:tenantId},select:{timezone:true}});
    const deadlineWindow=resolveLiveTaskDeadlineWindow(new Date(),tenant.timezone??"Europe/Zurich");
    const assignedToday=await db.taskAssignee.count({where:{tenantId,userId,assignedAt:{gte:deadlineWindow.todayStart,lt:deadlineWindow.tomorrowStart},task:{tenantId,status:{in:["OPEN","IN_PROGRESS"]}}}});
    assert(assignedToday>0);
    await remoteTasks.getByTestId("personal-task-urgency").getByText(new RegExp("^"+assignedToday+" heute zugewiesen$")).waitFor();
    const row=remoteTasks.getByRole("link",{name:/Synthetic remote assignment/});
    assert.equal(await row.getByTestId("personal-task-priority").count(),0);
    await db.task.update({where:{id:"productivity-cross-device-task"},data:{priority:"URGENT"}});
    const priorityCommitted=performance.now();
    await row.getByTestId("personal-task-priority").filter({hasText:"Dringend"}).waitFor({timeout:6500});
    const priorityElapsed=performance.now()-priorityCommitted;
    console.log("Cross-device priority-only change commit-to-render ms: "+Math.round(priorityElapsed));
    assert(priorityElapsed<=5000,"Cross-device priority-only commit-to-render exceeds 5 seconds");
    assert.match(await remoteTasks.innerText(),new RegExp("\\b"+(baselineCount+3)+" offen\\b"));
    await remoteTasks.screenshot({path:".tmp/teams-productivity-auth/tasks-cross-device-390.png"});
    await remoteContext.close();
    const bulk=Array.from({length:56},(_,i)=>({id:"overlap-"+i,tenantId,title:"Overlap sample "+i,dueAt:new Date("2020-01-01")}));
    await db.task.createMany({data:bulk});
    await db.taskAssignee.createMany({data:bulk.map(t=>({tenantId,userId,taskId:t.id}))});
    for(const width of [1440,390]){
      await page.setViewportSize({width,height:900});
      await page.goto(base+"/dashboard/aufgaben?bereich=meine&filter=tasks");
      const inbox=page.getByTestId("personal-actions-inbox");
      await inbox.getByText("Overlap sample 0",{exact:true}).first().waitFor();
      const total = baselineCount + 3 + bulk.length;
      const range = inbox.getByTestId("personal-inbox-range-summary");
      assert.equal(await range.innerText(), "1–50 von " + total);
      const first=await inbox.locator("li").allTextContents();
      await inbox.getByRole("link",{name:/Weiter/}).last().click();
      await inbox.getByText("Synthetic assigned task 1",{exact:true}).first().waitFor();
      const second=await inbox.locator("li").allTextContents();
      assert.equal(await range.innerText(), "51–" + total + " von " + total);
      const taskLink = await inbox.locator('a[href*="productivity-task-1"]').first().getAttribute("href");
      assert(taskLink);
      const returnTo = new URL(taskLink,base).searchParams.get("returnTo");
      assert.equal(returnTo,"/dashboard/aufgaben?bereich=meine&filter=tasks&page=2");
      await inbox.getByRole("link",{name:/Zurück/}).last().click();
      await inbox.getByText("Overlap sample 0",{exact:true}).first().waitFor();
      assert.equal(await range.innerText(), "1–50 von " + total);
      const labels=[...first,...second].flatMap(t=>t.match(/Overlap sample [0-9]+/g)??[]);
      assert.equal(new Set(labels).size,56);
      assert.equal(labels.length,56);
      await fit(page,width);
      await page.goto(base+"/dashboard/trainers");
      await page.waitForURL(url=>url.pathname==="/dashboard/persons" && url.searchParams.get("role")==="trainer_staff");
      // The same isolated account owns the 56 dated tasks. Exercise both source selections.
      const calendarStart=performance.now();
      await page.goto(base+"/dashboard/kalender?monat=2020-01");
      const grid=page.getByTestId("personal-kalender-month-workspace");
      await grid.waitFor();
      const taskFilter=page.getByTestId("personal-kalender-filter-aufgaben");
      await taskFilter.waitFor();
      const initialMs=performance.now()-calendarStart;
      assert.equal(await page.getByTestId("personal-calendar-source-warning").count(),0);
      const filterStart=performance.now();
      await taskFilter.click();
      await page.waitForURL(url=>url.searchParams.get("quelle")==="aufgaben"&&url.searchParams.get("monat")==="2020-01");
      await page.locator('[data-testid="personal-kalender-filter-aufgaben"][aria-current="true"]').waitFor();
      const filterMs=performance.now()-filterStart;
      await grid.waitFor();
      assert.equal(await page.getByTestId("personal-calendar-source-warning").count(),0);
      await fit(page,width);
      await grid.screenshot({path:".tmp/teams-productivity-auth/calendar-"+width+".png"});
      // The full-page element image may contain fixed chrome at the captured
      // scroll offset. Independently verify the real viewport and the 56-row day.
      if(width===1440){
        const overflow=grid.getByTestId("programme-calendar-overflow-2020-01-01");
        await overflow.focus();
        await page.keyboard.press("Enter");
        const agenda=page.locator("dialog[open]");
        await agenda.waitFor({state:"visible"});
        assert.equal(await agenda.getByText(/^Overlap sample [0-9]+$/).count(),56);
        await agenda.getByText("Overlap sample 55",{exact:true}).scrollIntoViewIfNeeded();
        await page.screenshot({path:".tmp/teams-productivity-auth/calendar-agenda-"+width+".png"});
        await page.keyboard.press("Escape");
        await agenda.waitFor({state:"hidden"});
      }else{
        const agenda=grid.getByTestId("personal-kalender-mobile-day-agenda");
        await agenda.waitFor();
        assert.equal(await agenda.locator("li").count(),56);
        const last=agenda.getByRole("link").last();
        await last.evaluate(el=>{
          (el as HTMLElement).focus({preventScroll:true});
          el.scrollIntoView({block:"center",inline:"nearest"});
        });
        await last.evaluate(async el=>{
          for(let frame=0;frame<=100;frame++){
            const rect=el.getBoundingClientRect();
            const hit=document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2);
            if(document.activeElement===el&&hit&&el.contains(hit))return;
            if(frame<100)await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
          }
          throw new Error("Last mobile calendar entry obscured or unfocused");
        });
        await page.screenshot({path:".tmp/teams-productivity-auth/calendar-agenda-"+width+".png"});
      }
      console.log("SCE_CALENDAR_SMOKE",JSON.stringify({width,initialMs,filterMs}));
      await page.goto(registerUrl);
      const searchBox=page.getByRole("searchbox",{name:"Kontakte und Rechnungen suchen"});
      await searchBox.fill("register-check-");
      await page.getByText("1–30 von 36 · Fälligkeit zuerst",{exact:true}).waitFor();
      const pager=page.getByRole("navigation",{name:"Registerseiten"});
      const forward=pager.getByRole("button",{name:"Weiter"});
      if(width===1440){
        await forward.focus();
        await page.keyboard.press("Enter");
      }else await forward.click();
      const pageTwo=page.getByText("31–36 von 36 · Fälligkeit zuerst",{exact:true});
      await pageTwo.waitFor();
      await pageTwo.evaluate(async el=>{
        // No nested named helper: tsx preserves names via an outer __name
        // function which is not available inside Playwright's browser realm.
        for(let frame=0;frame<=100;frame++){
          const rect=el.getBoundingClientRect();
          const hit=document.elementFromPoint(rect.left+8,rect.top+rect.height/2);
          if(document.activeElement===el&&hit===el)return;
          if(frame<100)await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
        }
        throw new Error("Register range obscured or unfocused");
      });
      const brand=page.getByTestId("finance-workspace-tabs").getByRole("link",{name:/SportClubEvo/});
      assert(await brand.evaluate(el=>{
        const node=Array.from(el.childNodes).find(n=>n.nodeType===Node.TEXT_NODE&&n.textContent?.includes("SportClubEvo"));
        if(!node)return false;
        const range=document.createRange();
        const start=node.textContent!.indexOf("SportClubEvo");
        range.setStart(node,start);range.setEnd(node,start+"SportClubEvo".length);
        return range.getClientRects().length===1;
      }),"Finance wordmark wraps within a word");
      await fit(page,width);
      await page.screenshot({path:".tmp/teams-productivity-auth/register-"+width+".png"});
      await searchBox.fill("register-check-35");
      await page.getByText("1–1 von 1 · Fälligkeit zuerst",{exact:true}).waitFor();
      assert(await searchBox.evaluate(el=>document.activeElement===el),"Search lost focus as results arrived");
      await page.getByRole("button",{name:/Isolated supplier register-check-35/}).click();
      await page.getByRole("button",{name:"Bearbeiten",exact:true}).click();
      const customer=page.getByRole("switch",{name:"Debitor",exact:true});
      const supplier=page.getByRole("switch",{name:"Kreditor",exact:true});
      await customer.waitFor();
      assert.equal(await customer.isChecked(),false);
      assert.equal(await supplier.isChecked(),true);
      await customer.focus();
      await page.keyboard.press("Space");
      assert.equal(await customer.isChecked(),true);
      await customer.click();
      assert.equal(await customer.isChecked(),false);
      await fit(page,width);
      await page.getByRole("button",{name:"Abbrechen",exact:true}).click();
      assert.equal((await db.clubFinanceParty.findUniqueOrThrow({
        where:{tenantId_id:{tenantId,id:"register-check-35"}},
      })).version,1);
      console.log("SCE_REGISTER_SMOKE",width,"page 2, filtered reset, isolated detail, switch, cancel");
      console.log("Overlap verified",width);
    }
    // OA11: actual signed-in People reader vs independently granted contact
    // reader. Seed only this disposable local tenant and a distinct tenant.
    const peopleReader="overlap-directory-reader@example.test";
    const readerId="overlap-directory-reader";
    const guardianId="overlap-directory-guardian";
    const childId="overlap-directory-child";
    const guardianMailbox="overlap-directory-private@example.invalid";
    const foreignMailbox="overlap-directory-foreign@example.invalid";
    const guardianName="Synthetic Directory Guardian", childName="Synthetic Directory Child";
    const peopleView=await db.permission.findUniqueOrThrow({where:{key:PERMISSIONS.PEOPLE_VIEW}});
    const contactView=await db.permission.findUniqueOrThrow({where:{key:PERMISSIONS.PEOPLE_CONTACT_VIEW}});
    const campaignIssue=await db.permission.findUniqueOrThrow({where:{key:PERMISSIONS.CONSENT_LINK_ISSUE}});
    await db.rolePermission.createMany({data:[{roleId:ids.clubAdminRoleId,permissionId:contactView.id},{roleId:ids.clubAdminRoleId,permissionId:campaignIssue.id}],skipDuplicates:true});
    const directoryRole=await db.role.create({data:{key:"overlap-fixture-directory-reader",name:"Synthetic directory-only reader",scope:"TENANT",tenantId}});
    await db.rolePermission.create({data:{roleId:directoryRole.id,permissionId:peopleView.id}});
    await db.user.create({data:{id:readerId,email:peopleReader,firstName:"Synthetic",lastName:"Directory reader",passwordHash:await hashPassword(password!),tenantId}});
    await db.tenantMembership.create({data:{tenantId,userId:readerId,isActive:true}});
    await db.userRole.create({data:{tenantId,userId:readerId,roleId:directoryRole.id}});
    await db.person.createMany({data:[
      {id:guardianId,tenantId,firstName:"Synthetic",lastName:"Directory Guardian",displayName:guardianName,email:guardianMailbox},
      {id:childId,tenantId,firstName:"Synthetic",lastName:"Directory Child",displayName:childName,dateOfBirth:new Date("2016-01-01")},
    ]});
    await db.guardianRelationship.create({data:{tenantId,childPersonId:childId,guardianPersonId:guardianId}});
    const foreignTenant="overlap-directory-foreign";
    await db.tenant.create({data:{id:foreignTenant,key:foreignTenant,name:"Synthetic foreign directory"}});
    await db.person.create({data:{id:"overlap-directory-foreign-person",tenantId:foreignTenant,firstName:"Foreign",lastName:"Directory Person",email:foreignMailbox}});
    await db.person.createMany({data:[
      ...Array.from({length:55},(_,i)=>{const n=String(i+1).padStart(3,"0");return {tenantId,id:"overlap-consent-"+n,firstName:n,lastName:"OA11 Consent Fixture",displayName:"OA11 Consent Fixture "+n};}),
      {tenantId,id:"overlap-consent-inactive",firstName:"056",lastName:"OA11 Consent Fixture",displayName:"OA11 Consent Fixture 056",isActive:false},
      {tenantId:foreignTenant,id:"overlap-consent-foreign",firstName:"057",lastName:"OA11 Consent Fixture",displayName:"OA11 Consent Fixture 057"},
    ]});
    for(const [account,contactAllowed] of [[email,true],[peopleReader,false]] as const){
      const directoryContext=await browser.newContext({viewport:{width:1440,height:900},locale:"de-CH"});
      await directoryContext.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
      const directory=await directoryContext.newPage();directory.setDefaultTimeout(30000);
      try{
        await login(directory,account);
        for(const width of [1440,390,320]){
          await directory.setViewportSize({width,height:900});
          const response=await directory.goto(base+"/dashboard/persons");
          assert(response&&response.ok(),"Directory load must succeed for existing people.view");
          const html=await response.text();
          assert(!html.includes(foreignMailbox),"Foreign tenant contact in initial server response");
          if(!contactAllowed)assert(!html.includes(guardianMailbox),"Denied mailbox in initial server response/RSC");
          const search=directory.getByRole("textbox",{name:"Personen suchen"});
          await search.waitFor();
          assert(!html.includes("OA11 Consent Fixture 055"),"Off-page person leaked into initial directory payload");
          const pages=directory.getByRole("navigation",{name:"Personenseiten"});
          await search.fill("OA11 Consent Fixture");
          await pages.getByText("Seite 1 von 2",{exact:true}).waitFor();
          await directory.getByRole("status").filter({hasText:/1–40 von 55 Personen angezeigt/}).waitFor();
          assert.equal(await directory.locator('a[href="/dashboard/persons/overlap-consent-055"]').count(),0);
          await pages.getByRole("button",{name:"Weiter",exact:true}).click();
          await pages.getByText("Seite 2 von 2",{exact:true}).waitFor();
          await directory.getByRole("status").filter({hasText:/41–55 von 55 Personen angezeigt/}).waitFor();
          await directory.locator('a[href="/dashboard/persons/overlap-consent-055"]').first().waitFor();
          assert.equal(await directory.locator('a[href="/dashboard/persons/overlap-consent-001"]').count(),0);
          await fit(directory,width);
          await directory.screenshot({path:".tmp/teams-productivity-auth/people-page2-"+(contactAllowed?"contact":"reader")+"-"+width+".png",fullPage:true});
          await search.fill("OA11 Consent Fixture 055");
          await directory.getByRole("status").filter({hasText:/^1 Person angezeigt$/}).waitFor();
          await directory.locator('a[href="/dashboard/persons/overlap-consent-055"]').first().waitFor();
          assert.equal(await pages.count(),0);
          await search.fill("OA11 Consent Fixture 057");
          await directory.getByText("Keine Treffer",{exact:true}).waitFor();
          await fit(directory,width);
          console.log("SCE_PEOPLE_DIRECTORY_WINDOW",width,contactAllowed?"contact":"directory-only","55 filtered, 40/15, page reset, initial payload and tenant isolation");
          const parentRow=directory.locator('a[href="/dashboard/persons/'+guardianId+'"]').filter({hasText:guardianName}).first();
          const childRow=directory.locator('a[href="/dashboard/persons/'+childId+'"]').filter({hasText:childName}).first();
          await search.fill(guardianName);await parentRow.waitFor();
          const relation=parentRow.getByText("Elternkontakt für "+childName,{exact:true});
          if(contactAllowed){
            await relation.waitFor();
            await parentRow.getByText(guardianMailbox,{exact:true}).waitFor();
          }else{
            assert.equal(await relation.count(),0);
            assert.equal(await parentRow.getByText(guardianMailbox,{exact:true}).count(),0);
          }
          await search.fill(guardianMailbox);
          if(contactAllowed){
            await directory.getByRole("status").filter({hasText:/^1 Person angezeigt$/}).waitFor();
            await parentRow.waitFor();
          }else{
            await directory.getByText("Keine Treffer",{exact:true}).waitFor();
            assert.equal(await parentRow.count(),0);
          }
          await search.fill(foreignMailbox);await directory.getByText("Keine Treffer",{exact:true}).waitFor();
          await search.fill(childName);await childRow.waitFor();
          await directory.getByRole("status").filter({hasText:contactAllowed?/^2 Personen angezeigt$/:/^1 Person angezeigt$/}).waitFor();
          if(contactAllowed)await parentRow.waitFor();else assert.equal(await parentRow.count(),0);
          await fit(directory,width);
          await directory.screenshot({path:".tmp/teams-productivity-auth/directory-"+(contactAllowed?"contact":"reader")+"-"+width+".png",fullPage:true});
          console.log("SCE_DIRECTORY_SMOKE",width,contactAllowed?"contact":"directory-only","name, mailbox, family search and foreign tenant isolation");
          const campaign=directory.getByRole("region",{name:"Einladungskontakte für Medienfreigaben"});
          if(!contactAllowed){assert.equal(await campaign.count(),0,"Directory-only role cannot open consent review");}
          else {
            await campaign.getByRole("button",{name:"Einladungskontakte prüfen",exact:true}).click();
            const recipientSearch=campaign.getByRole("searchbox",{name:"Aktive Personen suchen"});
            await recipientSearch.fill("OA11 Consent Fixture");
            const selector=(n:string)=>campaign.getByRole("switch",{name:"OA11 Consent Fixture "+n+" prüfen",exact:true});
            await campaign.getByText("Seite 1 von 3",{exact:true}).waitFor();
            await selector("001").waitFor();
            assert.equal(await campaign.getByRole("switch",{name:/^OA11 Consent Fixture .* prüfen$/}).count(),25);
            await selector("001").click();
            assert.equal(await selector("001").isChecked(),true);
            await campaign.getByRole("button",{name:"Weiter",exact:true}).click();
            await campaign.getByText("Seite 2 von 3",{exact:true}).waitFor();
            await selector("026").waitFor();
            assert.equal(await selector("001").count(),0);
            await campaign.getByText(/1 ausgewählt/).waitFor();
            await fit(directory,width);
            await directory.screenshot({path:".tmp/teams-productivity-auth/consent-page2-"+width+".png",fullPage:true});
            await campaign.getByRole("button",{name:"Weiter",exact:true}).click();
            await campaign.getByText("Seite 3 von 3",{exact:true}).waitFor();
            await selector("055").waitFor();
            assert.equal(await campaign.getByRole("switch",{name:/^OA11 Consent Fixture .* prüfen$/}).count(),5);
            await recipientSearch.fill("OA11 Consent Fixture 055");
            await campaign.getByText("Seite 1 von 1",{exact:true}).waitFor();
            await selector("055").waitFor();
            assert.equal(await campaign.getByRole("switch",{name:/^OA11 Consent Fixture .* prüfen$/}).count(),1);
            await campaign.getByText(/1 ausgewählt/).waitFor();
            await recipientSearch.fill("OA11 Consent Fixture 057");
            await campaign.getByText("Keine passenden aktiven Personen.",{exact:true}).waitFor();
            assert.equal(await campaign.getByRole("switch",{name:/^OA11 Consent Fixture .* prüfen$/}).count(),0);
            await campaign.getByRole("button",{name:"Auswahl leeren",exact:true}).click();
            await fit(directory,width);
            await directory.screenshot({path:".tmp/teams-productivity-auth/consent-filter-"+width+".png",fullPage:true});
            console.log("SCE_CONSENT_PICKER_SMOKE",width,"filtered 55 across 3 pages; selection stable; inactive and foreign excluded");
          }
        }
      }finally{await directoryContext.close();}
    }
    console.log("Signed-in real application: current and historical season analytics, publication and org drilldown, restricted team-only role, synthetic 1-to-3 task assignments with same-browser invalidation; desktop/mobile evidence. Foreground remote-device revision check tested; no push mechanism or real assignment form asserted.");
  }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1}).finally(async()=>{await db.$disconnect();await pool.end()});
