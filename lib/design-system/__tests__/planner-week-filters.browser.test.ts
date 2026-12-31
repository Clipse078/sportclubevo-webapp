// @vitest-environment node
import { tmpdir } from "node:os";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";
import { compile } from "tailwindcss";
import { expect, it } from "vitest";

type FixtureWindow = typeof window & { show(url: string): void; moves: string[]; manage: boolean; };

const binary = process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest = it.skipIf(process.env.GITHUB_WORKFLOW !== "SCE Design System governance" && !existsSync(binary));

browserTest("week planner keeps filter scope, active day and keyboard context",async()=>{
  // Real WeekPlannerChrome, filter controls, URL builder, icons and Tailwind.
  // Isolate the router, authorization result, plan actions and activity data.
  const bundle = await build({
    write:false,bundle:true,platform:"browser",jsx:"automatic",metafile:true,alias:{"@":resolve(".")},
    define:{"process.env.NODE_ENV":'"production"'},
    plugins:[{name:"planner-fixtures",setup(builder){
      builder.onResolve({filter:/^next\/|\/(PlanningWeekNavigation|PlanningManagementPageHeader|WeekplannerPlanBar|SceActivityCreateMenu|PlanningHubPlannerViewOptions|PlanningHubConflictAttention|PlanningHubResourceScopeControl|PlanningHubListeView|adaptive-lanes|list-operational|route-prefetch-policy)$/},args=>({path:args.path,namespace:"fixture"}));
      builder.onLoad({filter:/.*/,namespace:"fixture"},({path})=>({loader:"jsx",resolveDir:resolve("."),contents:
        path==="next/navigation" ? "export const useRouter=()=>window.router" :
        path==="next/link" ? "export default function Link({href,prefetch,scroll,onClick,...rest}){return <a {...rest} href={href} onClick={e=>{onClick?.(e);if(!e.defaultPrevented){e.preventDefault();window.router.push(href)}}}/>}" :
        path==="next/dynamic" ? "import {Suspense,lazy} from 'react';export default loader=>{const Page=lazy(loader);return props=><Suspense fallback={null}><Page {...props}/></Suspense>}" :
        path.endsWith("list-operational") ? "export const applyListOperationalFilters=w=>w, listOperationalVisibleItemCount=w=>w.days.reduce((n,d)=>n+d.items.length,0),listOperationalWeekHasAnyItems=w=>w.days.some(d=>d.items.length),listOperationalRowStatus=i=>i.status,formatListOperationalDayHeading=d=>d,planningHubFiltersActive=s=>s.activity!=='alle'||s.team||s.facility||s.conflictsOnly" :
        path.endsWith("WeekplannerPlanBar") ? "export function WeekplannerPlanBar({canManage}){return canManage?<button>Plan bearbeiten</button>:null}" :
        "export default ()=>null;export const allowRoutePrefetch=()=>false,pickFacilityGroupsForCategory=()=>[]",
      }));
    }}],
    stdin:{loader:"tsx",resolveDir:resolve("."),contents:
      'import {createRoot} from "react-dom/client";'+
      'import Chrome from "@/components/admin/planner/WeekPlannerChrome";'+
      'import {parsePlanningHubUrlState} from "@/lib/planning-hub/planner-url";'+
      'const root=createRoot(document.getElementById("root"));'+
      'const days=Array.from({length:7},(_,i)=>({dayKey:"2026-12-"+(21+i),items:Array.from({length:i===3?2:190},()=>({status:"open"}))}));'+
      'const week={weekNumberLabel:"KW 52",days};const day=days[3].dayKey;'+
      'const options=Array.from({length:250},(_,i)=>({value:"opt-"+i,label:"Junioren "+i+"x".repeat(54)}));'+
      'let current,selected=day;window.moves=[];'+
      'window.router={push(url){window.moves.push(url);window.show(url)},replace(url){this.push(url)}};'+
      'window.show=(url)=>{current=url;const urlState=parsePlanningHubUrlState(Object.fromEntries(new URL(url,location.origin).searchParams));'+
      'root.render(<Chrome hidePlanningPageHeader urlState={urlState} week={week} incidents={[]} todayParam="2026-12-21" teamOptions={options} facilityOptions={options} canManagePlans={!!window.manage} '+
      'weekNav={{param:"2026-12-21",previousParam:"2026-12-14",nextParam:"2026-12-28",rangeLabel:"21.–27. Dezember"}} '+
      'daily={urlState.perspective==="liste"?{filteredWeek:week,selectedDay:selected,defaultDay:day,today:day,choose:value=>{selected=value;window.show(current)}}:undefined}/>)};',
    },
  });
  const source=Object.keys(bundle.metafile.inputs).filter(p=>/^(components|lib)\//.test(p)).map(p=>readFileSync(p,"utf8")).join(" ");
  const compiler=await compile(["theme","preflight","utilities"].map(k=>readFileSync(resolve("node_modules/tailwindcss",k+".css"),"utf8")).join("\n"));
  const css=compiler.build(source.split(/[\s"'<>`]+/));
  const styles=css+"\n:root{--foreground:#18304a;--text-2:#52606f;--sce-primary:#a3501a;--sce-primary-light:#faf3ee;--surface:#fff;--surface-2:#f8f6f3;--border:#ccd3db;--muted:#52606f}body{color:var(--foreground);padding:12px}.fca-input{border:1px solid var(--border);padding-left:2rem}";
  const browser=await chromium.launch({executablePath:binary,headless:true});
  try {
    const page=await browser.newPage({viewport:{width:320,height:910},locale:"de-CH",reducedMotion:"reduce",hasTouch:true});
    const errors:string[]=[];
    page.on("pageerror",error=>errors.push(error.message));
    page.setDefaultTimeout(4500);
    await page.route("**/*",route=>route.request().url()==="http://localhost:43272/" ?
      route.fulfill({contentType:"text/html",body:'<!doctype html><html lang="de"><div data-sce-theme="white" id="root"></div></html>'}) : route.abort());
    await page.goto("http://localhost:43272/");
    await page.addStyleTag({content:styles});
    await page.addScriptTag({content:bundle.outputFiles[0]!.text});
    const base="/dashboard/planner/week?week=2026-12-21&day=2026-12-24&plan=active&resFilter=r1,r2&zeit=abend";
    const filtered=base+"&team=gone-team&facility=gone-facility&typ=spiele&konflikte=1&q="+"X".repeat(120);
    const show=async(url:string)=>page.evaluate(url=>(window as FixtureWindow).show(url),url);
    const team=page.getByRole("combobox",{name:"Team",exact:true});
    const facility=page.getByRole("combobox",{name:"Anlage",exact:true});
    const panel=page.getByTestId("planning-hub-filter-panel");
    const search=page.getByTestId("planning-hub-liste-search");
    const count=page.getByTestId("planning-hub-liste-visible-count");
    const reset=page.getByTestId("planning-hub-liste-reset-filters");
    const last=async()=>{
      const href=await page.evaluate(()=>(window as FixtureWindow).moves.at(-1));
      if(!href)throw new Error("Expected a planner navigation");
      return new URL(href,"http://localhost:43272").searchParams;
    };
    const dir="test-results/sce-list-selection";
    mkdirSync(dir,{recursive:true});
    await show(filtered);
    await team.waitFor();
    await panel.locator("summary").press("Enter");
    await count.waitFor();
    const widths=[320,390,768,1180,1440,1600,2560,3440,5120];
    expect(await team.inputValue()).toBe("gone-team");
    expect(await facility.inputValue()).toBe("gone-facility");
    expect(await team.locator("option:checked").isDisabled()).toBe(true);
    expect(await facility.locator("option:checked").textContent()).toBe("Anlage fehlt");
    expect(await count.textContent()).toContain("Tag · 2 Einträge");
    expect(await panel.locator("summary").getAttribute("aria-label")).toContain("5 aktiv");
    expect(await page.getByText("Plan bearbeiten").count()).toBe(0);
    const bar=page.getByTestId("weekplanner-primary-planning-bar");
    const fits=async(width:number)=>{
      await page.setViewportSize({width,height:920});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth),"width "+width).toBeLessThanOrEqual(width+1);
    };
    for(const width of widths){
      await fits(width);
      const targets=await page.locator("button,summary,a,input,select").evaluateAll(els=>
        els.filter(e=>e.getClientRects().length).map(e=>e.getBoundingClientRect()).map(b=>Math.min(b.width,b.height)));
      expect(Math.min(...targets),"target "+width).toBeGreaterThanOrEqual(44);
      if(width===320||width===1180) await page.screenshot({path:dir+"/week-filter-"+width+".png",fullPage:true});
    }
    expect(await bar.evaluate(el=>getComputedStyle(el).backgroundImage)).toContain("linear-gradient");
    const contrast=await bar.evaluate(el=>{
      const lum=(color:string)=>{
        const [r,g,b]=color.match(/\d+(?:\.\d+)?/g)!.slice(0,3).map(Number).map(v=>v/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4);
        return r!*.2126+g!*.7152+b!*.0722;
      };
      const active=getComputedStyle(el.querySelector("button[aria-pressed=true]")!);
      const text=lum(getComputedStyle(el).color);
      const stops=getComputedStyle(el).backgroundImage.match(/rgb\([^)]+\)/g)!;
      return [lum(active.color),lum(active.backgroundColor),...stops.map(stop=>(lum(stop)+.05)/(text+.05))];
    });
    expect((contrast[0]!+.05)/(contrast[1]!+.05)).toBeGreaterThanOrEqual(4.5);
    expect(contrast.length).toBe(4);
    expect(Math.min(...contrast.slice(2))).toBeGreaterThanOrEqual(4.5);
    await page.evaluate(()=>document.getElementById("root")!.dataset.sceTheme="dark");
    expect(await bar.evaluate(el=>getComputedStyle(el).backgroundImage)).toBe("none");
    await page.evaluate(()=>document.getElementById("root")!.dataset.sceTheme="white");
    await page.emulateMedia({forcedColors:"active",reducedMotion:"reduce"});
    expect(await bar.evaluate(el=>getComputedStyle(el).backgroundImage)).toBe("none");
    await search.focus();
    await page.keyboard.press("Tab");
    expect(await reset.evaluate(el=>el===document.activeElement&&getComputedStyle(el).outlineStyle!=="none")).toBe(true);
    await page.emulateMedia({forcedColors:"none",reducedMotion:"reduce"});
    await fits(320);
    await page.getByRole("button",{name:"Woche",exact:true}).tap();
    await count.getByText(/Woche · 1142 Einträge/).waitFor();
    await page.getByRole("button",{name:"Tagesplan"}).press("Enter");
    await count.getByText(/Tag · 2 Einträge/).waitFor();
    await search.fill("Nicht nach Reset anwenden");
    await reset.press("Enter");
    expect(await search.evaluate(el=>el===document.activeElement)).toBe(true);
    await reset.waitFor({state:"detached"});
    const preserved=await last();
    expect(Object.fromEntries(preserved)).toEqual({week:"2026-12-21",day:"2026-12-24",plan:"active",resFilter:"r1,r2",zeit:"abend"});
    await team.selectOption("opt-249");
    await facility.selectOption("opt-11");
    expect((await last()).get("team")).toBe("opt-249");
    expect((await last()).get("facility")).toBe("opt-11");
    await search.fill(" Junioren ");
    await search.press("Enter");
    expect((await last()).get("q")).toBe("Junioren");
    await page.clock.install();
    const moves=await page.evaluate(()=>(window as FixtureWindow).moves.length);
    await search.fill("Alte Suche");
    await show(base.replace("active","new-plan")+"&team=opt-249&facility=opt-11&q=Junioren");
    await page.waitForFunction("document.querySelector('input[type=search]').value==='Junioren'");
    await page.clock.fastForward(450);
    expect(await page.evaluate(()=>(window as FixtureWindow).moves.length)).toBe(moves);
    await search.fill("Neue Suche");
    await page.clock.fastForward(450);
    expect((await last()).get("plan")).toBe("new-plan");
    expect((await last()).get("q")).toBe("Neue Suche");
    await page.evaluate(()=>(window as FixtureWindow).manage=true);
    await show(filtered+"&ansicht=spielfeld");
    await page.getByText("Plan bearbeiten").waitFor();
    await panel.locator("summary").press("Enter");
    await team.waitFor();
    expect(await team.inputValue()).toBe("gone-team");
    expect(await facility.inputValue()).toBe("gone-facility");
    for(const width of widths) await fits(width);
    for(const width of [640,700,768,820,1024,1180]){
      await page.setViewportSize({width,height:900});
      await page.evaluate(()=>document.body.style.zoom="2");
      expect(await page.evaluate(()=>document.documentElement.scrollWidth),"2x "+width).toBeLessThanOrEqual(width+1);
      const views=page.getByTestId("planning-hub-perspective");
      expect(await views.evaluate(el=>el.scrollWidth-el.clientWidth),"view group at 2x "+width).toBeLessThanOrEqual(1);
      await page.evaluate(()=>document.body.style.zoom="1");
    }
    await fits(320);
    await page.screenshot({path:dir+"/week-resources-320.png",fullPage:true});
    const activity=page.getByRole("link",{name:"Turniere"});
    expect(await activity.evaluate(el=>getComputedStyle(el).transitionProperty)).toBe("none");
    await activity.press("Enter");
    expect((await last()).get("typ")).toBe("turniere");
    await page.getByRole("link",{name:"Filter zurücksetzen"}).press("Enter");
    expect(await page.getByRole("link",{name:"Alle",exact:true}).evaluate(el=>el===document.activeElement)).toBe(true);
    const cleared=await last();
    expect(cleared.get("ansicht")).toBe("spielfeld");
    expect(cleared.get("resFilter")).toBe("r1,r2");
    expect(cleared.get("q")).toBe("X".repeat(120)); // dormant Liste query
    for(const name of ["team","facility","typ","konflikte"]) expect(cleared.has(name)).toBe(false);
    expect(errors).toEqual([]);
  }finally{await browser.close()}

  // Headless shell cannot host extensions. The governance job installs
  // full Chromium, so exercise tab zoom there, with no host permissions.
  if(process.env.GITHUB_WORKFLOW!=="SCE Design System governance" && !process.env.PLANNER_NATIVE_ZOOM) return;
  const ext=mkdtempSync(resolve(tmpdir(),"week-zoom-"));
  try{
    writeFileSync(resolve(ext,"manifest.json"),JSON.stringify({
      manifest_version:3,name:"Planner fixture zoom",version:"1.0",background:{service_worker:"zoom.js"},
    }));
    writeFileSync(resolve(ext,"zoom.js"),"chrome.runtime.onInstalled.addListener(()=>{});");
    const context=await chromium.launchPersistentContext("",{
      channel:"chromium",headless:true,viewport:null,reducedMotion:"reduce",
      ignoreDefaultArgs:["--disable-extensions"],
      args:["--window-size=1280,960","--disable-extensions-except="+ext,"--load-extension="+ext],
    });
    try{
      const url="https://weekly-planner.invalid/";
      await context.route("**/*",route=>route.request().url()===url && route.request().isNavigationRequest()
        ? route.fulfill({contentType:"text/html",body:'<!doctype html><html lang="de"><div data-sce-theme="white" id="root"></div></html>'})
        : route.abort());
      const worker=context.serviceWorkers()[0]??await context.waitForEvent("serviceworker",{timeout:8000});
      expect(worker.url()).toMatch(/^chrome-extension:\/\/[a-p]{32}\/zoom\.js$/);
      const page=context.pages()[0]??await context.newPage();
      page.setDefaultTimeout(5000);
      await page.goto(url);
      await page.addStyleTag({content:styles});
      await page.addScriptTag({content:bundle.outputFiles[0]!.text});
      await page.evaluate(()=>(window as FixtureWindow).show("/dashboard/planner/week?typ=spiele&team=opt-249&plan=a&q="+"X".repeat(120)));
      await page.locator("summary").press("Enter");
      const search=page.getByTestId("planning-hub-liste-search");
      await search.waitFor();
      await page.bringToFront();
      const before=await page.evaluate(()=>({w:innerWidth,dpr:devicePixelRatio}));
      expect(await worker.evaluate("(async()=>{const [tab]=await chrome.tabs.query({active:true});await chrome.tabs.setZoom(tab.id,2);return chrome.tabs.getZoom(tab.id)})()")).toBeCloseTo(2,2);
      await page.waitForFunction(({w,dpr})=>Math.abs(2*innerWidth-w)<=2&&Math.abs(devicePixelRatio-2*dpr)<.03,before);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
      expect(await search.inputValue()).toBe("X".repeat(120));
      const cdp=await context.newCDPSession(page);
      const {data}=await cdp.send("Page.captureScreenshot",{format:"png",fromSurface:true});
      writeFileSync("test-results/sce-list-selection/planner-native-zoom.png",Buffer.from(data,"base64"));
      await page.getByTestId("planning-hub-liste-reset-filters").press("Enter");
      expect(await search.evaluate(el=>el===document.activeElement)).toBe(true);
      expect(await search.inputValue()).toBe("");
    }finally{await context.close()}
  }finally{rmSync(ext,{recursive:true,force:true})}
},60_000);
