// Same guarded synthetic fixture, selectors and conditions on the exact STAGE
// baseline and candidate. This is a lab, not real-user task-time or field INP.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { hashPassword } from "@/lib/auth/password";
import { workflowRolePrerequisites } from "@/lib/permissions/workflow-role-prerequisites";
import { chromium, type BrowserContext, type Locator, type Page } from "playwright";
import { assertSafeVerificationDatabase, assertVerificationMutationAuthorized } from "@/lib/test/safe-verification-database";
import { SCE_DS2_07G_VERIFICATION_TENANT_ID as tenantId, SCE_DS2_07G_VERIFICATION_PERSONA_EMAIL as email, SCE_DS2_07G_VERIFICATION_USER_ID as userId, SCE_DS2_07G_VERIFICATION_TENANT_KEY as tenantKey } from "@/lib/design-system/sce-ds2-07g-verification-fixture-constants";

// Privacy-safe lab attribution: no text content, URLs, query strings or identifiers.
// Do not alter sampling, selectors, waits or comparator thresholds.
type LcpAttribution={tag:string|null;size:number;renderTime:number;loadTime:number;inMain:boolean;inHeader:boolean};
const base="http://127.0.0.1:3000";
const mode=process.env.SCE_TEAMS_LAB_MODE;
const expectedSha=process.env.SCE_TEAMS_LAB_SHA;
const password=process.env.SCE_DS2_07G_VERIFICATION_PERSONA_PASSWORD;
assert((mode==="candidate"||mode==="baseline")&&password&&expectedSha&&/^[a-f0-9]{40}$/.test(expectedSha));
assert.equal(execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim(),expectedSha);
assert(process.env.CI==="true"&&process.env.APP_ENV==="local");
assertVerificationMutationAuthorized();
const url=assertSafeVerificationDatabase();
assert(new URL(url).hostname==="127.0.0.1"&&process.env.DATABASE_URL===url&&process.env.DIRECT_URL===url);
const widths=[1440,390,320];
const output=".tmp/team-release-paired";
type PaintTrace={responseEnd:number;fcp:number|null;domContentLoaded:number;styles:{path:string;bytes:number;start:number;end:number;renderBlocking:string|null}[]};
type ShiftSource={tag:string|null;inMain:boolean;inHeader:boolean;previous:{x:number;y:number;width:number;height:number};current:{x:number;y:number;width:number;height:number}};
type ShiftTrace={time:number;value:number;sources:ShiftSource[]};
type Entry={scenario:string;width:number;cache:"fresh-browser"|"uncached"|"warm-cache";visit:number;lcp:number|null;cls:number|null;ttfb:number;usefulMs:number;transfer:number;cachedStatic:number;lcpAttribution:LcpAttribution|null;shiftTrace:ShiftTrace[];paintTrace:PaintTrace;staticWaterfall:{path:string;kind:string;bytes:number;start:number;end:number}[]};
type Interaction={scenario:string;width:number;action:string;sample:number;elapsedMs:number};
const entries:Entry[]=[];
const actions:Interaction[]=[];
const reviewReversals:Interaction[]=[];
async function login(page:Page){
  const csrf=await page.request.get(base+"/api/auth/csrf");assert(csrf.ok());
  const result=await page.request.post(base+"/api/auth/callback/credentials",{form:{csrfToken:(await csrf.json()).csrfToken,email,password:password!,json:"true"}});
  assert(result.ok(),"Synthetic credential login failed");
  await verifySession(page);
}
async function verifySession(page:Page){
  const response=await page.request.get(base+"/api/auth/session");
  assert(response.ok(),"Expected a live authenticated fixture session");
  const session=(await response.json()).user;
  assert.equal(session?.email,email);assert.equal(session?.activeTenantId,tenantId);
}

const previous="team-qa-previous", current="team-qa-current", future="team-qa-future", unit="team-qa-unit", foreign="team-qa-foreign";
const team="team-qa-live", inactive="team-qa-inactive", unassigned="team-qa-unassigned", secondary="team-qa-secondary";
const currentTeam=team+"-current", futureTeam=team+"-future";
const staffId="team-qa-staff-assignment";
type Scenario={name:string;path:string;ready:(page:Page)=>Locator;prepare:(page:Page)=>Promise<Locator>};
async function control(page:Page,name:string|RegExp){
  const sw=page.getByRole("switch",{name}),legacy=page.getByRole("checkbox",{name});
  if(mode==="candidate"){
    await sw.waitFor();assert.equal(await sw.count(),1);assert.equal(await legacy.count(),0);
    const geometry=await sw.evaluate(el=>{
      const rect=el.getBoundingClientRect(),style=getComputedStyle(el);
      const ancestors:{tag:string;transform:string;zoom:string}[]=[];
      for(let node:Element|null=el;node;node=node.parentElement){
        const computed=getComputedStyle(node);
        const zoom=computed.getPropertyValue("zoom");
        if(computed.transform!=="none"||zoom&&zoom!=="1"&&zoom!=="normal")ancestors.push({tag:node.tagName,transform:computed.transform,zoom});
      }
      return {width:rect.width,height:rect.height,cssWidth:style.width,cssHeight:style.height,minWidth:style.minWidth,minHeight:style.minHeight,display:style.display,target:el.getAttribute("data-sce-switch-target"),control:el.getAttribute("data-sce-switch-control"),viewport:innerWidth,ancestors};
    });
    assert(geometry.width>=44&&geometry.height>=44,JSON.stringify({message:"Canonical switch target",name:String(name),...geometry}));
    return sw;
  }
  const either=sw.or(legacy);await either.waitFor();assert.equal(await either.count(),1);return either;
}
const scenarios:Scenario[]=[
  {name:"registration",path:"/dashboard/teams/register",ready:p=>p.getByTestId("team-registration-workspace").getByLabel("Teamname *",{exact:true}).and(p.locator(":enabled")),prepare:async p=>{
    await p.getByLabel("Teamname *",{exact:true}).fill("Synthetic lab review");
    await p.getByLabel("Saison *",{exact:true}).selectOption(current);
    await p.getByLabel("Organisationseinheit hinzufügen").selectOption(unit);
    await p.getByLabel("Teilnahmetyp",{exact:true}).selectOption("TRAINING");
    await (await control(p,"Team-Saison aktivieren")).press("Space");
    await (await control(p,"Website sichtbar")).press("Space");
    // Exact STAGE has a one-way review button; the candidate offers a true switch.
    if(mode==="baseline"){
      const button=p.getByRole("button",{name:"Vorschau bestätigen",exact:true});
      await button.waitFor();assert.equal(await button.count(),1);return button;
    }
    return control(p,"Vorschau bestätigt");
  }},
  {name:"staff",path:"/dashboard/teams/"+team+"/trainerteam",ready:p=>p.getByRole("region",{name:"Staff-Rollen"}).getByRole("button",{name:"Synthetic Staff · Betreuung bearbeiten",exact:true}),prepare:async p=>{
    await p.getByRole("button",{name:"Synthetic Staff · Betreuung bearbeiten",exact:true}).click();
    return control(p,"Teamdokumente lesen");
  }},
  {name:"roster",path:"/dashboard/teams/"+team+"/kader",ready:p=>p.getByRole("button",{name:"Synthetic Roster390 bearbeiten",exact:true}),prepare:async p=>{
    await p.getByRole("button",{name:"Synthetic Roster390 bearbeiten",exact:true}).click();
    const sheet=p.getByRole("dialog",{name:"Spielerprofil"});
    await sheet.getByRole("combobox",{name:"Aktion",exact:true}).selectOption("transfer");
    await sheet.getByRole("combobox",{name:"Zielkader",exact:true}).selectOption(secondary+"-current");
    return control(p,/Teamwechsel bestätigen/);
  }},
  {name:"registration-inbox",path:"/tenant/"+tenantKey+"/cockpit/registrations",ready:p=>p.getByRole("button",{name:"Weitere Filter",exact:true}),prepare:async p=>{
    await p.getByRole("button",{name:"Weitere Filter",exact:true}).click();
    return control(p,"Hat Duplikat");
  }},
  {name:"seasons",path:"/dashboard/seasons",ready:p=>p.getByText("Synthetic Future Season",{exact:true}).first(),prepare:async p=>{
    await p.getByRole("searchbox",{name:"Saison suchen",exact:true}).fill("Synthetic Future Season");
    await p.getByRole("button",{name:"Teams übernehmen",exact:true}).click();
    await p.getByText("Synthetic Sporting Unit · Hauptzuordnung").waitFor();
    return control(p,/Synthetic Secondary/);
  }},
];
async function fixture(){
  const pool=new Pool({connectionString:url});
  const db=new PrismaClient({adapter:new PrismaPg(pool)});
  try {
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


  }finally{await db.$disconnect();await pool.end();}
}
async function main(){
  await fixture();
  mkdirSync(output,{recursive:true});
  // Reject all egress without disabling HTTP caching in the warm-cache profile.
  let blockedHttp=0,blockedConnect=0;
  const proxy=createServer((_req,res)=>{blockedHttp++;res.writeHead(403,{"Content-Type":"text/plain","Cache-Control":"no-store"}).end("Synthetic QA: external network blocked");});
  proxy.on("connect",(_req,socket)=>{blockedConnect++;socket.destroy();});
  await new Promise<void>((resolve,reject)=>{proxy.once("error",reject);proxy.listen(0,"127.0.0.1",()=>{proxy.off("error",reject);resolve();});});
  let browser:Awaited<ReturnType<typeof chromium.launch>>|undefined;
  try{
    const addr=proxy.address();assert(addr&&typeof addr!=="string");
    browser=await chromium.launch({headless:true,args:[
      "--proxy-server=http://127.0.0.1:"+addr.port,
      "--proxy-bypass-list=<-loopback>;127.0.0.1:3000",
      "--disable-background-networking","--disable-quic",
    ]});
    const probe=await browser.newPage();
    const beforeHttp=blockedHttp;
    assert.equal((await probe.goto("http://sce-team-egress-check.invalid/",{waitUntil:"commit"}))?.status(),403);
    assert(blockedHttp>beforeHttp);
    const beforeConnect=blockedConnect;
    await assert.rejects(()=>probe.goto("https://sce-team-egress-check.invalid/",{waitUntil:"commit"}));
    assert(blockedConnect>beforeConnect);
    await probe.close();
    // One genuine credential login per independently reset revision. Share only
    // its same-origin, in-memory cookie state, never browser cache or storage.
    // Each context still checks current server-side session identity before the
    // measured route. No auth threshold, header, route or limiter is changed.
    const bootstrap=await browser.newContext({locale:"de-CH",timezoneId:"Europe/Zurich"});
    const cookieState=await(async()=>{
      try{
        const loginPage=await bootstrap.newPage();
        await login(loginPage);
        const cookies=await bootstrap.cookies(base);
        assert(cookies.length>0,"Expected authentic same-origin session cookies");
        return {cookies,origins:[]};
      }finally{await bootstrap.close();}
    })();
    for(const scenario of scenarios)for(const width of widths)for(const cache of ["fresh-browser","uncached","warm-cache"] as const)for(const freshVisit of cache==="fresh-browser"?[0,1,2,3,4]:[-1]){
      const ctx:BrowserContext=await browser.newContext({viewport:{width,height:900},locale:"de-CH",timezoneId:"Europe/Zurich",colorScheme:"light",storageState:cookieState});
      const page:Page=await ctx.newPage();page.setDefaultTimeout(30000);
      const errors:string[]=[];page.on("pageerror",e=>errors.push(e.message));
      if(cache==="uncached")await page.route("**/*",r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
      await page.addInitScript(()=>{
        const w=window as Window&{qaLcp?:number;qaLcpAttribution?:LcpAttribution;qaCls?:number;qaShifts?:ShiftTrace[]};
        w.qaLcp=0;w.qaCls=0;w.qaShifts=[];
        new PerformanceObserver(list=>{
          const last=list.getEntries().at(-1) as LargestContentfulPaint|undefined;
          if(!last)return;
          w.qaLcp=last.startTime;
          const el=last.element;
          w.qaLcpAttribution={tag:el?.tagName??null,size:last.size,renderTime:last.renderTime,loadTime:last.loadTime,inMain:!!el?.closest("main"),inHeader:!!el?.closest("header")};
        }).observe({type:"largest-contentful-paint",buffered:true});
        new PerformanceObserver(list=>{
          for(const raw of list.getEntries()){
            const e=raw as PerformanceEntry&{hadRecentInput?:boolean;value?:number;sources?:{node?:Node|null;previousRect:DOMRectReadOnly;currentRect:DOMRectReadOnly}[]};
            if(e.hadRecentInput)continue;
            w.qaCls=(w.qaCls??0)+(e.value??0);
            // Capture geometry only, no DOM content, personal data, selectors or URLs.
            if((e.value??0)>0 && (w.qaShifts?.length??0)<12)w.qaShifts?.push({
              time:Math.round(e.startTime),value:e.value??0,
              sources:(e.sources??[]).slice(0,5).map(source=>{
                const node=source.node;
                const el=node instanceof Element?node:node?.parentElement;
                return {tag:el?.tagName??null,inMain:!!el?.closest("main"),inHeader:!!el?.closest("header,[data-meeting-workspace-detail-header]"),
                  previous:{x:Math.round(source.previousRect.x),y:Math.round(source.previousRect.y),width:Math.round(source.previousRect.width),height:Math.round(source.previousRect.height)},
                  current:{x:Math.round(source.currentRect.x),y:Math.round(source.currentRect.y),width:Math.round(source.currentRect.width),height:Math.round(source.currentRect.height)}};
              }),
            });
          }
        }).observe({type:"layout-shift",buffered:true});
      });
      try{
        if(width<768){
          const cdp=await ctx.newCDPSession(page);
          await cdp.send("Emulation.setCPUThrottlingRate",{rate:4});
          await cdp.send("Network.enable");
          await cdp.send("Network.emulateNetworkConditions",{offline:false,latency:150,downloadThroughput:1600000/8,uploadThroughput:750000/8});
        }
        await verifySession(page);
        // Five independent fresh browser contexts plus distinct first and
        // five consecutive repeat visits in the uncached and warm-cache profiles.
        for(const visit of freshVisit>=0?[freshVisit]:[0,1,2,3,4,5]){
          const started=performance.now();
          const response=await page.goto(base+scenario.path,{waitUntil:"domcontentloaded"});
          assert(response?.ok());assert.equal(new URL(page.url()).pathname,scenario.path);
          await scenario.ready(page).first().waitFor();
          const usefulMs=performance.now()-started;
          await page.waitForLoadState("load");
          await page.waitForTimeout(500);
          const m=await page.evaluate(()=>{
            const w=window as Window&{qaLcp?:number;qaLcpAttribution?:LcpAttribution;qaCls?:number;qaShifts?:ShiftTrace[]};
            const nav=performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
            const resources=performance.getEntriesByType("resource") as PerformanceResourceTiming[];
            const styles=resources.filter(r=>{
              const url=new URL(r.name);
              return url.origin===location.origin&&(url.pathname.startsWith("/_next/static/")||url.pathname.startsWith("/sce-styles/"))&&url.pathname.endsWith(".css");
            }).map(r=>({path:new URL(r.name).pathname,bytes:r.transferSize,start:Math.round(r.startTime),end:Math.round(r.responseEnd),renderBlocking:(r as PerformanceResourceTiming&{renderBlockingStatus?:string}).renderBlockingStatus??null}));
            const paintTrace={responseEnd:Math.round(nav.responseEnd),fcp:performance.getEntriesByName("first-contentful-paint")[0]?.startTime??null,domContentLoaded:Math.round(nav.domContentLoadedEventEnd),styles};
            const staticWaterfall=resources.filter(r=>{const url=new URL(r.name);return url.origin===location.origin&&(url.pathname.startsWith("/_next/static/")||url.pathname.startsWith("/sce-styles/"))&&r.transferSize>0;}).map(r=>({path:new URL(r.name).pathname,kind:r.initiatorType,bytes:r.transferSize,start:Math.round(r.startTime),end:Math.round(r.responseEnd)})).sort((a,b)=>b.bytes-a.bytes).slice(0,20);
            return {lcp:w.qaLcp||null,lcpAttribution:w.qaLcpAttribution??null,cls:w.qaCls??null,shiftTrace:w.qaShifts??[],ttfb:nav.responseStart,
              transfer:nav.transferSize+resources.reduce((n,r)=>n+r.transferSize,0),
              cachedStatic:resources.filter(r=>new URL(r.name).pathname.startsWith("/_next/static/")&&r.transferSize===0&&r.decodedBodySize>0).length,
              overflow:document.documentElement.scrollWidth>innerWidth+1,staticWaterfall,paintTrace};
          });
          assert(!m.overflow&&m.lcp!==null&&m.cls!==null,"Missing valid document metric or horizontal overflow");
          entries.push({scenario:scenario.name,width,cache,visit,usefulMs,lcp:m.lcp,cls:m.cls,ttfb:m.ttfb,transfer:m.transfer,cachedStatic:m.cachedStatic,lcpAttribution:m.lcpAttribution,shiftTrace:m.shiftTrace,staticWaterfall:m.staticWaterfall,paintTrace:m.paintTrace});
          // Keep partial diagnostics if a later functional/geometry gate fails; the comparator still requires the complete exact lab.json.
          writeFileSync(output+"/partial.json",JSON.stringify({sha:expectedSha,mode,entries,actions,complete:false}));
        }

        if(cache==="warm-cache"){
          const toggle=await scenario.prepare(page);
          const state=()=>toggle.evaluate(el=>el instanceof HTMLInputElement?el.checked:el.getAttribute("aria-checked")==="true");
          await toggle.focus();
          if(mode==="candidate")await page.screenshot({path:output+"/"+scenario.name+"-"+width+".png",fullPage:false});
          if(scenario.name==="registration"){
            const pending=page.getByRole("button",{name:"Vorschau bestätigen",exact:true});
            const confirmed=page.getByRole("button",{name:"Vorschau bestätigt",exact:true});
            async function confirm(){
              const started=performance.now();
              await toggle.press("Space");
              if(mode==="candidate")assert.equal(await state(),true);
              else await confirmed.waitFor();
              assert(await page.getByRole("button",{name:"Team registrieren",exact:true}).isEnabled(),"Confirmed registration must be ready");
              return performance.now()-started;
            }
            async function reset(){
              if(mode==="candidate"){
                const started=performance.now();await toggle.press("Space");assert.equal(await state(),false);
                assert(await page.getByRole("button",{name:"Team registrieren",exact:true}).isDisabled());
                return performance.now()-started;
              }
              const website=await control(page,"Website sichtbar");
              await website.press("Space");await website.press("Space");
              await pending.waitFor();assert(await page.getByRole("button",{name:"Team registrieren",exact:true}).isDisabled());
              return 0;
            }
            await confirm();await reset();
            for(let sample=0;sample<30;sample++){
              actions.push({scenario:scenario.name,width,action:"confirm review",sample,elapsedMs:await confirm()});
              const elapsedMs=await reset();
              if(mode==="candidate")reviewReversals.push({scenario:scenario.name,width,action:"revoke review",sample,elapsedMs});
            }
          }else{
          const prior=await state();
          // Warm one reversible operation without saving it.
          await toggle.press("Space");assert.equal(await state(),!prior);
          await toggle.press("Space");assert.equal(await state(),prior);
          for(let sample=0;sample<30;sample++){
            const before=await state();
            const started=performance.now();
            await toggle.press("Space");
            await toggle.evaluate((el,before)=>{
              const now=el instanceof HTMLInputElement?el.checked:el.getAttribute("aria-checked")==="true";
              if(now===before)throw new Error("Reversible control did not change");
            },before);
            actions.push({scenario:scenario.name,width,action:"toggle review",sample,elapsedMs:performance.now()-started});
          }
          assert.equal(await state(),prior);
          }
          // Deliberately no Save/Submit: functional job separately verifies
          // authenticated mutations, reviewed writes and transaction audit.
        }
        assert.deepEqual(errors,[]);
      }finally{await ctx.close();}
    }
    assert.equal(entries.length,scenarios.length*widths.length*17);
    assert.equal(actions.length,scenarios.length*widths.length*30);
    assert.equal(reviewReversals.length,mode==="candidate"?90:0);
    const conditions="Exact same isolated fixture and authenticated session; independent fresh contexts, uncached and warm repeat visits; mobile 4x CPU and 150ms Fast4G; route-specific useful marker and 30 real keyboard interactions per scenario/viewport, same positive registration confirmation with separate candidate-only reversible review proof; no external network, saves or production data. Lab not real-user INP.";
    const result={sha:expectedSha,mode,entries,actions,reviewReversals,conditions};
    writeFileSync(output+"/lab.json",JSON.stringify(result,null,2)+"\n");
    for(const scenario of scenarios)for(const width of [390,320]){
      const samples=entries.filter(e=>e.scenario===scenario.name&&e.width===width&&e.cache==="uncached"&&e.visit>0);
      const sample=samples.sort((a,b)=>a.usefulMs-b.usefulMs)[Math.ceil(samples.length*.75)-1];
      if(sample)console.log("SCE_TEAMS_MOBILE_PAINT_TRACE",JSON.stringify(sample));
    }
    console.log("SCE_TEAMS_PAIRED_LAB",JSON.stringify({...result,entries:entries.map(({staticWaterfall,paintTrace,...entry})=>{void staticWaterfall;void paintTrace;return entry;})}));
  }finally{await browser?.close();await new Promise<void>((resolve,reject)=>proxy.close(err=>err?reject(err):resolve()));}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
