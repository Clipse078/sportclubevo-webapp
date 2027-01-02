// Same guarded synthetic fixture, selectors and conditions on the exact STAGE
// baseline and candidate. This is a lab, not real-user task-time or field INP.
import { SEARCH_PHASE_PROBE, searchMetricDelta } from "./navigation-search-phase-probe.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { chromium, type BrowserContext, type CDPSession, type Locator, type Page } from "playwright";
import { assertSafeVerificationDatabase, assertVerificationMutationAuthorized } from "@/lib/test/safe-verification-database";
import { SCE_DS2_07G_VERIFICATION_TENANT_ID as tenantId, SCE_DS2_07G_VERIFICATION_PERSONA_EMAIL as email } from "@/lib/design-system/sce-ds2-07g-verification-fixture-constants";

// Privacy-safe lab attribution: no text content, URLs, query strings or identifiers.
// Do not alter sampling, selectors, waits or comparator thresholds.
type LcpAttribution={tag:string|null;size:number;renderTime:number;loadTime:number;inMain:boolean;inHeader:boolean};
const base="http://127.0.0.1:3000";
const mode=process.env.SCE_NAV_LAB_MODE;
const expectedSha=process.env.SCE_NAV_LAB_SHA;
const password=process.env.SCE_DS2_07G_VERIFICATION_PERSONA_PASSWORD;
assert((mode==="candidate"||mode==="baseline")&&password&&expectedSha&&/^[a-f0-9]{40}$/.test(expectedSha));
assert.equal(execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim(),expectedSha);
assert(process.env.CI==="true"&&process.env.APP_ENV==="local");
assertVerificationMutationAuthorized();
const url=assertSafeVerificationDatabase();
assert(new URL(url).hostname==="127.0.0.1"&&process.env.DATABASE_URL===url&&process.env.DIRECT_URL===url);
const widths=[1440,3440,390,320];
const output=".tmp/adaptive-navigation-paired";
type ShiftSource={tag:string|null;region:string;previous:{x:number;y:number;width:number;height:number};current:{x:number;y:number;width:number;height:number}};
type ShiftTrace={at:number;value:number;sources:ShiftSource[]};
type PaintTrace={shifts:ShiftTrace[];responseEnd:number;fcp:number|null;domContentLoaded:number;styles:{path:string;bytes:number;start:number;end:number;renderBlocking:string|null}[]};
type Entry={width:number;cache:"fresh-browser"|"uncached"|"warm-cache";visit:number;lcp:number|null;cls:number|null;ttfb:number;usefulMs:number;transfer:number;cachedStatic:number;lcpAttribution:LcpAttribution|null;paintTrace:PaintTrace;staticWaterfall:{path:string;kind:string;bytes:number;start:number;end:number}[]};
type Interaction={width:number;action:string;sample:number;elapsedMs:number;focusReturned?:boolean};
const entries:Entry[]=[];
const actions:Interaction[]=[];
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
async function main(){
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
    assert.equal((await probe.goto("http://sce-nav-egress-check.invalid/",{waitUntil:"commit"}))?.status(),403);
    assert(blockedHttp>beforeHttp);
    const beforeConnect=blockedConnect;
    await assert.rejects(()=>probe.goto("https://sce-nav-egress-check.invalid/",{waitUntil:"commit"}));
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
    for(const width of widths)for(const cache of ["fresh-browser","uncached","warm-cache"] as const)for(const freshVisit of cache==="fresh-browser"?[0,1,2,3,4]:[-1]){
      const ctx:BrowserContext=await browser.newContext({viewport:{width,height:900},locale:"de-CH",timezoneId:"Europe/Zurich",colorScheme:"light",storageState:cookieState});
      const page:Page=await ctx.newPage();page.setDefaultTimeout(30000);
      const errors:string[]=[];page.on("pageerror",e=>errors.push(e.message));
      if(cache==="uncached")await page.route("**/*",r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
      await page.addInitScript({content: String.raw`(() => {
        const w=window;
        w.qaLcp=0;w.qaCls=0;w.qaShifts=[];
        new PerformanceObserver(list=>{
          const last=list.getEntries().at(-1);
          if(!last)return;
          w.qaLcp=last.startTime;
          const el=last.element;
          w.qaLcpAttribution={tag:el?.tagName??null,size:last.size,renderTime:last.renderTime,loadTime:last.loadTime,inMain:!!el?.closest("main"),inHeader:!!el?.closest("header")};
        }).observe({type:"largest-contentful-paint",buffered:true});
        new PerformanceObserver(list=>{for(const raw of list.getEntries()){
          const e=raw;
          if(e.hadRecentInput)continue;
          w.qaCls=(w.qaCls??0)+(e.value??0);
          if((w.qaShifts?.length??0)<12){
            const rect=(r)=>({x:Math.round(r.x),y:Math.round(r.y),width:Math.round(r.width),height:Math.round(r.height)});
            w.qaShifts?.push({at:Math.round(e.startTime),value:e.value??0,sources:(e.sources??[]).slice(0,5).map(source=>{
              const el=source.node instanceof Element?source.node:source.node?.parentElement;
              const region=el?.closest("[data-testid='personal-dashboard-workspace']")?"workspace":el?.closest("[data-testid='personal-dashboard-command-center-loading']")?"workspace-loading":el?.closest("[data-testid='personal-dashboard-greeting-loading']")?"greeting-loading":el?.closest("header")?"header":el?.closest("main")?"main":"shell";
              return {tag:el?.tagName??null,region,previous:rect(source.previousRect),current:rect(source.currentRect)};
            })});
          }
        }}).observe({type:"layout-shift",buffered:true});
      })();`});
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
          const response=await page.goto(base+"/dashboard",{waitUntil:"domcontentloaded"});
          assert(response?.ok());assert.equal(new URL(page.url()).pathname,"/dashboard");
          await page.getByText("Mein Tag",{exact:true}).first().waitFor();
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
            const paintTrace={shifts:w.qaShifts??[],responseEnd:Math.round(nav.responseEnd),fcp:performance.getEntriesByName("first-contentful-paint")[0]?.startTime??null,domContentLoaded:Math.round(nav.domContentLoadedEventEnd),styles};
            const staticWaterfall=resources.filter(r=>{const url=new URL(r.name);return url.origin===location.origin&&(url.pathname.startsWith("/_next/static/")||url.pathname.startsWith("/sce-styles/"))&&r.transferSize>0;}).map(r=>({path:new URL(r.name).pathname,kind:r.initiatorType,bytes:r.transferSize,start:Math.round(r.startTime),end:Math.round(r.responseEnd)})).sort((a,b)=>b.bytes-a.bytes).slice(0,20);
            return {lcp:w.qaLcp||null,lcpAttribution:w.qaLcpAttribution??null,cls:w.qaCls??null,ttfb:nav.responseStart,
              transfer:nav.transferSize+resources.reduce((n,r)=>n+r.transferSize,0),
              cachedStatic:resources.filter(r=>new URL(r.name).pathname.startsWith("/_next/static/")&&r.transferSize===0&&r.decodedBodySize>0).length,
              overflow:document.documentElement.scrollWidth>innerWidth+1,staticWaterfall,paintTrace};
          });
          assert(!m.overflow&&m.lcp!==null&&m.cls!==null,"Missing valid document metric or horizontal overflow");
          entries.push({width,cache,visit,usefulMs,lcp:m.lcp,cls:m.cls,ttfb:m.ttfb,transfer:m.transfer,cachedStatic:m.cachedStatic,lcpAttribution:m.lcpAttribution,staticWaterfall:m.staticWaterfall,paintTrace:m.paintTrace});
        }
        if(cache==="warm-cache"){
          const trigger=page.getByRole("button",{name:"Verein durchsuchen",exact:true});
          const dialog=page.getByRole("dialog",{name:"Verein durchsuchen",exact:true});
          const input=dialog.getByRole("combobox",{name:"Verein durchsuchen",exact:true});
          const mobile=width<768;
          const field=page.locator(".sce-header-search").getByRole("combobox",{name:"Verein durchsuchen",exact:true});
          const inline=!mobile && await field.isVisible();
          const list=page.getByRole("listbox",{name:"Suchergebnisse",exact:true});
          const searchControl=inline?field:trigger;
          const openSearch=async()=>{await searchControl.click();await (inline?list:input).waitFor();};
          const closeSearch=async()=>{await page.keyboard.press("Escape");await (inline?list:dialog).waitFor({state:"hidden"});};
          if(mode==="candidate"&&!mobile)assert(inline,"Candidate desktop search must expose inline input");
          // The STAGE baseline may already contain the earlier adaptive navigation.
          // Select its real visible control, not a revision-specific guessed label.
          // The candidate still must expose the approved Mehr/Navigation semantics.
          const adaptiveMore:Locator=page.getByRole("button",{name:"Mehr",exact:true});
          const legacyMore:Locator=page.getByRole("button",{name:"Weitere Navigation",exact:true});
          const adaptive:boolean=mode==="candidate" || (mobile && await adaptiveMore.count()===1);
          const more:Locator=adaptive?adaptiveMore:legacyMore;
          const drawer=adaptive?page.getByRole("region",{name:"Navigation",exact:true}):page.getByTestId("global-nav-drawer");
          if(mobile){await more.waitFor();assert.equal(await more.count(),1,"Exactly one mobile More control required");}
          // Warm once, separately recorded in the existing candidate functional
          // lab. Exactly 30 common-path repetitions follow in each revision.
          await openSearch();await closeSearch();
          if(mobile){await more.click();await drawer.waitFor();await page.keyboard.press("Escape");await drawer.waitFor({state:"hidden"});}
          for(let sample=1;sample<=30;sample++){
            if(mobile){
              let start=performance.now();await more.click();await drawer.waitFor();
              actions.push({width,action:"More open",sample,elapsedMs:performance.now()-start});
              start=performance.now();await page.keyboard.press("Escape");await drawer.waitFor({state:"hidden"});
              const focusReturned=await more.evaluate(el=>el===document.activeElement);
              actions.push({width,action:"More close",sample,elapsedMs:performance.now()-start,focusReturned});
              if(mode==="candidate")assert(focusReturned,"Candidate must restore More focus");
            }
            let start=performance.now();await openSearch();
            await page.waitForFunction(()=>document.activeElement?.getAttribute("role")==="combobox");
            actions.push({width,action:"search open",sample,elapsedMs:performance.now()-start});
            start=performance.now();await closeSearch();
            // Measure visible closure in both revisions; separately document
            // focus success, and fail the candidate if focus does not return.
            const focusReturned=await searchControl.evaluate(el=>el===document.activeElement);
            actions.push({width,action:"search close",sample,elapsedMs:performance.now()-start,focusReturned});
            if(mode==="candidate")assert(focusReturned,"Candidate must restore search focus");
          }
          // Separate non-scoring phone diagnostics after all 30 repetitions.
          // Attribute time to native top-layer operations vs automation/input
          // delivery and frame scheduling, without changing any measured sample.
          if(mobile){
            let metrics:CDPSession|undefined;
            const rendererWork:{action:"open"|"close";sample:number;delta:ReturnType<typeof searchMetricDelta>}[]=[];
            try{
              // Attach only after scored repetitions. All renderer counters are
              // diagnostic and include automation/frame work within each interval.
              try{
                metrics=await ctx.newCDPSession(page);
                await metrics.send("Performance.enable");
              }catch{
                console.warn("SCE_NAV_SEARCH_RENDERER_UNAVAILABLE",JSON.stringify({sha:expectedSha,mode,width,nonScoring:true}));
                await metrics?.detach().catch(()=>{});
                metrics=undefined;
              }
              const readMetrics=async()=>metrics
                ? await metrics.send("Performance.getMetrics").then(result=>result.metrics).catch(()=>null)
                : null;
              // The mobile dialog can be hidden or not mounted between opens
              // on either revision. Start the extra diagnostic on the same
              // proven accessible open surface as the scored samples.
              await openSearch();
              // Pass self-contained browser JavaScript. tsx may inject
              // __name into nested named callbacks serialized by Playwright.
              await page.evaluate(SEARCH_PHASE_PROBE);
              try{
                await closeSearch();
                await page.waitForTimeout(50);
                for(let diagnostic=0;diagnostic<5;diagnostic++){
                  const beforeOpen=await readMetrics();
                  await openSearch();
                  const afterOpen=await readMetrics();
                  await closeSearch();
                  const afterClose=await readMetrics();
                  if(beforeOpen&&afterOpen)rendererWork.push({action:"open",sample:diagnostic,delta:searchMetricDelta(beforeOpen,afterOpen)});
                  if(afterOpen&&afterClose)rendererWork.push({action:"close",sample:diagnostic,delta:searchMetricDelta(afterOpen,afterClose)});
                  await page.waitForTimeout(50);
                }
              }finally{
                const phases=await page.evaluate(()=>{
                  const w=window as Window&{sceSearchPhaseCleanup?:()=>unknown},data=w.sceSearchPhaseCleanup?.();
                  delete w.sceSearchPhaseCleanup;return data;
                });
                console.log("SCE_NAV_SEARCH_PHASES",JSON.stringify({sha:expectedSha,mode,width,phases,rendererWork,nonScoring:true}));
              }
            }catch(error){
              console.warn("SCE_NAV_SEARCH_PHASES_UNAVAILABLE",JSON.stringify({sha:expectedSha,mode,width,reason:error instanceof Error?error.name:"Unknown",diagnosticCode:error instanceof Error&&error.message.includes("SEARCH_PHASE_NATIVE_DIALOG_NOT_FOUND")?"native-dialog-not-found":error instanceof Error&&error.message.includes("__name")?"transpiler-helper":"probe-execution",nonScoring:true}));
            }finally{await metrics?.detach().catch(()=>{});}
          }
        }
        assert.deepEqual(errors,[],"Browser errors in paired measurement");
      }finally{await ctx.close();}
    }
    assert.equal(entries.length,widths.length*(5+2*6));
    assert.equal(actions.length,12*30);
    const result={sha:expectedSha,mode,entries,actions,conditions:"Exact authenticated disposable fixture, Chromium; one authentic session per revision, rechecked in every isolated context; five fresh browser contexts, uncached repeats (interception), and genuine warm-cache repeats, 320/390 4x CPU 150ms Fast4G, desktop unthrottled. Not cold server, field INP, or real-user tasks."};
    writeFileSync(output+"/lab.json",JSON.stringify(result,null,2)+"\n");
    // Keep the exact p75 mobile critical path accessible in CI logs as well as the ZIP.
    // This does not change the measurements, samples or comparison thresholds.
    for(const width of [390,320]){
      const samples=entries.filter(entry=>entry.width===width&&entry.cache==="uncached"&&entry.visit>0);
      assert.equal(samples.length,5,"Expected five mobile uncached repeat samples");
      samples.sort((a,b)=>{
        assert(a.lcp!==null&&b.lcp!==null,"Every repeat must have a valid LCP");
        return a.lcp-b.lcp;
      });
      const sample=samples[Math.ceil(samples.length*.75)-1];
      if(sample)console.log("SCE_NAV_MOBILE_PAINT_TRACE",JSON.stringify({sha:expectedSha,mode,width,visit:sample.visit,lcp:sample.lcp,lcpAttribution:sample.lcpAttribution,paintTrace:sample.paintTrace,staticWaterfall:sample.staticWaterfall}));
    }
    console.log("SCE_NAV_PAIRED_LAB",JSON.stringify({...result,entries:entries.map(({staticWaterfall,paintTrace,...entry})=>{void staticWaterfall;void paintTrace;return entry;})}));
    // One separate, non-scoring navigation per revision, after every mandatory
    // sample. Determine whether Fizz's hidden streamed segments/paint batching
    // or CSS/font/layout work is delaying the largest visible dashboard text.
    // Only numeric timings, aggregate marker counts and fixed landmark categories are exported.
    try {
      const diagnosticContext = await browser.newContext({viewport:{width:390,height:900},locale:"de-CH",timezoneId:"Europe/Zurich",colorScheme:"light",storageState:cookieState});
    try {
      const diagnosticPage=await diagnosticContext.newPage();
      await diagnosticPage.route("**/*",r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
      const cdp=await diagnosticContext.newCDPSession(diagnosticPage);
      await cdp.send("Emulation.setCPUThrottlingRate",{rate:4});
      await cdp.send("Network.enable");
      await cdp.send("Network.emulateNetworkConditions",{offline:false,latency:150,downloadThroughput:1600000/8,uploadThroughput:750000/8});
      await verifySession(diagnosticPage);
      // Plain browser JS avoids transpiler-injected helpers in serialized callbacks.
      await diagnosticPage.addInitScript({content: String.raw`
        const timeline={initialized:false,observerReady:false,errors:[],firstFallback:null,firstVisibleFallback:null,fallbackCleared:null,firstWorkspaceDOM:null,firstUnhiddenWorkspace:null,firstUnhiddenFrame:null,firstGreetingDOM:null,firstUnhiddenGreeting:null,fonts:[],longTasks:[],frames:[],layoutShifts:[]};
        window.scePaintTimeline=timeline;
        const now=()=>Math.round(performance.now());
        const fallbackSelector='[data-testid="sce-module-route-loading-dashboard"],[data-testid="sce-module-route-loading-neutral"],[data-testid="personal-dashboard-section-pending-workspace"]';
        const record=()=>{
          const fallback=document.querySelector(fallbackSelector);
          const workspace=document.querySelector('[data-testid="personal-dashboard-workspace"]');
          const greeting=document.querySelector('[data-testid="personal-dashboard-greeting"]');
          if(fallback&&timeline.firstFallback===null)timeline.firstFallback=now();
          if(fallback&&!fallback.closest("[hidden]")&&timeline.firstVisibleFallback===null)timeline.firstVisibleFallback=now();
          if(!fallback&&timeline.firstFallback!==null&&timeline.fallbackCleared===null)timeline.fallbackCleared=now();
          if(greeting&&timeline.firstGreetingDOM===null)timeline.firstGreetingDOM=now();
          if(greeting&&!greeting.closest("[hidden]")&&timeline.firstUnhiddenGreeting===null)timeline.firstUnhiddenGreeting=now();
          if(workspace&&timeline.firstWorkspaceDOM===null)timeline.firstWorkspaceDOM=now();
          if(workspace&&!workspace.closest("[hidden]")&&timeline.firstUnhiddenWorkspace===null){
            timeline.firstUnhiddenWorkspace=now();
            requestAnimationFrame(()=>{timeline.firstUnhiddenFrame=now();});
          }
        };
        try{
        new MutationObserver(record).observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:["hidden"]});
        timeline.observerReady=true;
        record();
        document.addEventListener("DOMContentLoaded",record,{once:true});
        window.addEventListener("load",record,{once:true});
        if(document.fonts)for(const event of ["loading","loadingdone","loadingerror"])document.fonts.addEventListener(event,()=>{timeline.fonts.push({event,time:now()});});
        if(PerformanceObserver.supportedEntryTypes.includes("longtask")){
          new PerformanceObserver(list=>{for(const e of list.getEntries())if(timeline.longTasks.length<50)timeline.longTasks.push({start:Math.round(e.startTime),duration:Math.round(e.duration)});}).observe({type:"longtask",buffered:true});
        }
        if(PerformanceObserver.supportedEntryTypes.includes("layout-shift")){
          const landmarks=[
            ["greeting",'[data-testid="personal-dashboard-greeting"]'],
            ["programme",'[data-testid="personal-dashboard-programme-section"]'],
            ["tasks",'[data-testid="personal-dashboard-tasks-section"]'],
            ["attention",'[data-testid="personal-dashboard-attention-section"]'],
            ["workspace",'[data-testid="personal-dashboard-workspace"]'],
            ["shell",'[data-sce-shell-loading]'],
            ["main","main"],["header","header"],["navigation","nav"],
          ];
          const geometry=rect=>rect?{x:Math.round(rect.x),y:Math.round(rect.y),w:Math.round(rect.width),h:Math.round(rect.height)}:null;
          new PerformanceObserver(list=>{for(const entry of list.getEntries()){
            if(entry.hadRecentInput||timeline.layoutShifts.length>=25)continue;
            const sources=(entry.sources??[]).slice(0,5).map(source=>{
              const node=source.node instanceof Element?source.node:source.node?.parentElement;
              const landmark=landmarks.find(([,selector])=>node?.closest(selector))?.[0]??"other";
              return {landmark,previous:geometry(source.previousRect),current:geometry(source.currentRect)};
            });
            timeline.layoutShifts.push({time:Math.round(entry.startTime),value:entry.value,sources});
          }}).observe({type:"layout-shift",buffered:true});
        }
        if(PerformanceObserver.supportedEntryTypes.includes("long-animation-frame")){
          new PerformanceObserver(list=>{for(const raw of list.getEntries()){
            const e=raw;
            if(timeline.frames.length<50)timeline.frames.push({start:Math.round(e.startTime),duration:Math.round(e.duration),renderStart:Math.round(e.renderStart),styleAndLayoutStart:Math.round(e.styleAndLayoutStart),blockingDuration:Math.round(e.blockingDuration)});
          }}).observe({type:"long-animation-frame",buffered:true});
        }
        timeline.initialized=true;
        }catch(e){timeline.errors.push(e instanceof Error?e.name:"Unknown");}
      `});
      const diagnosticResponse=await diagnosticPage.goto(base+"/dashboard",{waitUntil:"domcontentloaded"});
      assert(diagnosticResponse!==null,"Diagnostic document response is required");
      assert(diagnosticResponse.ok()&&new URL(diagnosticPage.url()).pathname==="/dashboard");
      await diagnosticPage.getByText("Mein Tag",{exact:true}).first().waitFor();
      await diagnosticPage.waitForLoadState("load");
      await diagnosticPage.waitForTimeout(500);
      // This body belongs only to the authenticated synthetic loopback fixture;
      // do not log, persist, or export it or any embedded identifiers.
      const html=await diagnosticResponse.text();
      const markerCounts={pending:(html.match(/<!--\$\?-->/g)??[]).length,hiddenSegments:(html.match(/id="S:[^"]+"/g)??[]).length,revealCalls:(html.match(/\$RC\(/g)??[]).length,hasBatchedReveal:html.includes("$RV")};
      const paint=await diagnosticPage.evaluate(()=>{
        const nav=performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
        return {responseEnd:Math.round(nav.responseEnd),firstContentfulPaint:performance.getEntriesByName("first-contentful-paint")[0]?.startTime??null,domContentLoaded:Math.round(nav.domContentLoadedEventEnd),timeline:(window as Window&{scePaintTimeline?:unknown}).scePaintTimeline,workspacePresent:Boolean(document.querySelector('[data-testid="personal-dashboard-workspace"]')),greetingPresent:Boolean(document.querySelector('[data-testid="personal-dashboard-greeting"]'))};
      });
      console.log("SCE_NAV_STREAMING_DIAGNOSTIC",JSON.stringify({sha:expectedSha,mode,width:390,markerCounts,...paint,nonScoring:true}));
      await cdp.detach();
    } finally { await diagnosticContext.close(); }
    } catch(error) {
      console.warn("SCE_NAV_STREAMING_DIAGNOSTIC_UNAVAILABLE",JSON.stringify({sha:expectedSha,mode,reason:error instanceof Error?error.name:"Unknown",nonScoring:true}));
    }
  }finally{await browser?.close();await new Promise<void>((resolve,reject)=>proxy.close(err=>err?reject(err):resolve()));}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
