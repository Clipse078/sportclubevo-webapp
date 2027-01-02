// Paired baseline/candidate lab plus real signed-in funding review. Disposable CI only.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium, type Page, type Locator } from "playwright";
import { createServer } from "node:http";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { assertSafeVerificationDatabase, assertVerificationMutationAuthorized } from "@/lib/test/safe-verification-database";
import { hashPassword } from "@/lib/auth/password";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import { createFinanceCommitment } from "@/lib/finance/services/finance-commitment-service";
import { SCE_DS2_07G_VERIFICATION_TENANT_ID as tenantId, SCE_DS2_07G_VERIFICATION_USER_ID as userId, SCE_DS2_07G_VERIFICATION_PERSONA_EMAIL as email, SCE_DS2_07G_VERIFICATION_FIXTURE_IDS as ids } from "@/lib/design-system/sce-ds2-07g-verification-fixture-constants";

// Privacy-safe lab attribution: no text content, URLs, query strings or identifiers.
// Do not alter sampling, selectors, waits or comparator thresholds.
type LcpAttribution={tag:string|null;size:number;renderTime:number;loadTime:number;inMain:boolean;inHeader:boolean;surface:string|null};
const base="http://127.0.0.1:3000";
const mode=process.env.SCE_FUNDING_QA_MODE;
const scope=process.env.SCE_FUNDING_QA_SCOPE??"all";
assert(scope==="all"||scope==="material");
const password=process.env.SCE_DS2_07G_VERIFICATION_PERSONA_PASSWORD;
assert((mode==="baseline"||mode==="candidate")&&password&&process.env.CI==="true"&&process.env.APP_ENV==="local");
assertVerificationMutationAuthorized();
const url=assertSafeVerificationDatabase();
assert(new URL(url).hostname==="127.0.0.1"&&process.env.DATABASE_URL===url&&process.env.DIRECT_URL===url);
const pool=new Pool({connectionString:url});
const db=new PrismaClient({adapter:new PrismaPg(pool)});
const prefix="funding-ui-";
const year=prefix+"year",budget=prefix+"budget",baseline=prefix+"baseline",season=prefix+"season",unit=prefix+"unit",report=prefix+"report";
const teamId=(i:number)=>prefix+"team-"+i, seasonId=(i:number)=>prefix+"team-season-"+i, accountId=(i:number)=>prefix+"account-"+i,lineId=(i:number)=>prefix+"line-"+i;
const teamName=(i:number)=>"Synthetic Funding Team "+String(i).padStart(2,"0");
const trainerId=prefix+"trainer",trainerEmail="funding-ui-trainer@example.test";
const route="/dashboard/finance/budget?yearId="+year;
const output=scope==="material"?".tmp/material-release-ui":".tmp/season-funding-ui";
const permissions=[P.FINANCE_VIEW,P.FINANCE_BUDGET_VIEW,P.FINANCE_BUDGET_MANAGE,P.FINANCE_APPROVE,P.FINANCE_COMMITMENT_VIEW,P.FINANCE_COMMITMENT_MANAGE,P.FINANCE_ACTUAL_VIEW,P.FINANCE_ACTUAL_MANAGE];
const date=(s:string)=>new Date(s+"T00:00:00Z");
const observations:unknown[]=[];
const interactions:unknown[]=[];

async function seed(){
  assert.equal(await db.financeYear.count({where:{id:year}}),0,"Fresh matched lab fixture required");
  await db.role.update({where:{id:ids.clubAdminRoleId},data:{canAccessVereinsleitung:true}});
  for(const key of permissions){
    // The isolated migration-only database does not run the full production permission seed.
    // Materialize only the same canonical Finance keys used by the physical fixture, in both lab variants.
    const p=await db.permission.upsert({where:{key},update:{},create:{key,name:key,module:"FINANCE",scope:"TENANT"}});
    assert.equal(p.scope,"TENANT");assert.equal(p.module,"FINANCE");
    await db.rolePermission.upsert({where:{roleId_permissionId:{roleId:ids.clubAdminRoleId,permissionId:p.id}},create:{roleId:ids.clubAdminRoleId,permissionId:p.id},update:{}});
  }
  await db.orgUnit.create({data:{id:unit,tenantId,key:unit,name:"Synthetic funding unit"}});
  await db.season.create({data:{id:season,key:season,name:"Synthetic funding season",startDate:date("2026-07-01"),endDate:date("2027-06-30"),isActive:true}});
  const teams=Array.from({length:40},(_,i)=>({id:teamId(i),tenantId,slug:teamId(i),name:teamName(i),category:"JUNIOREN" as const,isActive:true}));
  await db.team.createMany({data:teams});
  await db.teamSeason.createMany({data:teams.map((t,i)=>({id:seasonId(i),teamId:t.id,seasonId:season,displayName:t.name,status:"ACTIVE" as const}))});
  await db.teamSeasonOrgUnit.createMany({data:teams.map((_,i)=>({tenantId,teamSeasonId:seasonId(i),orgUnitId:unit,isPrimary:true}))});
  await db.financeYear.create({data:{id:year,tenantId,name:"Synthetic funding year",startDate:date("2027-01-01"),endDate:date("2027-12-31"),status:"ACTIVE"}});
  await db.financeConfiguration.upsert({where:{tenantId},create:{tenantId,setupStatus:"CONFIGURED",baseCurrency:"CHF",currentFinanceYearId:year},update:{setupStatus:"CONFIGURED",baseCurrency:"CHF",currentFinanceYearId:year}});
  await db.financeTenantCapability.upsert({where:{tenantId_capability:{tenantId,capability:"BUDGETING"}},create:{tenantId,capability:"BUDGETING",enabled:true},update:{enabled:true}});
  await db.financialReportingGroup.create({data:{id:report,tenantId,name:"Synthetic funding expense"}});
  await db.financialAccount.createMany({data:Array.from({length:20},(_,i)=>({id:accountId(i),tenantId,reportingGroupId:report,name:"Synthetic funding account "+String(i).padStart(2,"0"),canonicalSemantic:"EXPENSE" as const}))});
  await db.financeBudget.create({data:{id:budget,tenantId,financeYearId:year}});
  await db.financeBudgetVersion.create({data:{id:baseline,budgetId:budget,status:"APPROVED",approvedAt:date("2026-12-20"),baseCurrency:"CHF",allocations:[{name:"Synthetic funding unit",amountMinor:2000000,teams:teams.map(t=>({id:t.id,name:t.name,amountMinor:50000}))}]}});
  await db.financeBudget.update({where:{id:budget},data:{currentBaselineVersionId:baseline}});
  await db.financeBudgetLine.createMany({data:Array.from({length:20},(_,i)=>({id:lineId(i),budgetVersionId:baseline,financialAccountId:accountId(i),amountMinor:100000}))});
  for(let i=0;i<100;i++){
    const article=prefix+"stock-"+i;
    const body={title:"Synthetic Lab Stock "+String(i).padStart(3,"0"),category:"Synthetic",location:"Synthetic storage",note:"",detail:"",minimum:1,archived:false,stock:{total:10,repair:0,loans:{}},lots:[]};
    await db.$executeRaw`INSERT INTO "ClubOperation"(tenant,id,kind,revision,body,actor,action) VALUES(${tenantId},${article},'stock',1,${JSON.stringify(body)}::jsonb,${userId},'Fixture')`;
  }
  // Both revisions use the same synthetic account and evidence dataset, never a real partner.
  const commitment=await createFinanceCommitment(db,{tenantId,userId,permissionKeys:new Set(permissions)},{financeYearId:year,title:"Synthetic funding obligation",amountMinor:10000,currency:"CHF",commitmentDate:"2027-01-15",financialAccountId:accountId(0)});
  await db.financeCommitment.update({where:{id:commitment.id},data:{lifecycleStatus:"SUBMITTED",approvalStatus:"PENDING",submittedAt:date("2027-01-15")}});
  return commitment.id;
}
async function login(page:Page,account:string){
  const csrf=await page.request.get(base+"/api/auth/csrf");assert(csrf.ok());
  assert((await page.request.post(base+"/api/auth/callback/credentials",{form:{csrfToken:(await csrf.json()).csrfToken,email:account,password:password!,json:"true"}})).ok());
  assert.equal((await (await page.request.get(base+"/api/auth/session")).json())?.user?.email,account);
}
async function fit(page:Page,width:number){
  await page.setViewportSize({width,height:900});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Unexpected horizontal page overflow "+width);
}
async function screenshot(page:Page,name:string){
  await page.screenshot({path:output+"/"+name+".png",fullPage:true});
  // Existing artifact retains original full-page PNG. Export a bounded actual
  // viewport image from the synthetic loopback-only candidate so independent
  // visual QA can inspect evidence even when the local executor is disconnected.
  // No operational account, external request, secret, or provider is involved.
  if(mode==="candidate"&&/^(review|attribution|trainer|summary)-(390|1440)$/.test(name)){
    assert.equal(new URL(page.url()).origin,base);
    let image=await page.screenshot({type:"jpeg",quality:50,fullPage:false});
    if(image.length>140000)image=await page.screenshot({type:"jpeg",quality:30,fullPage:false});
    assert(image.length<=180000,"Bounded synthetic QA evidence");
    const chunks=image.toString("base64").match(/.{1,12000}/g)??[];
    assert(chunks.length>0);
    chunks.forEach((chunk,i)=>console.log("SCE_QA_VISUAL "+name+" "+(i+1)+"/"+chunks.length+" "+chunk));
  }
}
async function assertSwitchVisual(control:Locator,checked:boolean){
  assert.equal(await control.getAttribute("aria-checked"),String(checked));
  const geometry=await control.evaluate(async node=>{
    const track=node.querySelector<HTMLElement>("[data-sce-switch-track]"),thumb=node.querySelector<HTMLElement>("[data-sce-switch-thumb]");
    if(!track||!thumb)return null;
    await Promise.all(track.getAnimations({subtree:true}).map(animation=>animation.finished.catch(()=>undefined)));
    const a=track.getBoundingClientRect(),b=thumb.getBoundingClientRect();
    const target=node.getBoundingClientRect();
    return {width:a.width,height:a.height,thumbWidth:b.width,thumbHeight:b.height,offset:b.left-a.left,
      fits:b.left>=a.left&&b.right<=a.right&&b.top>=a.top&&b.bottom<=a.bottom,
      targetWidth:target.width,targetHeight:target.height,
      trackColor:getComputedStyle(track).backgroundColor,thumbColor:getComputedStyle(thumb).backgroundColor};
  });
  assert(geometry&&geometry.width>=36&&geometry.height>=20&&geometry.width/geometry.height>=1.6&&
    geometry.thumbWidth>=14&&geometry.thumbHeight>=14&&geometry.fits&&geometry.targetWidth>=44&&geometry.targetHeight>=44&&
    geometry.trackColor!==geometry.thumbColor&&geometry.thumbColor!=="rgba(0, 0, 0, 0)", "Visible compact track and distinct thumb inside 44px switch target");
  assert(checked?geometry.offset>=geometry.width/2:geometry.offset<geometry.width/4,"Switch thumb must visibly move with checked state");
}
async function main(){
  const commitmentId=await seed();
  mkdirSync(output,{recursive:true});
  // A reject-only local proxy isolates the browser from every non-app destination
  // without Playwright request interception (which disables the HTTP cache).
  // Never forward HTTP or CONNECT requests; only the loopback app port bypasses it.
  let blockedHttp=0,blockedConnect=0;
  const proxy=createServer((_req,res)=>{blockedHttp++;res.writeHead(403,{"Content-Type":"text/plain","Cache-Control":"no-store"}).end("Synthetic QA: external network blocked");});
  proxy.on("connect",(_req,socket)=>{blockedConnect++;socket.destroy();});
  await new Promise<void>((resolve,reject)=>{proxy.once("error",reject);proxy.listen(0,"127.0.0.1",()=>{proxy.off("error",reject);resolve();});});
  let browser:Awaited<ReturnType<typeof chromium.launch>>|undefined;
  try{
    const proxyAddress=proxy.address();
    assert(proxyAddress&&typeof proxyAddress!=="string");
    browser=await chromium.launch({headless:true,args:[
      "--proxy-server=http://127.0.0.1:"+proxyAddress.port,
      "--proxy-bypass-list=<-loopback>;127.0.0.1:3000",
      "--disable-background-networking","--disable-quic",
    ]});
    const probe=await browser.newPage();
    const httpBefore=blockedHttp;
    assert.equal((await probe.goto("http://sce-perf-egress-check.invalid/",{waitUntil:"commit"}))?.status(),403);
    assert(blockedHttp>httpBefore,"HTTP request must reach the local rejecting proxy");
    const connectBefore=blockedConnect;
    await assert.rejects(()=>probe.goto("https://sce-perf-egress-check.invalid/",{waitUntil:"commit"}));
    assert(blockedConnect>connectBefore,"HTTPS CONNECT must reach the local rejecting proxy");
    await probe.close();
    for(const cacheMode of ["uncached","warm-cache"] as const)for(const width of scope==="material"?[1440,390,320,3440]:[1440,390,3440]){
      const ctx=await browser.newContext({viewport:{width,height:900},locale:"de-CH",timezoneId:"Europe/Zurich"});
      const page=await ctx.newPage();
      page.setDefaultTimeout(30000);
      // Keep the original interception/no-cache lab as a mandatory regression alongside real browser warm-cache navigation.
      if(cacheMode==="uncached")await page.route("**/*",r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
      await page.addInitScript(()=>{
        const w=window as Window&{qaLcp?:number;qaLcpAttribution?:LcpAttribution;qaCls?:number;qaEvents?:number[];qaLongTasks?:number[]};
        w.qaLcp=0;w.qaCls=0;w.qaEvents=[];w.qaLongTasks=[];
        new PerformanceObserver(list=>{
          const last=list.getEntries().at(-1) as LargestContentfulPaint|undefined;
          if(!last)return;
          w.qaLcp=last.startTime;
          const el=last.element;
          const surfaces=[["#finance-season-funding","season-funding"],["#finance-cross-year-funding","cross-year-funding"],["[data-finance-surface=context]","budget-context"],["[data-finance-surface=summary]","budget-summary"],["[data-finance-surface=budget-section]","budget-accounts"],["[data-finance-surface=revision-start]","revision-start"],["[data-testid=team-custody-workspace]","team-custody"],["header","header"],["main","main"]];
          w.qaLcpAttribution={tag:el?.tagName??null,size:last.size,renderTime:last.renderTime,loadTime:last.loadTime,inMain:!!el?.closest("main"),inHeader:!!el?.closest("header"),surface:surfaces.find(([selector])=>el?.closest(selector))?.[1]??null};
        }).observe({type:"largest-contentful-paint",buffered:true});
        new PerformanceObserver(list=>{for(const raw of list.getEntries()){const e=raw as PerformanceEntry&{hadRecentInput?:boolean;value?:number};if(!e.hadRecentInput)w.qaCls=(w.qaCls??0)+(e.value??0);}}).observe({type:"layout-shift",buffered:true});
        if(PerformanceObserver.supportedEntryTypes.includes("event"))new PerformanceObserver(list=>{for(const raw of list.getEntries()){const e=raw as PerformanceEntry&{interactionId?:number};if(e.interactionId)w.qaEvents?.push(e.duration);}}).observe({type:"event",buffered:true,durationThreshold:16} as PerformanceObserverInit);
        if(PerformanceObserver.supportedEntryTypes.includes("longtask"))new PerformanceObserver(list=>{for(const e of list.getEntries())w.qaLongTasks?.push(e.duration);}).observe({type:"longtask",buffered:true});
      });
      if(width===390||width===320){
        const client=await ctx.newCDPSession(page);
        await client.send("Emulation.setCPUThrottlingRate",{rate:4});
        await client.send("Network.enable");
        await client.send("Network.emulateNetworkConditions",{offline:false,latency:150,downloadThroughput:1600000/8,uploadThroughput:750000/8});
      }
      await login(page,email);
      if(scope==="all")for(let visit=0;visit<6;visit++){
        const start=performance.now();
        await page.goto(base+route,{waitUntil:"domcontentloaded"});
        const region=page.getByRole("region",{name:"Saisonbudgets planen"});
        const open=region.getByRole("button",{name:"Vorschau öffnen"});
        await open.waitFor();
        const usefulMs=performance.now()-start;
        await page.waitForLoadState("load");
        await page.waitForTimeout(500);
        const m=await page.evaluate(()=>{
          const w=window as Window&{qaLcp?:number;qaLcpAttribution?:LcpAttribution;qaCls?:number};
          const nav=performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
          const resources=performance.getEntriesByType("resource") as PerformanceResourceTiming[];
          const styles=resources.filter(r=>{
            const url=new URL(r.name);
            return url.origin===location.origin&&(url.pathname.startsWith("/_next/static/")||url.pathname.startsWith("/sce-styles/"))&&url.pathname.endsWith(".css");
          }).map(r=>({path:new URL(r.name).pathname,bytes:r.transferSize,start:Math.round(r.startTime),end:Math.round(r.responseEnd),renderBlocking:(r as PerformanceResourceTiming&{renderBlockingStatus?:string}).renderBlockingStatus??null}));
          const paintTrace={responseEnd:Math.round(nav.responseEnd),fcp:performance.getEntriesByName("first-contentful-paint")[0]?.startTime??null,domContentLoaded:Math.round(nav.domContentLoadedEventEnd),styles};
          const waterfall=resources.filter(r=>r.transferSize>0).map(r=>({path:new URL(r.name).pathname,type:r.initiatorType,bytes:r.transferSize,start:Math.round(r.startTime),end:Math.round(r.responseEnd)})).sort((a,b)=>b.bytes-a.bytes).slice(0,20);
          return {lcp:w.qaLcp||null,lcpAttribution:w.qaLcpAttribution??null,cls:w.qaCls??null,ttfb:nav.responseStart,transfer:nav.transferSize+resources.reduce((n,r)=>n+r.transferSize,0),cachedStatic:resources.filter(r=>new URL(r.name).pathname.startsWith("/_next/static/")&&r.transferSize===0&&r.decodedBodySize>0).length,overflow:document.documentElement.scrollWidth>innerWidth+1,waterfall,paintTrace};
        });
        const openStart=performance.now();
        await open.click();
        await region.getByRole("combobox",{name:"Saison",exact:true}).waitFor();
        const previewOpenMs=performance.now()-openStart;
        await region.getByRole("combobox",{name:"Saison",exact:true}).selectOption(season);
        await region.getByRole("combobox",{name:"Team",exact:true}).selectOption(seasonId(0));
        const optionStart=performance.now();
        await region.getByRole("combobox",{name:"Aufwandskonto",exact:true}).selectOption(lineId(0));
        await region.getByLabel("Betrag (CHF)").fill("250");
        await region.getByRole("button",{name:"In Vorschau aufnehmen"}).click();
        await region.getByText(/250.*CHF vorgeschlagen/).waitFor();
        const previewUseMs=performance.now()-openStart,entryMs=performance.now()-optionStart;
        observations.push({cacheMode,scenario:"funding",width,visit,usefulMs,previewOpenMs,previewUseMs,entryMs,...m});
        if(visit===5){
          await screenshot(page,"preview-"+width);
          const scroll=await page.evaluate(async()=>{
            const w=window as Window&{qaEvents?:number[];qaLongTasks?:number[]};const before=w.qaLongTasks?.length??0;
            const frames:number[]=[];let last=performance.now();const start=last;const maxScroll=document.documentElement.scrollHeight-innerHeight;
            for(;;){const now=await new Promise<number>(r=>requestAnimationFrame(r));frames.push(now-last);last=now;const t=Math.min(1,(now-start)/5000);scrollTo(0,maxScroll*(1-Math.abs(2*t-1)));if(t>=1)break;}
            frames.sort((a,b)=>a-b);
            return {p95FrameMs:frames[Math.floor((frames.length-1)*0.95)],worstFrameMs:frames.at(-1),eventDurations:w.qaEvents??[],scrollLongTasks:(w.qaLongTasks??[]).slice(before),maxScroll};
          });
          interactions.push({cacheMode,scenario:"funding",width,kind:"scroll-and-input-lab",...scroll});
        }
      }
      for(let visit=0;visit<6;visit++){
        const start=performance.now();
        await page.goto(base+"/vereinsleitung/material?batch=1&team="+teamId(0),{waitUntil:"domcontentloaded"});
        await page.getByTestId("team-custody-workspace").waitFor();
        const open=page.getByRole("button",{name:"Verfügbaren Bestand laden"});await open.waitFor();
        const usefulMs=performance.now()-start;
        await page.waitForLoadState("load");await page.waitForTimeout(500);
        const m=await page.evaluate(()=>{
          const w=window as Window&{qaLcp?:number;qaLcpAttribution?:LcpAttribution;qaCls?:number};
          const nav=performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
          const resources=performance.getEntriesByType("resource") as PerformanceResourceTiming[];
          const styles=resources.filter(r=>{
            const url=new URL(r.name);
            return url.origin===location.origin&&(url.pathname.startsWith("/_next/static/")||url.pathname.startsWith("/sce-styles/"))&&url.pathname.endsWith(".css");
          }).map(r=>({path:new URL(r.name).pathname,bytes:r.transferSize,start:Math.round(r.startTime),end:Math.round(r.responseEnd),renderBlocking:(r as PerformanceResourceTiming&{renderBlockingStatus?:string}).renderBlockingStatus??null}));
          const paintTrace={responseEnd:Math.round(nav.responseEnd),fcp:performance.getEntriesByName("first-contentful-paint")[0]?.startTime??null,domContentLoaded:Math.round(nav.domContentLoadedEventEnd),styles};
          const waterfall=resources.filter(r=>r.transferSize>0).map(r=>({path:new URL(r.name).pathname,type:r.initiatorType,bytes:r.transferSize,start:Math.round(r.startTime),end:Math.round(r.responseEnd)})).sort((a,b)=>b.bytes-a.bytes).slice(0,20);
          return {lcp:w.qaLcp||null,lcpAttribution:w.qaLcpAttribution??null,cls:w.qaCls??null,ttfb:nav.responseStart,transfer:nav.transferSize+resources.reduce((n,r)=>n+r.transferSize,0),cachedStatic:resources.filter(r=>new URL(r.name).pathname.startsWith("/_next/static/")&&r.transferSize===0&&r.decodedBodySize>0).length,overflow:document.documentElement.scrollWidth>innerWidth+1,waterfall,paintTrace};
        });
        const startOpen=performance.now();await open.click();
        await page.getByRole("button",{name:/Synthetic Lab Stock 000.*Hinzufügen/}).waitFor();
        observations.push({cacheMode,scenario:"material",width,visit,usefulMs,previewOpenMs:performance.now()-startOpen,...m});
        if(visit===5){await screenshot(page,"material-stock-"+width);const scroll=await page.evaluate(async()=>{
          const w=window as Window&{qaEvents?:number[];qaLongTasks?:number[]};const before=w.qaLongTasks?.length??0;
          const frames:number[]=[];let last=performance.now();const start=last;const maxScroll=document.documentElement.scrollHeight-innerHeight;
          for(;;){const now=await new Promise<number>(r=>requestAnimationFrame(r));frames.push(now-last);last=now;const t=Math.min(1,(now-start)/5000);scrollTo(0,maxScroll*(1-Math.abs(2*t-1)));if(t>=1)break;}
          frames.sort((a,b)=>a-b);return {p95FrameMs:frames[Math.floor((frames.length-1)*0.95)],worstFrameMs:frames.at(-1),eventDurations:w.qaEvents??[],scrollLongTasks:(w.qaLongTasks??[]).slice(before),maxScroll};
        });interactions.push({cacheMode,scenario:"material",width,kind:"scroll-and-input-lab",...scroll});}
      }
      await ctx.close();
    }
    if(mode==="candidate"&&scope==="all"){
      const page=await browser.newPage({viewport:{width:1440,height:900},locale:"de-CH"});
      await page.route("**/*",r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
      await login(page,email);
      // CR058: both planning destinations are reachable from the top of the
      // authorized annual workspace by ordinary keyboard fragment navigation.
      // Separate from the unchanged paired timing samples and real funding save.
      const jumpNav=page.getByRole("navigation",{name:"Saisonbudget-Navigation",exact:true});
      for(const width of [1440,390]){
        await fit(page,width);
        await page.goto(base+route,{waitUntil:"load"});
        // Resolve against the current hydrated DOM after navigation, not an
        // element handle captured before the streamed workspace was replaced.
        await jumpNav.waitFor({state:"visible"});
        await jumpNav.evaluate(node=>node.scrollIntoView({block:"center"}));
        assert(await jumpNav.isVisible());
        await page.screenshot({path:output+"/funding-jump-links-"+width+".png"});
        for(const [label,id] of [["Saisonbudgets planen","finance-season-funding"],["Saisonbudget über Finanzjahre","finance-cross-year-funding"]]){
          const link=jumpNav.getByRole("link",{name:label,exact:true});
          assert.equal(await link.getAttribute("href"),"#"+id);
          await link.press("Enter");
          await page.waitForFunction(hash=>location.hash==="#"+hash,id);
          const target=page.locator("#"+id);
          await target.waitFor();
          const surface=await target.evaluate(el=>({container:getComputedStyle(el).containerType,border:getComputedStyle(el).borderTopWidth}));
          assert.deepEqual(surface,{container:"inline-size",border:"1px"},"Planner shell must be styled before editor intent");
          assert.equal(await target.getByRole("combobox").count(),0,"Fragment and proximity may warm code but must not open/load the planner");
          await page.waitForFunction(hash=>{
            const el=document.getElementById(hash);
            if(!el||document.activeElement!==el)return false;
            const top=el.getBoundingClientRect().top;
            return top>=0&&top<innerHeight-80;
          },id);
          assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
          await page.screenshot({path:output+"/funding-jump-"+id+"-"+width+".png"});
        }
      }
      await fit(page,1440);
      await page.goto(base+route);
      // The initial batch is compact; expand the actual authorised scope,
      // preserving the complete annual total and every synthetic account.
      const expenses=page.locator('[data-flow="expense"]');
      const annualResult=page.locator('[data-budget-summary="result"]');
      await annualResult.waitFor();
      const totalBefore=await annualResult.innerText();
      const rows=expenses.locator("tbody tr");
      assert.equal(await rows.count(),10);
      const more=expenses.getByRole("button",{name:/Weitere Konten anzeigen/});
      while(await more.count()){
        const before=await rows.count();
        await more.click();
        await page.waitForFunction(previous=>document.querySelectorAll('[data-flow="expense"] tbody tr').length>previous,before);
      }
      for(let account=0;account<20;account++)assert.equal(await expenses.getByText("Synthetic funding account "+String(account).padStart(2,"0"),{exact:true}).count(),1);
      assert.equal(await annualResult.innerText(),totalBefore);
      const region=page.getByRole("region",{name:"Saisonbudgets planen"});
      await region.getByRole("button",{name:"Vorschau öffnen"}).click();
      await region.getByRole("combobox",{name:"Saison",exact:true}).selectOption(season);
      await region.getByRole("combobox",{name:"Team",exact:true}).selectOption(seasonId(0));
      await region.getByRole("combobox",{name:"Aufwandskonto",exact:true}).selectOption(lineId(0));
      await region.getByLabel("Betrag (CHF)").fill("250");
      await region.getByRole("button",{name:"In Vorschau aufnehmen"}).click();
      const confirm=region.getByRole("switch",{name:"Ich habe die Zuteilungen geprüft"});
      const save=region.getByRole("button",{name:"Zuteilungen speichern"});
      assert.equal(await confirm.getAttribute("aria-checked"),"false");
      assert(await save.isDisabled());
      for(const width of [320,360,390,430,1280,1440,1920,3440]){
        await fit(page,width);await confirm.scrollIntoViewIfNeeded();await assertSwitchVisual(confirm,false);
        const button=await save.evaluate(el=>{const style=getComputedStyle(el);return {display:style.display,background:style.backgroundColor,height:el.getBoundingClientRect().height};});
        assert.equal(button.display,"flex","Lazy planner action layout");
        assert(!["transparent","rgba(0, 0, 0, 0)"].includes(button.background),"Lazy planner action must retain its semantic fill");
        assert(button.height>=44,"Lazy planner action must retain touch target");
        if(width!==320&&width!==3440)await screenshot(page,"review-"+width);
      }
      assert.equal(await region.getByRole("checkbox").count(),0);
      await confirm.focus();await page.keyboard.press("Space");await assertSwitchVisual(confirm,true);
      await save.click();
      await region.getByText(/Geprüfte Zuteilungen · Version 1/).waitFor();
      // The identical harness compiles against the exact older baseline Prisma
      // schema too. These parameterized read-only queries run only in candidate
      // mode and preserve (strengthen) exact persisted row assertions.
      const plans=await db.$queryRaw<{id:string}[]>`SELECT id FROM "FinanceSeasonFundingPlan" WHERE "tenantId"=${tenantId} AND "budgetVersionId"=${baseline}`;
      assert.equal(plans.length,1);
      const slices=await db.$queryRaw<{id:string;teamSeasonId:string;amountMinor:number}[]>`SELECT id,"teamSeasonId","amountMinor" FROM "FinanceSeasonFundingSlice" WHERE "tenantId"=${tenantId} AND "planId"=${plans[0].id}`;
      assert.equal(slices.length,1);assert.equal(slices[0].teamSeasonId,seasonId(0));assert.equal(slices[0].amountMinor,25000);
      const allocation=page.getByRole("region",{name:"Verpflichtungen und gebuchte Beträge"});
      await allocation.getByRole("button",{name:"Abstimmung öffnen"}).click();
      const summary=allocation.getByRole("region",{name:"Saisonbudget-Übersicht"});
      await summary.getByTestId("funding-summary-approved").waitFor();
      assert.match(await summary.getByTestId("funding-summary-approved").innerText(),/250/);
      assert.match(await summary.getByTestId("funding-summary-remainder").innerText(),/250/);
      assert.equal(await summary.getByRole("meter").getAttribute("aria-valuenow"),"0");
      await allocation.getByRole("combobox",{name:"Team und Saison für Ansicht"}).selectOption(seasonId(0));
      assert.match(await allocation.getByText(/Gesamtsummen oben bleiben unverändert/).innerText(),/Synthetic Funding Team 00/);
      assert.match(await summary.getByTestId("funding-summary-approved").innerText(),/250/);
      await allocation.getByRole("combobox",{name:"Team und Saison für Ansicht"}).selectOption("");
      await allocation.getByRole("combobox",{name:"Position"}).selectOption(commitmentId);
      const amount=allocation.getByLabel(/Synthetic Funding Team 00.*max/);
      await amount.fill("99");
      const assigned=allocation.getByRole("switch",{name:"Zuordnung geprüft"});assert(await assigned.isDisabled());
      await amount.fill("100");
      const submit=allocation.getByRole("button",{name:"Zuordnung speichern"});assert(await submit.isDisabled());
      await assigned.focus();await page.keyboard.press("Space");await assertSwitchVisual(assigned,true);
      for(const width of [360,390,430,1280,1440,1920]){await fit(page,width);await assigned.scrollIntoViewIfNeeded();await assertSwitchVisual(assigned,true);await screenshot(page,"attribution-"+width);}
      assert.equal(await allocation.getByRole("checkbox").count(),0);
      await submit.click();await allocation.getByText("Zuordnung gespeichert. Keine neue Buchung oder Zahlung erstellt.").waitFor();
      assert.match(await summary.getByTestId("funding-summary-committed").innerText(),/100/);
      assert.match(await summary.getByTestId("funding-summary-remainder").innerText(),/150/);
      assert.equal(await summary.getByRole("meter").getAttribute("aria-valuenow"),"40");
      for(const width of [390,1440]){await fit(page,width);await summary.scrollIntoViewIfNeeded();await screenshot(page,"summary-"+width);}
      const linked=await db.$queryRaw<{amountMinor:number;fundingSliceId:string}[]>`SELECT "amountMinor","fundingSliceId" FROM "FinanceSeasonCommitmentAllocation" WHERE "tenantId"=${tenantId} AND "commitmentId"=${commitmentId}`;
      assert.equal(linked.length,1);assert.equal(linked[0].amountMinor,10000);assert.equal(linked[0].fundingSliceId,slices[0].id);
      assert.equal(await db.financeActualEntry.count({where:{tenantId,financeYearId:year}}),0);
      await page.reload();await region.getByRole("button",{name:"Vorschau öffnen"}).click();await region.getByText(/Geprüfte Zuteilungen · Version 2/).waitFor();
      await page.close();
      // A distinct trainer has one exact own-team grant only, not club finance.
      await db.user.create({data:{id:trainerId,email:trainerEmail,firstName:"Synthetic",lastName:"Funding Trainer",passwordHash:await hashPassword(password!),tenantId,isActive:true}});
      await db.tenantMembership.create({data:{tenantId,userId:trainerId,isActive:true}});
      const person=await db.person.create({data:{tenantId,userId:trainerId,firstName:"Synthetic",lastName:"Funding Trainer",isActive:true,isTrainer:true}});
      await db.trainerTeamMember.create({data:{teamSeasonId:seasonId(0),personId:person.id,status:"ACTIVE"}});
      const role=await db.role.create({data:{tenantId,key:prefix+"trainer-role",name:"Synthetic own funding trainer",scope:"TENANT"}});
      // Ordinary trainer workspace/team read rights are not finance access.
      // Keep the own-budget grant separate and verify absence before granting it.
      for(const key of [P.WORKSPACE_VIEW,P.TEAMS_VIEW]){
        const basePermission=await db.permission.findUniqueOrThrow({where:{key}});
        await db.rolePermission.create({data:{roleId:role.id,permissionId:basePermission.id}});
      }
      const permission=await db.permission.findUniqueOrThrow({where:{key:"teams.budget.view"}});
      await db.userRole.create({data:{tenantId,userId:trainerId,roleId:role.id}});
      const trainer=await browser.newPage({viewport:{width:390,height:900},locale:"de-CH"});
      await trainer.route("**/*",r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
      await login(trainer,trainerEmail);
      const account=(await(await trainer.request.get(base+"/api/auth/session")).json()).user;
      assert.equal(account.activeTenantId,tenantId);assert(account.activeMembershipId);
      assert(!account.permissionKeys.some((key:string)=>key.startsWith("finance.")||key==="teams.budget.view"));
      const teamBudgetUrl=base+"/dashboard/mein-programm?ansicht=liste&teambudget="+seasonId(0);
      const own=trainer.getByTestId("own-team-budget");
      await trainer.goto(teamBudgetUrl,{waitUntil:"commit"});
      await trainer.getByTestId("mein-programm-workspace").waitFor();
      assert.equal(await own.count(),0,"Normal trainer rights must not expose funding");
      assert.equal(new URL(trainer.url()).pathname,"/dashboard/mein-programm");
      await db.rolePermission.create({data:{roleId:role.id,permissionId:permission.id}});
      await trainer.reload({waitUntil:"commit"});
      await own.getByText("Saisonbudget",{exact:true}).waitFor();
      assert.equal(new URL(trainer.url()).pathname,"/dashboard/mein-programm");
      assert.equal(await own.getByRole("option").count(),1);
      assert.equal(await own.locator("input[name=ansicht]").inputValue(),"liste");
      assert((await own.innerText()).includes("250"));assert((await own.innerText()).includes("150"));
      assert(!(await own.innerText()).includes("Synthetic Funding Team 01"));
      for(const width of [320,360,390,430,1280,1440,1920,3440]){await fit(trainer,width);if(width!==320&&width!==3440)await screenshot(trainer,"trainer-"+width);}
      await trainer.goto(base+"/dashboard/mein-programm?ansicht=liste&teambudget="+seasonId(1),{waitUntil:"commit"});
      await trainer.getByTestId("mein-programm-workspace").waitFor();
      assert.equal(await own.getByText("Saisonbudget",{exact:true}).count(),0);
      // Denied club Finance may redirect after streaming; wait for the actual denied destination.
      await trainer.goto(base+route,{waitUntil:"commit"});
      await trainer.waitForURL(url=>url.pathname==="/dashboard");
      await trainer.waitForLoadState("domcontentloaded");
      assert.equal(await trainer.getByRole("region",{name:"Saisonbudgets planen"}).count(),0);
      await db.userPermissionOverride.create({data:{tenantId,userId:trainerId,permissionId:permission.id,effect:"DENY"}});
      await trainer.goto(teamBudgetUrl,{waitUntil:"commit"});await trainer.getByTestId("mein-programm-workspace").waitFor();assert.equal(await own.count(),0);
      await trainer.close();
      console.log("Signed-in finance review, keyboard switches, persisted funding/attribution, unchanged actuals, exact trainer scope and live denial PASS.");
    }
  }finally{
    const result={mode,scope,revision:process.env.SCE_FUNDING_QA_REVISION,dataset:{teams:40,accounts:20,commitments:1,stockArticles:100},observations,interactions,note:scope==="material"?"Local Chromium direct isolated procurement/material; same material selectors, visits and thresholds, 320px under phone throttling. Not hosted/field or final acceptance.":"Local Chromium, paired original request-interception uncached and separate cache-enabled repeat visits (reject-only loopback proxy, static cache hit evidence; material follows funding in each same context), phone 4x CPU 150ms Fast 4G, no hosted/field INP or cold server claims."};
    writeFileSync(output+"/measurements.json",JSON.stringify(result,null,2));console.log("SCE_FUNDING_QA_PERFORMANCE",JSON.stringify({...result,observations:observations.map(value=>{const {waterfall,paintTrace,...compact}=value as Record<string,unknown>;void waterfall;void paintTrace;return compact;})}));
    for(const entry of observations as Array<{cacheMode:string;scenario:string;width:number;visit:number;waterfall:unknown}>)if(entry.visit===1)console.log("SCE_FUNDING_WATERFALL",JSON.stringify(entry));
    try{await browser?.close();}finally{await new Promise<void>((resolve,reject)=>proxy.close(error=>error?reject(error):resolve()));}
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{await db.$disconnect();await pool.end();});
