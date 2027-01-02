// Same guarded synthetic fixture, selectors and conditions on the exact STAGE
// baseline and candidate. This is a lab, not real-user task-time or field INP.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { chromium, type BrowserContext, type Page } from "playwright";
import { assertSafeVerificationDatabase, assertVerificationMutationAuthorized } from "@/lib/test/safe-verification-database";
import { SCE_DS2_07G_VERIFICATION_TENANT_ID as tenantId } from "@/lib/design-system/sce-ds2-07g-verification-fixture-constants";
import {PrismaClient} from "@prisma/client";
import {PrismaPg} from "@prisma/adapter-pg";
import {Pool} from "pg";
import {hashPassword} from "@/lib/auth/password";

// Privacy-safe attribution: no document names, query strings or fixture identifiers.
type LcpAttribution={tag:string|null;size:number;renderTime:number;loadTime:number;inMain:boolean;inHeader:boolean;surface:string|null};
type ShiftTrace={at:number;score:number;surfaces:{tag:string|null;surface:string|null;from:{x:number;y:number;width:number;height:number};to:{x:number;y:number;width:number;height:number}}[]};
const base="http://127.0.0.1:3000";
const route="/dashboard/workspace";
const reader="knowledge-lab-reader", email=reader+"@example.test";
const folderId="knowledge-lab-folder", hiddenFolder="knowledge-lab-hidden";
const sampleName="Workspace needle", otherName="Workspace sample 01";
const mode=process.env.SCE_WORKSPACE_LAB_MODE;
const expectedSha=process.env.SCE_WORKSPACE_LAB_SHA;
const password=process.env.SCE_DS2_07G_VERIFICATION_PERSONA_PASSWORD;
assert((mode==="candidate"||mode==="baseline")&&password&&expectedSha&&/^[a-f0-9]{40}$/.test(expectedSha));
assert.equal(execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim(),expectedSha);
assert(process.env.CI==="true"&&process.env.APP_ENV==="local");
assertVerificationMutationAuthorized();
const url=assertSafeVerificationDatabase();
assert(new URL(url).hostname==="127.0.0.1"&&process.env.DATABASE_URL===url&&process.env.DIRECT_URL===url);
const widths=[1440,390,320];
const output=".tmp/workspace-paired";
type PaintTrace={responseEnd:number;fcp:number|null;domContentLoaded:number;shifts:ShiftTrace[];styles:{path:string;bytes:number;start:number;end:number;renderBlocking:string|null}[]};
type Entry={width:number;cache:"fresh-browser"|"uncached"|"warm-cache";visit:number;lcp:number|null;cls:number|null;ttfb:number;usefulMs:number;transfer:number;cachedStatic:number;lcpAttribution:LcpAttribution|null;paintTrace:PaintTrace;staticWaterfall:{path:string;kind:string;bytes:number;start:number;end:number}[]};
type Interaction={width:number;action:string;sample:number;elapsedMs:number};
const entries:Entry[]=[];
const actions:Interaction[]=[];
type PageAudit={width:number;mode:"single"|"paged";authorizedCount:number;pageSizes:number[];transitions:number[]};
const pageAudits:PageAudit[]=[];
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
  // Exactly the same guarded 50-row authorized folder and denied control for both revisions.
  const pool=new Pool({connectionString:url});
  const db=new PrismaClient({adapter:new PrismaPg(pool)});
  try {
    const role=await db.role.create({data:{key:"knowledge-lab-reader-role",name:"Synthetic workspace lab viewer",scope:"TENANT",tenantId}});
    const permission=await db.permission.findUniqueOrThrow({where:{key:"workspace.view"}});
    await db.rolePermission.create({data:{roleId:role.id,permissionId:permission.id}});
    await db.user.create({data:{id:reader,email,firstName:"Synthetic",lastName:"Workspace Lab",passwordHash:await hashPassword(password!),tenantId}});
    await db.tenantMembership.create({data:{tenantId,userId:reader,isActive:true}});
    await db.userRole.create({data:{tenantId,userId:reader,roleId:role.id}});
    await db.person.create({data:{id:reader+"-person",tenantId,userId:reader,firstName:"Synthetic",lastName:"Workspace Lab"}});
    await db.workspaceFolder.createMany({data:[
      {id:folderId,tenantId,name:"Synthetic lab folder",accessInheritanceMode:"EXPLICIT"},
      {id:hiddenFolder,tenantId,name:"Synthetic hidden lab folder",accessInheritanceMode:"EXPLICIT"}
    ]});
    await db.workspaceAccessGrant.create({data:{tenantId,folderId,resourceType:"FOLDER",subjectType:"PERSON",personId:reader+"-person",accessLevel:"VIEW"}});
    for(let i=0;i<51;i++){
      const id="knowledge-lab-file-"+i;
      const name=i===50?"Workspace needle hidden":i===0?sampleName:"Workspace sample "+String(i).padStart(2,"0");
      await db.workspaceDocument.create({data:{id,tenantId,name,folderId:i===50?hiddenFolder:folderId}});
      const version=await db.workspaceDocumentVersion.create({data:{tenantId,documentId:id,versionNumber:1,filename:name+".pdf",mimeType:"application/pdf",sizeBytes:100,storageKey:"synthetic-fixture/"+id}});
      await db.workspaceDocument.update({where:{id},data:{currentVersionId:version.id}});
    }
  }finally{await db.$disconnect();await pool.end();}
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
    assert.equal((await probe.goto("http://sce-workspace-egress-check.invalid/",{waitUntil:"commit"}))?.status(),403);
    assert(blockedHttp>beforeHttp);
    const beforeConnect=blockedConnect;
    await assert.rejects(()=>probe.goto("https://sce-workspace-egress-check.invalid/",{waitUntil:"commit"}));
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
      await page.addInitScript(()=>{
        const w=window as Window&{qaLcp?:number;qaLcpAttribution?:LcpAttribution;qaCls?:number;qaShifts?:ShiftTrace[]};
        w.qaLcp=0;w.qaCls=0;w.qaShifts=[];
        const surfaces=[
          ['[data-testid="workspace-folder-read-only"]',"folder-read-only"],
          ['[aria-label="Workspace-Aktionen"]',"command-bar"],
          ['[data-testid="workspace-document-pagination"]',"pagination"],
          ['[role="grid"]',"document-grid"],
          ['[data-testid="workspace-global-search-form"]',"global-search"],
          ['[data-testid="workspace-three-pane-layout"]',"folder-layout"],
          ['[data-sce-workspace-chrome]',"workspace-chrome"],
          ['header',"shell-header"],
        ] as const;
        new PerformanceObserver(list=>{
          const last=list.getEntries().at(-1) as LargestContentfulPaint|undefined;
          if(!last)return;
          w.qaLcp=last.startTime;
          const el=last.element;
          w.qaLcpAttribution={tag:el?.tagName??null,size:last.size,renderTime:last.renderTime,loadTime:last.loadTime,inMain:!!el?.closest("main"),inHeader:!!el?.closest("header"),surface:surfaces.find(([selector])=>el?.closest(selector))?.[1]??null};
        }).observe({type:"largest-contentful-paint",buffered:true});
        new PerformanceObserver(list=>{for(const raw of list.getEntries()){
          const e=raw as PerformanceEntry&{hadRecentInput?:boolean;value?:number;sources?:{node?:Node|null;previousRect:DOMRectReadOnly;currentRect:DOMRectReadOnly}[]};
          if(e.hadRecentInput)continue;
          w.qaCls=(w.qaCls??0)+(e.value??0);
          if((w.qaShifts?.length??0)<12){
            w.qaShifts?.push({at:Math.round(e.startTime),score:e.value??0,surfaces:(e.sources??[]).map(source=>{
              const el=source.node instanceof Element?source.node:source.node?.parentElement;
              return {tag:el?.tagName??null,surface:surfaces.find(([selector])=>el?.closest(selector))?.[1]??null,from:{x:Math.round(source.previousRect.x),y:Math.round(source.previousRect.y),width:Math.round(source.previousRect.width),height:Math.round(source.previousRect.height)},to:{x:Math.round(source.currentRect.x),y:Math.round(source.currentRect.y),width:Math.round(source.currentRect.width),height:Math.round(source.currentRect.height)}};
            })});
          }
        }}).observe({type:"layout-shift",buffered:true});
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
          const response=await page.goto(base+route+"?folder="+folderId,{waitUntil:"domcontentloaded"});
          assert(response?.ok());assert.equal(new URL(page.url()).pathname,route);
          await page.getByRole("searchbox",{name:"Dateien in diesem Ordner suchen",exact:true}).waitFor();
          await page.getByText(sampleName,{exact:true}).waitFor();
          assert.equal(await page.getByText("Workspace needle hidden",{exact:true}).count(),0);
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
            const paintTrace={responseEnd:Math.round(nav.responseEnd),fcp:performance.getEntriesByName("first-contentful-paint")[0]?.startTime??null,domContentLoaded:Math.round(nav.domContentLoadedEventEnd),shifts:w.qaShifts??[],styles};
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
          const local=page.getByRole("searchbox",{name:"Dateien in diesem Ordner suchen",exact:true});
          const other=page.getByText(otherName,{exact:true});
          // Same browser action and visible result in both revisions; no synthetic
          // event dispatch or client bypass. 30 repetitions of filter and clear.
          await local.fill("needle");await other.waitFor({state:"hidden"});
          await local.fill("");await other.waitFor();
          for(let sample=1;sample<=30;sample++){
            let start=performance.now();await local.fill("needle");await other.waitFor({state:"hidden"});
            actions.push({width,action:"local filter",sample,elapsedMs:performance.now()-start});
            assert(await page.getByText(sampleName,{exact:true}).isVisible());
            start=performance.now();await local.fill("");await other.waitFor();
            actions.push({width,action:"local clear",sample,elapsedMs:performance.now()-start});
          }
          // Separate real access/paging proof, after the original 30+30
          // samples. The identical fixture must expose all 50 authorized
          // names, never the hidden sentinel, on both revisions.
          const table=page.getByRole("grid");
          const pager=page.getByTestId("workspace-document-pagination");
          const visibleNames=() => table.locator("tbody tr").evaluateAll(rows=>rows.map(row=>row.querySelector("td:nth-child(2) p")?.textContent?.trim()??""));
          const names:string[]=[];
          const pageSizes:number[]=[];
          const transitions:number[]=[];
          const paged=await pager.count()>0;
          if(paged){
            const next=pager.getByRole("button",{name:"Nächste Dateiseite",exact:true});
            const previous=pager.getByRole("button",{name:"Vorherige Dateiseite",exact:true});
            assert(await previous.isDisabled());
            assert.equal(await table.getAttribute("aria-rowcount"),"51");
            for(const control of [next,previous]){
              const box=await control.boundingBox();
              assert(box&&box.width>=44&&box.height>=44,"Pagination touch target");
            }
            for(const [first,last] of [["Workspace needle","Workspace sample 09"],["Workspace sample 10","Workspace sample 19"],["Workspace sample 20","Workspace sample 29"],["Workspace sample 30","Workspace sample 39"],["Workspace sample 40","Workspace sample 49"]] as const){
              await table.getByText(first,{exact:true}).waitFor();
              await table.getByText(last,{exact:true}).waitFor();
              const current=await visibleNames();
              names.push(...current);pageSizes.push(current.length);
              if(last!=="Workspace sample 49")await next.click();
            }
            assert(await next.isDisabled());
            for (let i = 0; i < 4; i++) await previous.click();
            await table.getByText(sampleName,{exact:true}).waitFor();
            for(let sample=0;sample<15;sample++){
              let start=performance.now();await next.click();await table.getByText("Workspace sample 10",{exact:true}).waitFor();
              transitions.push(performance.now()-start);
              start=performance.now();await previous.click();await table.getByText(sampleName,{exact:true}).waitFor();
              transitions.push(performance.now()-start);
            }
            assert.deepEqual(pageSizes,[10,10,10,10,10]);
          }else{
            const current=await visibleNames();names.push(...current);pageSizes.push(current.length);
          }
          const expected=[sampleName,...Array.from({length:49},(_,i)=>"Workspace sample "+String(i+1).padStart(2,"0"))];
          assert.deepEqual([...names].sort(),[...expected].sort(),"Every authorized fixture file remains reachable exactly once, no hidden file");
          assert.equal(await page.getByText("Workspace needle hidden",{exact:true}).count(),0);
          pageAudits.push({width,mode:paged?"paged":"single",authorizedCount:names.length,pageSizes,transitions});
          // Same actual authorized search form submission and useful results.
          // This crosses the genuine server/auth/tenant path rather than a mocked API.
          for(let sample=1;sample<=5;sample++){
            await page.goto(base+route+"?folder="+folderId,{waitUntil:"domcontentloaded"});
            const global=page.getByRole("searchbox",{name:"Dateien und Ordner suchen",exact:true});
            await global.fill("Workspace needle");
            const start=performance.now();
            await page.getByRole("button",{name:"Suchen",exact:true}).click();
            const results=page.getByTestId("workspace-global-results");
            await results.getByRole("link",{name:sampleName,exact:false}).waitFor();
            actions.push({width,action:"global search result",sample,elapsedMs:performance.now()-start});
            assert.equal(await results.getByRole("link").count(),1);
            assert.equal(await results.getByText("Workspace needle hidden",{exact:true}).count(),0);
          }
        }
        assert.deepEqual(errors,[],"Browser errors in paired measurement");
      }finally{await ctx.close();}
    }
    assert.equal(entries.length,widths.length*(5+2*6));
    assert.equal(actions.length,widths.length*(2*30+5));
    assert.equal(pageAudits.length,widths.length);
    const result={sha:expectedSha,mode,entries,actions,pageAudits,conditions:"Exact authenticated disposable 50-file workspace fixture, Chromium; one authentic session per revision, rechecked in every isolated context; five fresh browser contexts, uncached repeats (interception), and genuine warm-cache repeats, 320/390 4x CPU 150ms Fast4G, desktop unthrottled. Not cold server, field INP, or real-user tasks. Local filter/clear 30 repetitions and five actual global search results per width; separate complete 50-file access audit and 30 actual page transitions where pagination exists."};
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
      if(sample)console.log("SCE_WORKSPACE_MOBILE_PAINT_TRACE",JSON.stringify({sha:expectedSha,mode,width,visit:sample.visit,lcp:sample.lcp,lcpAttribution:sample.lcpAttribution,paintTrace:sample.paintTrace,staticWaterfall:sample.staticWaterfall}));
    }
    console.log("SCE_WORKSPACE_PAIRED_LAB",JSON.stringify({...result,entries:entries.map(({staticWaterfall,paintTrace,...entry})=>{void staticWaterfall;void paintTrace;return entry;})}));
  }finally{await browser?.close();await new Promise<void>((resolve,reject)=>proxy.close(err=>err?reject(err):resolve()));}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
