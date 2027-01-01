// @vitest-environment node
type BrowserFixture = Window & { show(query:string,teams?:Record<string,string>):void; query:string };
import { tmpdir } from "node:os";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";
import { compile } from "tailwindcss";
import { expect, it } from "vitest";

const binary = process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest = it.skipIf(process.env.GITHUB_WORKFLOW !== "SCE Design System governance" && !existsSync(binary));

browserTest("personal calendar preserves source, explains scope and removes stale filters by keyboard",async()=>{
  const bundle=await build({
    write:false,bundle:true,platform:"browser",jsx:"automatic",metafile:true,alias:{"@":resolve(".")},
    define:{"process.env.NODE_ENV":'"production"'},
    plugins:[{name:"calendar-fixtures",setup(builder){
      builder.onResolve({filter:/^next\/(link|navigation)$/},args=>({path:args.path,namespace:"fixture"}));
      builder.onLoad({filter:/.*/,namespace:"fixture"},()=>({loader:"jsx",resolveDir:resolve("."),contents:`
        export const useRouter=()=>({push:window.navigate});
        export default function Link({prefetch,href,...props}){
          return <a href={href} {...props} onClick={e=>{e.preventDefault();window.navigate(href)}}/>;
        }
      `}));
    }}],
    stdin:{resolveDir:resolve("."),loader:"jsx",contents:`
      import {createRoot} from "react-dom/client";
      import {flushSync} from "react-dom";
      import Filters from "@/components/admin/mein-programm/PersonalProgrammeFilterBar";
      import Switch from "@/components/programme/ProgrammeViewSwitcher";
      import {parseMeinProgrammUrlState,buildMeinProgrammHref,MEIN_PROGRAMM_BASE_PATH} from "@/lib/personal-agenda/mein-programm-url";
      const root=createRoot(document.getElementById("root"));
      let labels={a:"Junioren U12",b:"Juniorinnen U14"};
      window.navigate=href=>window.show(href.split("?")[1]||"");
      window.show=(query,teams)=>{
        if(teams)labels=teams;
        window.query=query;
        const state=parseMeinProgrammUrlState(Object.fromEntries(new URLSearchParams(query)));
        const viewHrefs={liste:buildMeinProgrammHref(state,{view:"liste"}),kalender:buildMeinProgrammHref(state,{view:"kalender"})};
        flushSync(()=>root.render(<main className="space-y-4">
          <Switch urlState={state} basePath={MEIN_PROGRAMM_BASE_PATH} viewHrefs={viewHrefs}/>
          <Filters urlState={state} teamLabels={labels}/>
        </main>));
      }
    `},
  });
  const source=Object.keys(bundle.metafile.inputs).filter(p=>/^(components|lib)\//.test(p)).map(p=>readFileSync(p,"utf8")).join(" ");
  const compiler=await compile(["theme","preflight","utilities"].map(k=>readFileSync(resolve("node_modules/tailwindcss",k+".css"),"utf8")).join("\n"));
  const css=compiler.build(source.split(/[\s"'`]+/));
  const styles=css+"\n:root{--foreground:#18304a;--text-2:#52647a;--sce-primary:#a3501a;--sce-primary-light:#faf3ee;--surface:#fff;--surface-2:#f8fafc;--border:#e2e5e9;--muted:#52647a}[data-sce-theme=dark]{--surface:#121a2e;--surface-2:#1a2236;--foreground:#f8fafc;--text-2:#94a3b8;--sce-primary:#d4843a;color:var(--foreground)}body{color:var(--foreground);padding:12px}.sce-icon-button{display:inline-flex;width:32px;height:32px;align-items:center;justify-content:center}";
  const browser=await chromium.launch({executablePath:binary,headless:true});
  try {
    const page=await browser.newPage({viewport:{width:320,height:910},locale:"de-CH",timezoneId:"Europe/Zurich",reducedMotion:"reduce",hasTouch:true});
    const errors:string[]=[];
    page.on("pageerror",error=>errors.push(error.message));
    page.setDefaultTimeout(4500);
    await page.route("**/*",route=>route.request().url()==="http://localhost:43274/" ?
      route.fulfill({contentType:"text/html",body:'<!doctype html><html lang="de"><div data-sce-theme="white" id="root"></div></html>'}) : route.abort());
    await page.goto("http://localhost:43274/");
    await page.addStyleTag({content:styles});
    await page.addScriptTag({content:bundle.outputFiles[0]!.text});

    const show=(query:string,teams?:Record<string,string>)=>page.evaluate(({query,teams})=>(window as typeof window & BrowserFixture).show(query,teams),{query,teams});
    const state=async()=>new URLSearchParams(await page.evaluate(()=>(window as typeof window & BrowserFixture).query));
    const initial="ansicht=kalender&monat=2026-12&quelle=termine&teams=a,a,expired&typ=MATCH,MATCH";
    await show(initial,{a:"Junioren U12"});
    const cal=page.getByRole("tab",{name:"Kalender"});
    const list=page.getByRole("tab",{name:"Liste"});
    const rail=page.getByTestId("personal-programme-filters");
    const reset=page.getByTestId("personal-programme-filter-reset");
    const missing=page.getByRole("button",{name:/Team nicht verfügbar/});
    await rail.waitFor();
    expect(await rail.innerText()).toContain("Terminfilter (3)");
    expect(await rail.innerText()).not.toContain("expired");
    expect(await page.getByTestId("personal-programme-team-a").getAttribute("aria-pressed")).toBe("true");
    await page.keyboard.press("Tab");
    expect(await cal.evaluate(el=>el.matches(":focus-visible"))).toBe(true);
    await page.keyboard.press("ArrowRight");
    expect(await list.evaluate(el=>el.matches(":focus-visible"))).toBe(true);
    expect((await state()).get("ansicht")).toBe("kalender");
    await page.keyboard.press("Enter");
    expect((await state()).has("ansicht")).toBe(false);
    await page.keyboard.press("End");
    await page.keyboard.press("Space");
    expect((await state()).get("ansicht")).toBe("kalender");
    expect((await state()).get("quelle")).toBe("termine");
    await missing.focus();
    await page.keyboard.press("Space");
    expect((await state()).get("teams")).not.toContain("expired");
    expect(await rail.innerText()).toContain("Terminfilter (2)");
    await reset.focus();
    await page.keyboard.press("Enter");
    expect(Object.fromEntries(await state())).toEqual({ansicht:"kalender",monat:"2026-12",quelle:"termine"});
    expect(await reset.count()).toBe(0);
    await show("ansicht=kalender",{});
    expect(await rail.innerText()).toContain("Aufgaben bleiben sichtbar");
    expect(await page.getByTestId("personal-programme-team-a").count()).toBe(0);
    await page.getByTestId("personal-programme-activity-type-match").tap();
    expect((await state()).get("typ")).toBe("MATCH");

    mkdirSync("test-results/sce-list-selection",{recursive:true});
    const dense={a:"Juniorinnen "+"W".repeat(90),...Object.fromEntries(Array.from({length:27},(_,i)=>["u"+i,"Team "+i]))};
    await show(initial.replace("&quelle=termine",""),dense);
    const more=page.getByRole("button",{name:/Alle 28 Teams|Weniger Teams/});
    expect(await page.getByTestId("personal-programme-team-u26").count()).toBe(0);
    await more.focus();
    await page.keyboard.press("Enter");
    expect(await more.getAttribute("aria-expanded")).toBe("true");
    await page.getByTestId("personal-programme-team-u26").click();
    await more.click();
    expect(await page.getByTestId("personal-programme-team-u26").getAttribute("aria-pressed")).toBe("true");
    await page.evaluate(()=>scrollTo(0,0));
    const bgIsWhite=()=>page.evaluate(()=>document.getElementById("root")!.getAttribute("data-sce-theme")==="white");
    const check=async(width:number,zoom=1)=>{
      await page.setViewportSize({width,height:980});
      await page.evaluate(z=>{document.body.style.zoom=String(z)},zoom);
      const result=await page.evaluate(()=>({
        overflow:document.documentElement.scrollWidth-innerWidth,
        clipped:Array.from(document.querySelectorAll("button,a,fieldset,main")).filter(el=>el.scrollWidth>el.clientWidth+1).length,
        small:Array.from(document.querySelectorAll("button,a")).filter(el=>el.getBoundingClientRect().height<44).length,
        motion:getComputedStyle(document.querySelector("button")!).transitionDuration,
      }));
      expect(result,[width,zoom].join("/")).toEqual({overflow:0,clipped:0,small:0,motion:"0s"});
      if(zoom===1 && await bgIsWhite() && [320,1180].includes(width)){
        await page.screenshot({path:"test-results/sce-list-selection/calendar-"+width+".png",fullPage:true});
      }
    };
    for(const width of [320,390,768,1180,1600,2560,3440,5120]) await check(width);
    for(const width of [640,768,1180]) await check(width,2);
    await more.click();
    await check(390);
    // Both gradient endpoints are lighter than any text on them.
    const contrast=await page.evaluate(()=>{
      const luminance=(raw:string)=>{
        const linear=raw.replace(/#([a-f0-9])([a-f0-9])([a-f0-9])$/i,"#$1$1$2$2$3$3").match(/[a-f0-9]{2}/gi)!.map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);
        return .2126*linear[0]!+.7152*linear[1]!+.0722*linear[2]!;
      };
      const tokens=getComputedStyle(document.documentElement);
      const token=(key:string)=>luminance(tokens.getPropertyValue("--"+key));
      return Math.min(...["surface","sce-primary-light","surface-2"].flatMap(bg=>["text-2","sce-primary","foreground"].map(fg=>(token(bg)+.05)/(token(fg)+.05))));
    });
    expect(contrast).toBeGreaterThanOrEqual(4.5);
    const bg=()=>rail.evaluate(el=>getComputedStyle(el).backgroundImage);
    expect(await bg()).toContain("linear-gradient");
    await page.emulateMedia({forcedColors:"active"});
    expect(await bg()).toBe("none");
    await page.emulateMedia({forcedColors:"none"});
    await page.evaluate(()=>document.getElementById("root")!.setAttribute("data-sce-theme","dark"));
    expect(await bg()).toBe("none");
    await check(320);
    expect(errors).toEqual([]);
  }finally{await browser.close()}

  // Headless shell cannot host extensions. The governance job installs
  // full Chromium, so exercise tab zoom there, with no host permissions.
  if(process.env.GITHUB_WORKFLOW!=="SCE Design System governance" && !process.env.CALENDAR_NATIVE_ZOOM) return;
  const ext=mkdtempSync(resolve(tmpdir(),"calendar-zoom-"));
  try{
    writeFileSync(resolve(ext,"manifest.json"),JSON.stringify({
      manifest_version:3,name:"Calendar fixture zoom",version:"1.0",background:{service_worker:"zoom.js"},
    }));
    writeFileSync(resolve(ext,"zoom.js"),"chrome.runtime.onInstalled.addListener(()=>{});");
    const context=await chromium.launchPersistentContext("",{
      channel:"chromium",headless:true,locale:"de-CH",timezoneId:"Europe/Zurich",viewport:null,reducedMotion:"reduce",
      ignoreDefaultArgs:["--disable-extensions"],
      args:["--window-size=1280,960","--disable-extensions-except="+ext,"--load-extension="+ext],
    });
    try{
      const url="https://calendar.invalid/";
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
      await page.evaluate(()=>(window as typeof window & BrowserFixture).show("ansicht=kalender&teams=a,expired&typ=MATCH&monat=2026-12"));
      await page.locator("[role=tablist]").first().waitFor();
      await page.bringToFront();
      const before=await page.evaluate(()=>({w:innerWidth,dpr:devicePixelRatio}));
      expect(await worker.evaluate("(async()=>{const [tab]=await chrome.tabs.query({active:true});await chrome.tabs.setZoom(tab.id,2);return chrome.tabs.getZoom(tab.id)})()")).toBeCloseTo(2,2);
      await page.waitForFunction(({w,dpr})=>Math.abs(2*innerWidth-w)<=2&&Math.abs(devicePixelRatio-2*dpr)<.03,before);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
      const cdp=await context.newCDPSession(page);
      const {data}=await cdp.send("Page.captureScreenshot",{format:"png",fromSurface:true});
      writeFileSync("test-results/sce-list-selection/calendar-native-zoom.png",Buffer.from(data,"base64"));
      expect(await page.getByTestId("personal-programme-team-a").getAttribute("aria-pressed")).toBe("true");
      expect(await page.getByTestId("personal-programme-filters").evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
    }finally{await context.close()}
  }finally{rmSync(ext,{recursive:true,force:true})}
},60_000);
