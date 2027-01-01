// @vitest-environment node
type BrowserFixture = Window & { show(props:Record<string,unknown>,length?:number):void; lastHref:string };
import { tmpdir } from "node:os";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";
import { compile } from "tailwindcss";
import { expect, it } from "vitest";

const binary = process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest = it.skipIf(process.env.GITHUB_WORKFLOW !== "SCE Design System governance" && !existsSync(binary));

browserTest("day plan navigation, civil dates, conflict labels and variant controls",async()=>{
  // Production day timeline and selector. No editor actions, live endpoints or club data.
  const bundle=await build({
    write:false,bundle:true,platform:"browser",jsx:"automatic",metafile:true,alias:{"@":resolve(".")},
    define:{"process.env.NODE_ENV":'"production"'},
    plugins:[{name:"day-fixtures",setup(builder){
      builder.onResolve({filter:/^next\/(link|navigation)$|\/(PitchGlyph|domain-sce-icon-components|SectionCard|EmptyState|WeekplannerAllocationOverrideEditor|WeekplannerActivityTimeOverrideEditor|WeekplannerActivityOverridePanel|WeekplannerOverridePanelContext)$/},args=>({path:args.path,namespace:"fixture"}));
      builder.onLoad({filter:/.*/,namespace:"fixture"},()=>({loader:"jsx",resolveDir:resolve("."),contents:`
        export const useRouter=()=>({push:href=>window.lastHref=href});
        export default function Link({prefetch,...props}){return <a {...props}/>;}
        export const SectionCard=({children})=><section className="rounded-xl border border-[var(--border)]">{children}</section>;
        export const EmptyState=({heading})=><div>{heading}</div>;
        export const PitchGlyph=props=><svg {...props}/>, TrainingSceIcon=PitchGlyph,MatchSceIcon=PitchGlyph,RolesAccessSceIcon=PitchGlyph;
        export const WeekplannerOverridePanelProvider=({children})=>children;
        export const WeekplannerActivityOverridePanel=({children})=><div data-test-editor="yes">{children}</div>;
        export const WeekplannerAllocationOverrideEditor=()=>null,WeekplannerActivityTimeOverrideEditor=()=>null;
      `}));
    }}],
    stdin:{resolveDir:resolve("."),loader:"jsx",contents:`
      import {createRoot} from "react-dom/client";
      import {flushSync} from "react-dom";
      import Day from "@/components/admin/planner/DayPlannerPage";
      const root=createRoot(document.getElementById("root"));
      const plan={id:"rain",name:"Schlechtwetter "+"R".repeat(72),weekId:"2026-12-28",tenantId:"fixture"};
      const dates=["2026-12-28","2026-12-29","2026-12-30","2026-12-31","2027-01-01","2027-01-02","2027-01-03"];
      const pitch={facilityResourceId:"p",code:"PR",name:"Platz "+"F".repeat(70),facilityName:"Test"};
      const row=i=>({
        type:i%2?"TRAINING":"MATCH",id:"row"+i,eventId:"e"+i,trainingSessionId:"s"+i,
        teamNames:["Junioren "+"X".repeat(58)],title:"Training "+i,opponentName:"Gast "+"M".repeat(60),
        startAt:new Date("2027-01-01T09:00:00Z"),endAt:new Date("2027-01-01T10:15:00Z"),
        pitchAllocations:[pitch],dressingRoomAllocations:[],awayDressingRoomAllocations:[],
        canonicalPitchAllocations:[],canonicalDressingRoomAllocations:[],
        conflicts:i?[]:[{facilityResourceId:"p",facilityResourceName:pitch.name,resourceKind:"PITCH_HALL"}],
      });
      const items=Array.from({length:36},(_,i)=>row(i));
      window.show=(props={},length=2)=>flushSync(()=>root.render(<Day
        day={{dayKey:"2027-01-01",items:items.slice(0,length)}} weekParam={dates[0]} weekDays={dates} dayParam={dates[4]}
        previousParam={dates[3]} nextParam={dates[5]} todayParam={dates[0]} plans={[plan]} activePlanId="rain"
        overrideEditing={{planId:"rain",planName:plan.name,overridesByKey:{},facilityGroupsByAllocationGroup:{PITCH_HALL:[],DRESSING_ROOM:[]}}}
        {...props}/>));
    `},
  });
  const source=Object.keys(bundle.metafile.inputs).filter(p=>/^(components|lib)\//.test(p)).map(p=>readFileSync(p,"utf8")).join(" ");
  const compiler=await compile(["theme","preflight","utilities"].map(k=>readFileSync(resolve("node_modules/tailwindcss",k+".css"),"utf8")).join("\n"));
  const css=compiler.build(source.split(/[\s"'`]+/));
  const styles=css+"\n:root{--warning:#b45309;--foreground:#18304a;--text-2:#52647a;--sce-primary:#a3501a;--sce-primary-light:#faf3ee;--surface:#fff;--surface-2:#f8fafc;--border:#e2e5e9;--muted:#52647a}[data-sce-theme=dark]{--surface:#121a2e;--surface-2:#1a2236;--foreground:#f8fafc;--text-2:#94a3b8;--sce-primary:#d4843a;color:var(--foreground)}body{--sce-color-accent-primary:#a3501a;--sce-color-border-strong:#52647a;color:var(--foreground);padding:12px}.fca-select{border:1px solid var(--border);background:var(--surface)}.fca-search-input{padding-left:38px}.fca-input{border:1px solid #52647a;background:var(--surface)}.sce-icon-button{display:inline-flex;width:32px;height:32px;align-items:center;justify-content:center}";
  const browser=await chromium.launch({executablePath:binary,headless:true});
  try {
    const page=await browser.newPage({viewport:{width:320,height:910},locale:"de-CH",timezoneId:"Europe/Zurich",reducedMotion:"reduce",hasTouch:true});
    const errors:string[]=[];
    page.on("pageerror",error=>errors.push(error.message));
    page.setDefaultTimeout(4500);
    await page.route("**/*",route=>route.request().url()==="http://localhost:43276/" ?
      route.fulfill({contentType:"text/html",body:'<!doctype html><html lang="de"><div data-sce-theme="white" id="root"></div></html>'}) : route.abort());
    await page.goto("http://localhost:43276/");
    await page.addStyleTag({content:styles});
    await page.addScriptTag({content:bundle.outputFiles[0]!.text});

    const show=(props:Record<string,unknown>={},length=2)=>page.evaluate(({props,length})=>(window as typeof window & BrowserFixture).show(props,length),{props,length});
    const test=page.getByTestId.bind(page);
    const select=page.getByRole("combobox",{name:"Tagesplan-Variante"});
    const editor=page.locator("[data-test-editor]");
    await show();
    expect(errors).toEqual([]);
    await select.waitFor();
    expect(await editor.count()).toBe(0);
    expect(await test("dayplanner-previous-day").getAttribute("href")).toBe("/dashboard/planner/day?day=2026-12-31&plan=rain");
    expect(await test("dayplanner-next-day").getAttribute("href")).toBe("/dashboard/planner/day?day=2027-01-02&plan=rain");
    expect(await test("dayplanner-today").getAttribute("href")).toBe("/dashboard/planner/day?day=2026-12-28&plan=rain");
    await show({nextParam:"2027-01-04",todayParam:"2027-02-01",previousParam:"2026-12-27"});
    for(const key of ["next-day","today","previous-day"])expect(await test("dayplanner-"+key).getAttribute("href")).not.toContain("plan=");
    await show({timezone:"Pacific/Kiritimati"});
    expect(await test("dayplanner-day-heading").innerText()).toContain("1. Januar 2027");
    await show({plans:[],activePlanId:null,planUnavailable:true},0);
    expect(await page.getByRole("status").innerText()).toContain("Standardplan");
    expect(await test("dayplanner-manage-plans-link").count()).toBe(0);
    expect(await page.getByText("Keine Einträge").count()).toBe(1);
    await show({plans:[],canManagePlans:true,activePlanId:null},0);
    expect(await test("dayplanner-manage-plans-link").count()).toBe(1);
    await show({canManagePlans:true});
    expect(await editor.count()).toBe(2);
    await show({canManagePlans:true,activePlanId:null});
    expect(await editor.count()).toBe(0);
    await show({canManagePlans:true,overrideEditing:{planId:"foreign"}});
    expect(await editor.count()).toBe(0);
    await show({},36);
    expect(await test("dayplanner-item-match").count()).toBe(18);
    expect(await test("dayplanner-conflict-summary").innerText()).toContain("1 Eintrag");
    await select.focus();
    await page.keyboard.press("Home");
    expect(await page.evaluate(()=>(window as typeof window & BrowserFixture).lastHref)).toBe("/dashboard/planner/day?day=2027-01-01");
    await page.keyboard.press("Tab");
    expect(await test("dayplanner-previous-day").evaluate(el=>el.matches(":focus-visible"))).toBe(true);
    mkdirSync("test-results/sce-list-selection",{recursive:true});
    const check=async(width:number,zoom=1)=>{
      await page.setViewportSize({width,height:920});
      await page.evaluate(z=>{document.body.style.zoom=String(z)},zoom);
      const metrics=await page.evaluate(()=>({
        over:document.documentElement.scrollWidth-innerWidth,
        clipped:Array.from(document.querySelectorAll("section,div,p,span")).filter(el=>el.clientWidth>2&&el.scrollWidth>el.clientWidth+1).slice(0,4).map(el=>el.className),
        small:Array.from(document.querySelectorAll("a,select")).filter(el=>el.getBoundingClientRect().height<44).length,
        motion:getComputedStyle(document.querySelector("a")!).transitionDuration,
      }));
      expect(metrics,[width,zoom].join("/")).toEqual({over:0,clipped:[],small:0,motion:"0s"});
      if(zoom===1 && [320,768,1600].includes(width)){
        await page.screenshot({path:"test-results/sce-list-selection/day-planner-"+width+".png"});
      }
    };
    await show();
    for(const width of [320,390,768,1180,1600,2560,3440,5120])await check(width);
    for(const width of [320,390,640,768,1180])await check(width,2);
    // Contrast on a real match badge and warning text, ignoring translucent icons.
    const ratios=await page.evaluate(()=>{
      const luminance=(css:string)=>{
        const rgb=document.createElement("canvas").getContext("2d")!;
        rgb.fillStyle=css;
        rgb.fillRect(0,0,1,1);
        const values=Array.from(rgb.getImageData(0,0,1,1).data).slice(0,3).map(n=>{
          const c=n/255;
          return c<=.04045 ? c/12.92 : ((c+.055)/1.055)**2.4;
        });
        return .2126*values[0]!+.7152*values[1]!+.0722*values[2]!;
      };
      return ["[data-testid=dayplanner-item-match] span.rounded-full.border","[data-testid=dayplanner-conflict-summary]","[data-testid=dayplanner-conflict-badge]"].map(sel=>{
        const style=getComputedStyle(document.querySelector(sel)!);
        const a=luminance(style.color), b=luminance(style.backgroundColor);
        return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
      });
    });
    writeFileSync("test-results/sce-list-selection/day-planner-contrast.json",JSON.stringify(ratios));
    expect(Math.min(...ratios),JSON.stringify(ratios)).toBeGreaterThanOrEqual(4.5);
    const gradient=()=>page.getByTestId("dayplanner-day-heading").evaluate(el=>getComputedStyle(el.parentElement!.parentElement!).backgroundImage);
    expect(await gradient()).toContain("linear-gradient");
    await page.emulateMedia({forcedColors:"active"});
    expect(await gradient()).toBe("none");
    await page.emulateMedia({forcedColors:"none"});
    await page.evaluate(()=>document.getElementById("root")!.setAttribute("data-sce-theme","dark"));
    expect(await gradient()).toBe("none");
    await check(390,2);
    expect(errors).toEqual([]);
  }finally{await browser.close()}

  // Headless shell cannot host extensions. The governance job installs
  // full Chromium, so exercise tab zoom there, with no host permissions.
  if(process.env.GITHUB_WORKFLOW!=="SCE Design System governance" && !process.env.DAY_PLANNER_NATIVE_ZOOM) return;
  const ext=mkdtempSync(resolve(tmpdir(),"day-planner-zoom-"));
  try{
    writeFileSync(resolve(ext,"manifest.json"),JSON.stringify({
      manifest_version:3,name:"Day planner fixture zoom",version:"1.0",background:{service_worker:"zoom.js"},
    }));
    writeFileSync(resolve(ext,"zoom.js"),"chrome.runtime.onInstalled.addListener(()=>{});");
    const context=await chromium.launchPersistentContext("",{
      channel:"chromium",headless:true,locale:"de-CH",timezoneId:"Europe/Zurich",viewport:null,reducedMotion:"reduce",
      ignoreDefaultArgs:["--disable-extensions"],
      args:["--window-size=1280,960","--disable-extensions-except="+ext,"--load-extension="+ext],
    });
    try{
      const url="https://day-planner.invalid/";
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
      await page.evaluate(()=>(window as typeof window & BrowserFixture).show({}));
      await page.locator("select").first().waitFor();
      await page.bringToFront();
      const before=await page.evaluate(()=>({w:innerWidth,dpr:devicePixelRatio}));
      expect(await worker.evaluate("(async()=>{const [tab]=await chrome.tabs.query({active:true});await chrome.tabs.setZoom(tab.id,2);return chrome.tabs.getZoom(tab.id)})()")).toBeCloseTo(2,2);
      await page.waitForFunction(({w,dpr})=>Math.abs(2*innerWidth-w)<=2&&Math.abs(devicePixelRatio-2*dpr)<.03,before);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
      const cdp=await context.newCDPSession(page);
      const {data}=await cdp.send("Page.captureScreenshot",{format:"png",fromSurface:true});
      writeFileSync("test-results/sce-list-selection/day-planner-native-zoom.png",Buffer.from(data,"base64"));
      expect(await page.getByTestId("dayplanner-plan-select").inputValue()).toBe("rain");
      expect(await page.getByTestId("dayplanner-timeline").evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
    }finally{await context.close()}
  }finally{rmSync(ext,{recursive:true,force:true})}
},60_000);
