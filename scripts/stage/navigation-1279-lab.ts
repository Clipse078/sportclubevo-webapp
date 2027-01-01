import assert from "node:assert/strict";

import {PrismaClient} from "@prisma/client";
import {PrismaPg} from "@prisma/adapter-pg";
import {Pool} from "pg";
import {chromium,type Page} from "playwright";

import {assertSafeVerificationDatabase,assertVerificationMutationAuthorized} from "@/lib/test/safe-verification-database";
import {SCE_DS2_07G_VERIFICATION_USER_ID as userId,SCE_DS2_07G_VERIFICATION_TENANT_ID as tenantId,SCE_DS2_07G_VERIFICATION_PERSONA_EMAIL as email} from "@/lib/design-system/sce-ds2-07g-verification-fixture-constants";

const base="http://127.0.0.1:3000";
const password=process.env.SCE_DS2_07G_VERIFICATION_PERSONA_PASSWORD;
assert(password&&process.env.APP_ENV==="local"&&process.env.CI==="true");
assertVerificationMutationAuthorized();
const url=assertSafeVerificationDatabase();
assert.equal(process.env.DATABASE_URL,url);assert.equal(process.env.DIRECT_URL,url);
const pool=new Pool({connectionString:url});
const db=new PrismaClient({adapter:new PrismaPg(pool)});
async function login(page:Page,loginEmail:string){
  const csrf=await page.request.get(base+"/api/auth/csrf");assert(csrf.ok());
  const result=await page.request.post(base+"/api/auth/callback/credentials",{form:{csrfToken:(await csrf.json()).csrfToken,email:loginEmail,password:password!,json:"true"}});
  assert(result.ok());
  const session=(await(await page.request.get(base+"/api/auth/session")).json()).user;
  assert.equal(session.email,loginEmail);assert.equal(session.activeTenantId,tenantId);
}

async function main(){
  const seasons=await db.season.findMany({where:{isActive:true},select:{id:true}});
  assert(seasons.length);
  const teams=Array.from({length:200},(_,i)=>({id:"nav-bench-"+i,tenantId,slug:"nav-bench-"+i,name:"Synthetic navigation team "+i,category:"JUNIOREN",isActive:true}));
  await db.team.createMany({data:teams});
  await db.teamSeason.createMany({data:teams.flatMap(t=>seasons.map(season=>({teamId:t.id,seasonId:season.id,displayName:t.name,status:"ACTIVE"})))});
  const rows=Array.from({length:50},(_,i)=>({tenantId,id:"panel-"+i,title:"Synthetic dashboard assignment "+i}));
  await db.task.createMany({data:rows});
  await db.taskAssignee.createMany({data:rows.map(row=>({tenantId,userId,taskId:row.id}))});
  const browser=await chromium.launch({headless:true});
  try{
    for(const width of [320,3440,1440,390]){
      const mobile=width<768;
      const samples:Record<string,number[]>={};
      function record(key:string,value:number){(samples[key]??=[]).push(Math.round(value*1000)/1000);}
      for(let trial=0;trial<5;trial++){
        const page=await browser.newPage({viewport:{width,height:mobile?844:900},locale:"de-CH",timezoneId:"Europe/Zurich",hasTouch:mobile});
        page.setDefaultTimeout(12000);
        await login(page,email);
        const session=await page.context().newCDPSession(page);
        await session.send("Network.enable");
        await session.send("Network.setBlockedURLs",{urls:["https://*","http://*.com/*"]});
        if(mobile){
          await session.send("Emulation.setCPUThrottlingRate",{rate:2});
          await session.send("Network.emulateNetworkConditions",{offline:false,latency:40,downloadThroughput:2500000,uploadThroughput:1250000});
        }
        await page.addInitScript(()=>{
          const perf={paint:0,shift:0};
          Object.assign(window,{lab:perf});
          new PerformanceObserver(l=>{for(const e of l.getEntries())perf.paint=e.startTime}).observe({type:"largest-contentful-paint",buffered:true});
          new PerformanceObserver(l=>{for(const e of l.getEntries())if(!("hadRecentInput" in e&&e.hadRecentInput))perf.shift+=Number((e as PerformanceEntry&{value:number}).value)}).observe({type:"layout-shift",buffered:true});
        });
        for(let i=0;i<7;i++){
          const phase=i?"warm":"cold";
          await page.goto(base+"/dashboard");
          await page.getByTestId("personal-tasks-preview-list").getByRole("link").first().waitFor();
          await page.evaluate(()=>document.fonts.ready.then(()=>true));
          await page.waitForTimeout(350);
          const metrics=await page.evaluate(()=>{
            const nav=performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
            const resources=performance.getEntriesByType("resource") as PerformanceResourceTiming[];
            return {...(window as Window&typeof globalThis&{lab:{paint:number;shift:number}}).lab,ttfb:nav.responseStart-nav.requestStart,requests:resources.length,bytes:resources.reduce((n,r)=>n+r.transferSize,nav.transferSize)};
          });
          for(const [k,v] of Object.entries(metrics))record(phase+"."+k,v);
          const field=page.getByRole("combobox",{name:"Verein durchsuchen",exact:true});
          const before=performance.now();
          if(!await field.isVisible())await page.getByRole("button",{name:"Verein durchsuchen",exact:true}).evaluate((el:HTMLElement)=>el.click());
          await field.waitFor();
          const typed=await field.evaluate(async(el:HTMLInputElement)=>{
            el.focus();
            await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
            const start=performance.now();
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")!.set!.call(el,"Teams");
            el.dispatchEvent(new Event("input",{bubbles:true}));
            return new Promise<number>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(performance.now()-start))));
          });
          record(phase+".input",typed);
          await page.getByRole("listbox",{name:"Suchergebnisse"}).getByRole("option").first().waitFor();
          record(phase+".search",performance.now()-before);
          const lookup=performance.now();
          await field.fill("Synthetic dashboard assignment 12");
          await page.getByRole("option").filter({hasText:"Synthetic dashboard assignment 12"}).first().waitFor({timeout:5000});
          record(phase+".remote",performance.now()-lookup);
          await field.press("Escape");
          const button=mobile?page.getByRole("button",{name:"Mehr",exact:true}):page.getByRole("button",{name:"Navigation einklappen",exact:true});
          await button.waitFor();
          const elapsed=await button.evaluate(async(el:HTMLElement)=>{
            await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
            const t=performance.now();el.click();
            return new Promise<number>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(performance.now()-t))));
          });
          record(phase+".toggle",elapsed);
          if(mobile)await page.keyboard.press("Escape");
          else await page.locator(".sce-adaptive-toggle").click();
          const tasks=mobile?page.getByRole("navigation",{name:"Mobile Hauptnavigation"}).getByRole("link",{name:"Aufgaben",exact:true}):page.locator(".sce-adaptive-sidebar").getByRole("link",{name:"Meine Aufgaben",exact:true});
          await tasks.waitFor();
          const start=performance.now();
          await tasks.evaluate((el:HTMLElement)=>el.click());
          await page.getByTestId("personal-actions-inbox").waitFor();
          record(phase+".tasks",performance.now()-start);
          assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
        }
        await page.close();
      }
      console.log("LAB_RAW",width,JSON.stringify(samples));
      for(const [name,values] of Object.entries(samples)){
        values.sort((a,b)=>a-b);
        const p=(n:number)=>values[Math.ceil(values.length*n)-1];
        console.log("LAB_METRIC",width,name,values.length,p(.5),p(.75),p(.95),p(1));
      }
    }
  }finally{await browser.close()}
}
main().catch(error=>{console.error(error);process.exitCode=1}).finally(async()=>{await db.$disconnect();await pool.end()});
