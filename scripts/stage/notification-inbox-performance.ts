// Comparable isolated authenticated performance lab for the exact STAGE baseline and CR080 candidate.
import assert from "node:assert/strict";
import {mkdirSync,writeFileSync} from "node:fs";
import {spawn, type ChildProcess} from "node:child_process";
import {createConnection} from "node:net";
import {resolve} from "node:path";
import {PrismaClient} from "@prisma/client";
import {PrismaPg} from "@prisma/adapter-pg";
import {Pool} from "pg";
import {chromium,type Browser,type BrowserContext,type Page,type Locator} from "playwright";
import {assertSafeVerificationDatabase,assertVerificationMutationAuthorized} from "@/lib/test/safe-verification-database";
import {hashPassword} from "@/lib/auth/password";
import {SCE_DS2_07G_VERIFICATION_TENANT_ID as tenantId} from "@/lib/design-system/sce-ds2-07g-verification-fixture-constants";

const mode=process.env.SCE_CR080_PERF_MODE;
const password=process.env.SCE_DS2_07G_VERIFICATION_PERSONA_PASSWORD;
assert((mode==="baseline"||mode==="candidate")&&password&&process.env.CI==="true"&&process.env.APP_ENV==="local");
assertVerificationMutationAuthorized();
const url=assertSafeVerificationDatabase();
assert.equal(process.env.DATABASE_URL,url);assert.equal(process.env.DIRECT_URL,url);
const pool=new Pool({connectionString:url}), db=new PrismaClient({adapter:new PrismaPg(pool)});
const base="http://127.0.0.1:3000",path="/dashboard/notifications",id="cr080-performance-reader",email=id+"@example.test";
const itemId="cr080-performance-focus",title="Synthetic measured assignment";
const coldPort=3001,coldBase="http://127.0.0.1:"+coldPort;
type Device={name:string,width:number,height:number,mobile:boolean};
const devices:Device[]=[{name:"desktop",width:1440,height:900,mobile:false},{name:"constrained-phone",width:390,height:844,mobile:true}];
type WebVitals={lcp:number,cls:number,eventDurations:number[]};
type PerfWindow=Window & {__cr080Metrics?:WebVitals};
type Samples=Record<string,number[]>;
const add=(samples:Samples,key:string,value:number)=>{(samples[key]??=[]).push(value);};
function summarize(values:number[]){
  const sorted=[...values].sort((a,b)=>a-b);
  const at=(p:number)=>sorted[Math.max(0,Math.ceil(sorted.length*p)-1)];
  return {n:sorted.length,median:at(.5),p75:at(.75),p95:at(.95),max:sorted.at(-1)};
}
async function seed(){
  const role=await db.role.create({data:{key:"cr080-performance-role",name:"Synthetic notification benchmark reader",scope:"TENANT",tenantId}});
  const permission=await db.permission.findUniqueOrThrow({where:{key:"workspace.view"}});
  await db.rolePermission.create({data:{roleId:role.id,permissionId:permission.id}});
  const taskView=await db.permission.findUniqueOrThrow({where:{key:"tasks.view"}});
  await db.rolePermission.create({data:{roleId:role.id,permissionId:taskView.id}});
  await db.user.create({data:{id,email,firstName:"Synthetic",lastName:"Benchmark",passwordHash:await hashPassword(password!),tenantId}});
  await db.tenantMembership.create({data:{tenantId,userId:id,isActive:true}});
  await db.userRole.create({data:{tenantId,userId:id,roleId:role.id}});
  await db.person.create({data:{id:id+"-person",tenantId,userId:id,firstName:"Synthetic",lastName:"Benchmark"}});
  const taskId="cr080-performance-task";
  await db.task.create({data:{id:taskId,tenantId,title:"Synthetic benchmark task",visibilityScope:"ASSIGNEES_ONLY"}});
  await db.taskAssignee.create({data:{taskId,tenantId,userId:id}});
  const taskRelation={entityType:"TASK" as const,entityId:taskId,...(mode==="candidate"?{taskNoticeTaskId:taskId}:{})};
  const rows=Array.from({length:1000},(_,i)=>({
    id:"cr080-perf-"+String(i).padStart(4,"0"),tenantId,recipientUserId:id,...taskRelation,
    type:i%3===0?"TASK_MENTION" as const:i%3===1?"TASK_ASSIGNED" as const:"TASK_DUE_SOON" as const,
    category:"TASK" as const,title:"Synthetic notification "+i,body:"Synthetic benchmark notification",href:"/dashboard",
    deduplicationKey:"cr080-perf-"+i,createdAt:new Date(Date.UTC(2026,11,1,0,0,i)),
    readAt:i%2===0?new Date(Date.UTC(2026,11,2)):null,
  }));
  await db.notification.createMany({data:[...rows,{id:itemId,tenantId,recipientUserId:id,...taskRelation,type:"TASK_ASSIGNED",category:"TASK",title,body:"Synthetic benchmark focus",href:"/dashboard",deduplicationKey:itemId,createdAt:new Date(Date.UTC(2026,11,3)),readAt:null}]});
  await db.notificationDelivery.createMany({data:[...rows.map(row=>row.id),itemId].map(notificationId=>({tenantId,notificationId,channel:"IN_APP" as const,status:"SENT" as const}))});
}
type SignedInState=Awaited<ReturnType<BrowserContext["storageState"]>>;
let signedInState:SignedInState|undefined;
async function authenticate(browser:Browser){
  const context=await browser.newContext();
  try{
    const page=await context.newPage();
  const csrf=await page.request.get(base+"/api/auth/csrf");assert(csrf.ok());
  const response=await page.request.post(base+"/api/auth/callback/credentials",{form:{csrfToken:(await csrf.json()).csrfToken,email,password:password!,json:"true"}});assert(response.ok(),"Benchmark credentials response "+response.status());
  assert.equal((await (await page.request.get(base+"/api/auth/session")).json())?.user?.email,email);

    signedInState=await context.storageState();
  }finally{await context.close();}
}
async function open(browser:Browser,device:Device):Promise<{context:BrowserContext,page:Page}>{
  assert(signedInState,"Authenticate once before creating isolated benchmark contexts");
  const context=await browser.newContext({storageState:signedInState,viewport:{width:device.width,height:device.height},locale:"de-CH",timezoneId:"Europe/Zurich",hasTouch:device.mobile,isMobile:device.mobile,deviceScaleFactor:device.mobile?2:1});
  const page=await context.newPage();page.setDefaultTimeout(30000);
  // Do not register Playwright routing here: it disables HTTP caching even
  // on repeat visits. The browser-wide dead loopback proxy permits only the
  // isolated fixture origins (see launch below). Each new context is cold.
  await page.addInitScript(()=>{
    const metrics:WebVitals={lcp:0,cls:0,eventDurations:[]};
    (window as PerfWindow).__cr080Metrics=metrics;
    for(const type of ["largest-contentful-paint","layout-shift","event"]){
      try{
        new PerformanceObserver(list=>{
          for(const entry of list.getEntries()){
            if(type==="largest-contentful-paint")metrics.lcp=entry.startTime;
            else if(type==="layout-shift"){
              const shift=entry as PerformanceEntry & {hadRecentInput:boolean;value:number};
              if(!shift.hadRecentInput)metrics.cls+=shift.value;
            }else if((entry as PerformanceEntry & {interactionId?:number}).interactionId)metrics.eventDurations.push(entry.duration);
          }
        }).observe({type,buffered:true,...(type==="event"?{durationThreshold:16}:{})});
      }catch{/* unsupported metric remains explicitly unverified */}
    }
  });
  if(device.mobile){
    const cdp=await context.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions",{offline:false,latency:60,downloadThroughput:200000,uploadThroughput:93750,connectionType:"cellular4g"});
    await cdp.send("Emulation.setCPUThrottlingRate",{rate:4});
  }
  return {context,page};
}
async function ready(page:Page){
  await page.locator("#notification-list").waitFor();
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),"horizontal overflow");
}
async function press(locator:Locator,device:Device){if(device.mobile)await locator.tap();else await locator.click();}
async function filter(page:Page,device:Device,name:string,query:string,samples:Samples,metric="filter-"+query){
  const nav=page.getByRole("navigation",{name:"Benachrichtigungen filtern"});
  const link=nav.getByRole("link",{name,exact:true});
  const start=performance.now();
  await press(link,device);
  await page.waitForURL(href=>href.searchParams.get("view")===query);
  await nav.locator('[aria-current="page"]').filter({hasText:name}).waitFor();
  await ready(page);
  add(samples,metric,performance.now()-start);
}
async function portReady(port:number):Promise<boolean>{
  return new Promise(resolveReady=>{
    const socket=createConnection({host:"127.0.0.1",port});
    const done=(ready:boolean)=>{socket.destroy();resolveReady(ready);};
    socket.setTimeout(250,()=>done(false));
    socket.once("error",()=>done(false));
    socket.once("connect",()=>done(true));
  });
}
async function stopColdServer(child:ChildProcess){
  if(child.exitCode!==null||child.signalCode!==null)return;
  await new Promise<void>(done=>{
    const timer=setTimeout(()=>{child.kill("SIGKILL");done();},3000);
    child.once("exit",()=>{clearTimeout(timer);done();});
    child.kill("SIGTERM");
  });
}
async function navigationMetrics(page:Page,samples:Samples,prefix:string){
  await page.waitForTimeout(600);
  const result=await page.evaluate(()=>{
    const nav=performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
    const resources=performance.getEntriesByType("resource") as PerformanceResourceTiming[];
    return {metrics:(window as PerfWindow).__cr080Metrics,ttfb:nav.responseStart-nav.requestStart,transfer:nav.transferSize+resources.reduce((sum,e)=>sum+e.transferSize,0),requests:1+resources.length,
      networkRequests:Number(nav.transferSize>0)+resources.filter(e=>e.transferSize>0).length,
      resourceCacheHits:resources.filter(e=>e.transferSize===0&&e.decodedBodySize>0).length,
      scriptBytes:resources.filter(e=>e.initiatorType==="script"||e.name.includes(".js?")||e.name.endsWith(".js")).reduce((sum,e)=>sum+e.transferSize,0),
      cssBytes:resources.filter(e=>e.name.includes(".css?")||e.name.endsWith(".css")).reduce((sum,e)=>sum+e.transferSize,0),
      fontBytes:resources.filter(e=>/\.(woff2?|ttf)(\?|$)/.test(e.name)).reduce((sum,e)=>sum+e.transferSize,0),
    };
  });
  if(result.metrics?.lcp)add(samples,prefix+"-lcp",result.metrics.lcp);
  if(result.metrics)add(samples,prefix+"-cls",result.metrics.cls);
  add(samples,prefix+"-ttfb",result.ttfb);add(samples,prefix+"-transfer-bytes",result.transfer);add(samples,prefix+"-requests",result.requests);
  add(samples,prefix+"-network-requests",result.networkRequests);add(samples,prefix+"-resource-cache-hits",result.resourceCacheHits);
  add(samples,prefix+"-script-bytes",result.scriptBytes);add(samples,prefix+"-css-bytes",result.cssBytes);add(samples,prefix+"-font-bytes",result.fontBytes);
}
/** A fresh Node server process with no prior HTTP request. A TCP readiness
 * probe does not warm the auth or inbox route. Existing signed-in cookie is
 * obtained from the warm server on the same loopback host. Not a Vercel cold
 * function or cold PostgreSQL measurement. */
async function coldServerProbe(browser:Browser,device:Device,samples:Samples){
  const {context,page}=await open(browser,device);
  let child:ChildProcess|undefined;
  try{
    assert(!await portReady(coldPort),"Cold probe port already in use");
    const started=performance.now();
    child=spawn(process.execPath,[resolve("node_modules/next/dist/bin/next"),"start","--hostname","127.0.0.1","--port",String(coldPort)],{stdio:"ignore",env:{...process.env,NEXTAUTH_URL:coldBase,APP_BASE_URL:coldBase}});
    let spawnError:Error|undefined;
    child.once("error",error=>{spawnError=error;});
    const limit=Date.now()+30000;
    while(!await portReady(coldPort)){
      if(spawnError)throw spawnError;
      assert(child.exitCode===null&&Date.now()<limit,"Cold server did not become ready");
      await new Promise(done=>setTimeout(done,100));
    }
    add(samples,"cold-server-process-ready",performance.now()-started);
    const navigation=performance.now();
    await page.goto(coldBase+path);await ready(page);
    assert.equal(new URL(page.url()).pathname,path,"Cold server session redirected");
    await page.getByRole("link",{name:title,exact:true}).waitFor();
    add(samples,"cold-server-usable",performance.now()-navigation);
    add(samples,"cold-server-start-to-usable",performance.now()-started);
    await navigationMetrics(page,samples,"cold-server");
  }finally{
    await context.close();
    if(child)await stopColdServer(child);
  }
}
async function runDevice(browser:Browser,device:Device){
  const samples:Samples={};
  for(let i=0;i<5;i++){
    await coldServerProbe(browser,device,samples);
    const {context,page}=await open(browser,device);
    try{
      const start=performance.now();
      await page.goto(base+path);await ready(page);
      add(samples,"cold-browser-usable",performance.now()-start);
      await navigationMetrics(page,samples,"cold-browser");
    }finally{await context.close();}
  }
  const {context,page}=await open(browser,device);
  try{
    await page.goto(base+path);await ready(page);
    let baselineWriteFailures=0;
    for(let i=0;i<30;i++){
      const reopen=performance.now();await page.reload();await ready(page);
      add(samples,"warm-reopen-usable",performance.now()-reopen);
      await navigationMetrics(page,samples,"warm-reopen");
      await filter(page,device,"Ungelesen","unread",samples);
      await filter(page,device,"Alle","all",samples);
      const start=performance.now();
      const response=await page.request.get(base+"/api/notifications/summary?view=badge");assert(response.ok());
      const summary=await response.json();assert.equal(summary.unreadCount,501);
      add(samples,"badge-api-roundtrip",performance.now()-start);
      async function changeRead(read:boolean){
        const from=page.getByRole("button",{name:(read?"Als gelesen · ":"Als ungelesen · ")+title,exact:true});
        const to=page.getByRole("button",{name:(read?"Als ungelesen · ":"Als gelesen · ")+title,exact:true});
        const key=read?"read-save":"unread-save";
        const start=performance.now();
        const uiPromise=to.waitFor({timeout:3000}).then(()=>({ok:true as const,elapsed:performance.now()-start})).catch(error=>({ok:false as const,error,elapsed:performance.now()-start}));
        const responsePromise=page.waitForResponse(response=>response.url().endsWith("/api/notifications/"+itemId+"/read")&&response.request().method()==="PATCH",{timeout:10000}).then(response=>({ok:true as const,response})).catch(error=>({ok:false as const,error}));
        await press(from,device);
        const observed=await responsePromise;
        if(!observed.ok)throw new Error(key+" click did not issue read request: "+String(observed.error));
        const response=observed.response;
        assert(response.ok(),key+" read response status "+response.status()+" "+await response.text());
        add(samples,key+"-api-confirm",performance.now()-start);
        const persisted=await db.notification.findUniqueOrThrow({where:{id:itemId},select:{readAt:true}});
        assert.equal(persisted.readAt!==null,read,key+" persisted state");
        const ui=await uiPromise;
        if(ui.ok){
          add(samples,key,ui.elapsed);
        }else{
          console.log(JSON.stringify({mode,device:device.name,key,error:"Persisted state not reflected in visible control within 3s"}));
          await page.screenshot({path:".tmp/notification-inbox-perf/"+mode+"-"+device.name+"-"+key+"-failure.png",fullPage:true});
          if(mode==="candidate")throw ui.error;
          baselineWriteFailures+=1;
          add(samples,key+"-feedback-timeout",ui.elapsed);
          await page.reload();await ready(page);await to.waitFor();
        }
      }
      if(mode==="candidate"||baselineWriteFailures<3){
        try{await changeRead(true);await changeRead(false);}
        catch(error){
          if(mode==="candidate")throw error;
          baselineWriteFailures=3;
          console.log(JSON.stringify({mode,device:device.name,writeBenchmarkError:String(error),note:"baseline write path incomplete; remaining navigation samples continue"}));
          await db.notification.update({where:{id:itemId},data:{readAt:null}});
          await page.reload();await ready(page);
        }
      }
      if(mode==="candidate"){
        await filter(page,device,"Mir zugewiesen","assigned",samples);
        const row=page.locator("#notification-list li").filter({has:page.getByRole("link",{name:title,exact:true})});
        let followTime=performance.now();
        await press(row.getByRole("button",{name:"Aufgabe folgen · "+title,exact:true}),device);
        await row.getByRole("button",{name:"Aufgabe nicht mehr folgen · "+title,exact:true}).waitFor();
        add(samples,"follow-save",performance.now()-followTime);
        assert.equal(await db.taskFollower.count({where:{tenantId,userId:id,taskId:"cr080-performance-task"}}),1);
        followTime=performance.now();
        await press(row.getByRole("button",{name:"Aufgabe nicht mehr folgen · "+title,exact:true}),device);
        await row.getByRole("button",{name:"Aufgabe folgen · "+title,exact:true}).waitFor();
        add(samples,"unfollow-save",performance.now()-followTime);
        assert.equal(await db.taskFollower.count({where:{tenantId,userId:id,taskId:"cr080-performance-task"}}),0);
        await press(row.locator("summary"),device);
        let time=performance.now();await press(row.getByRole("button",{name:"1 Stunde · "+title}),device);
        await row.waitFor({state:"hidden"});add(samples,"snooze-save",performance.now()-time);
        const later=page.getByRole("navigation",{name:"Benachrichtigungen filtern"}).getByRole("link",{name:"Später",exact:true});
        time=performance.now();await press(later,device);
        await page.waitForURL(href=>href.searchParams.get("view")==="later");
        const restore=page.getByRole("button",{name:"Jetzt anzeigen · "+title,exact:true});
        await restore.waitFor();add(samples,"filter-later",performance.now()-time);
        time=performance.now();await press(restore,device);await restore.waitFor({state:"hidden"});
        add(samples,"restore-save",performance.now()-time);
        await filter(page,device,"Erwähnungen","mentions",samples);
        await filter(page,device,"Alle","all",samples,"filter-all-from-mentions");
      }
    }
    // Explicit browser-side source prevents TSX/esbuild's __name helper
    // from leaking into Playwright's separate JavaScript execution realm.
    const frames=await page.evaluate<number[]>(`(async () => {
      const samples=[];const end=performance.now()+5000;let prev=performance.now();
      await new Promise(done=>{function step(now){
        samples.push(now-prev);prev=now;
        const max=Math.max(0,document.documentElement.scrollHeight-window.innerHeight);
        window.scrollTo(0,(Math.sin(now/450)+1)/2*max);
        if(now<end)requestAnimationFrame(step);else done();
      }requestAnimationFrame(step);});window.scrollTo(0,0);return samples;
    })()`);
    samples["scripted-scroll-frame-ms"]=frames;
    const events=await page.evaluate(()=>(window as PerfWindow).__cr080Metrics?.eventDurations??[]);
    if(events.length)samples["event-timing-proxy-ms"]=events;
  }finally{await context.close();}
  const summary=Object.fromEntries(Object.entries(samples).map(([key,values])=>[key,summarize(values)]));
  return {device,summary,samples};
}
async function main(){
  await seed();
  // Force all non-loopback network traffic to a closed local proxy; no
  // external provider requests. A real browser cache can remain enabled.
  const browser=await chromium.launch({headless:true,proxy:{server:"http://127.0.0.1:1",bypass:"127.0.0.1,localhost"},args:["--disable-background-networking","--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1"]});
  try{
    await authenticate(browser);
    const results=[];
    mkdirSync(".tmp/notification-inbox-perf",{recursive:true});
    for(const device of devices)results.push(await runDevice(browser,device));
    const evidence={mode,dataset:"1001 inbox notices, 501 unread, page size 20",environment:"isolated CI Postgres and Chromium; fresh browser contexts initialized with one authenticated session, 5 fresh loopback Node server processes/device, 30 warm reopens; normal Chromium HTTP cache, fresh contexts for cold visits; non-loopback traffic blocked by closed local proxy; no field INP or hosted cold function measurements",mobile:"60ms network latency, 1.6Mbps down, .75Mbps up, 4x CPU throttle",results};
    mkdirSync(".tmp/notification-inbox-perf",{recursive:true});
    writeFileSync(".tmp/notification-inbox-perf/"+mode+".json",JSON.stringify(evidence,null,2));
    for(const result of results)console.log(JSON.stringify({mode,device:result.device,summary:result.summary}));
  }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{await db.$disconnect();await pool.end()});
