// @vitest-environment node
type BrowserFixture = Window & { show(query:string,manager?:boolean):void; navigations:string[] };
import { tmpdir } from "node:os";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";
import { compile } from "tailwindcss";
import { expect, it } from "vitest";

const binary = process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest = it.skipIf(process.env.GITHUB_WORKFLOW !== "SCE Design System governance" && !existsSync(binary));

browserTest("training directory preserves scope, grouped totals and keyboard access in a constrained shell",async()=>{
  // Real workspace, search, two filters, sort, grouped fallback rows, paging
  // and Tailwind. Mock Next routing and unrelated card/menu/shell slots.
  const bundle=await build({
    write:false,bundle:true,platform:"browser",jsx:"automatic",metafile:true,alias:{"@":resolve(".")},
    define:{"process.env.NODE_ENV":'"production"'},
    plugins:[{name:"training-fixture",setup(builder){
      builder.onResolve({filter:/^next\/(navigation|link)$|\/(domain-sce-icon-components|PlanningManagementPageHeader|PlanningManagementOperationalSummary|TrainingComposerDraftList|ClubCrest|ProductDomainSceIcon|TrainingSeriesRowContextMenu|SceTrainingCard|SportingActivityIdentity|SportingActivityMetaRail|FacilityResourceIdentity)$/},args=>({path:args.path,namespace:"fixture"}));
      builder.onLoad({filter:/.*/,namespace:"fixture"},args=>({loader:"jsx",resolveDir:resolve("."),contents:`
        export const usePathname=()=>"/dashboard/training";
        export const useSearchParams=()=>window.query;
        const router={replace:url=>window.navigations.push(url)};
        export const useRouter=()=>router;
        export const ArchiveSceIcon=()=>null;
        export const SoccerPitchLineIcon=()=>null;
        export const ClubCrest=()=>null;
        export const ProductDomainSceIcon=()=>null;
        export const SceTrainingCard=()=>null;
        export const SportingActivityIdentity=()=>null;
        export const SportingActivityMetaRail=()=>null;
        export default ${args.path==="next/link"?"({prefetch,...props})=><a {...props}/>":args.path.endsWith("TrainingSeriesRowContextMenu")?'({teamLabel})=><button aria-label={"Aktionen "+teamLabel}>…</button>':"()=>null"};
      `}));
    }}],
    stdin:{loader:"tsx",resolveDir:resolve("."),contents:`
      import {createRoot} from "react-dom/client";
      import Workspace from "@/components/admin/training/TrainingManagementWorkspace";
      import {buildTrainingFilterHrefMaps} from "@/lib/training/management-navigation";
      const root=createRoot(document.getElementById("root"));
      const weekdays=["MONDAY","TUESDAY","WEDNESDAY","THURSDAY","FRIDAY","SATURDAY","SUNDAY"];
      const teamOptions=Array.from({length:200},(_,i)=>({id:"t"+i,label:i?"Junioren "+i:"Junioren "+"W".repeat(125)}));
      window.navigations=[];
      window.show=(query,manager=true)=>{
        const params=window.query=new URLSearchParams(query);
        const filters={...Object.fromEntries(params),archived:params.get("archived")==="1"};
        const links=buildTrainingFilterHrefMaps("/dashboard/training",filters);
        const empty=filters.seriesTeam==="missing";
        const rows=empty?[]:teamOptions.slice(0,10).map(({id,label},i)=>({
          title:label,teamSeasonId:id,teamDisplayName:label,seriesId:id,
          seriesEntries:i===2?[{seriesId:id},{seriesId:id+"b"}]:[{seriesId:id}],
          weekdays:!i?weekdays:i===3?[]:weekdays.slice(0,2),
          timeLabel:i?"17:00–18:30":"Unterschiedliche Zeiten",
          facilityLabel:i===3?null:i?"Brüel · Feld 2":"Sportanlage "+"X".repeat(64),
          status:i===1&&filters.archived?"ARCHIVED":i===3?"INACTIVE":"ACTIVE",
        }));
        const page=Number(params.get("page")||1);
        root.render(<Workspace hidePlanningPageHeader canCreate={manager} canManage={manager} canDelete={false}
          isCoordinator={false} locale="de-CH" timezone="Europe/Zurich" wochenplanerHref="/dashboard/planner/week"
          teamOptions={teamOptions} seriesRows={rows} archivedCount={2} kpis={{active:50,inactive:4,total:56,archived:2}}
          sort={filters.seriesSort||"TEAM_ASC"} filters={filters} {...links}
          pagination={{page,pageCount:empty?1:6,totalCount:empty?0:56,rangeStart:empty?0:(page-1)*10+1,rangeEnd:empty?0:page*10}}/>);
      };
    `},
  });
  const source=Object.keys(bundle.metafile.inputs).filter(p=>/^(components|lib)\//.test(p)).map(p=>readFileSync(p,"utf8")).join(" ");
  const compiler=await compile(["theme","preflight","utilities"].map(k=>readFileSync(resolve("node_modules/tailwindcss",k+".css"),"utf8")).join("\n"));
  const css=compiler.build(source.split(/[\s"'`]+/));
  const styles=css+"\n:root{--foreground:#18304a;--text-2:#52647a;--sce-primary:#a3501a;--sce-primary-light:#faf3ee;--surface:#fff;--surface-2:#f8fafc;--border:#e2e5e9;--muted:#52647a}[data-sce-theme=dark]{--surface:#121a2e;--surface-2:#1a2236;--foreground:#f8fafc;--text-2:#94a3b8;--sce-primary:#d4843a;color:var(--foreground)}body{color:var(--foreground);padding:12px;min-width:0}#root{--sce-surface-standard:#fff;--sce-surface-border:var(--border);--sce-surface-dense:#fff}.fca-input{border:1px solid var(--border);background:white;border-radius:8px;padding:0 8px}.fca-search-input{padding-left:38px}@media(min-width:1024px){body{padding-left:248px;padding-right:32px}}.sce-icon-button{display:inline-flex;width:32px;height:32px;align-items:center;justify-content:center}";
  const browser=await chromium.launch({executablePath:binary,headless:true});
  try {
    const page=await browser.newPage({viewport:{width:320,height:910},locale:"de-CH",timezoneId:"Europe/Zurich",reducedMotion:"reduce",hasTouch:true});
    const errors:string[]=[];
    page.on("pageerror",error=>errors.push(error.message));
    page.setDefaultTimeout(4500);
    await page.route("**/*",route=>route.request().url()==="http://localhost:43273/" ?
      route.fulfill({contentType:"text/html",body:'<!doctype html><html lang="de"><div data-sce-theme="white" id="root"></div></html>'}) : route.abort());
    await page.goto("http://localhost:43273/");
    await page.addStyleTag({content:styles});
    await page.addScriptTag({content:bundle.outputFiles[0]!.text});
    const team=page.getByTestId("training-team-filter");
    const scope=page.getByTestId("training-status-filter");
    const search=page.getByTestId("training-search");
    const rail=page.getByTestId("training-filter-rail");
    const list=page.getByTestId("training-list");
    const reset=page.getByTestId("training-filter-reset");
    const show=(query:string,manager=true)=>page.evaluate(([q,m])=>(window as typeof window & BrowserFixture).show(q,m),[query,manager] as [string,boolean]);
    const initial="archived=1&seriesSearch=U12&seriesTeam=t0&seriesSort=WEEKDAY&page=2";
    await show(initial);
    await list.waitFor();
    expect(errors).toEqual([]);
    const check=async(width:number,zoom=1)=>{
      await page.setViewportSize({width,height:980});
      await page.evaluate(z=>{document.body.style.zoom=String(z)},zoom);
      const result=await page.evaluate(()=>{
        const all=(selector:string)=>Array.from(document.querySelectorAll<HTMLElement>(selector));
        const rect=(sel:string)=>all(sel)[0]!.getBoundingClientRect();
        const first=rect("article"), identity=rect("article > div:first-child"), actions=rect("article button");
        const dense=rect('[data-testid="training-list"]').width/devicePixelRatio>=898;
        return {
          overflow:document.documentElement.scrollWidth-innerWidth,
          overlap:identity.right>actions.left+1,
          clipped:all("article,article p,[data-testid=training-list],nav").filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.tagName),
          min:Math.min(...all("select,input,button,nav a,[data-testid=training-filter-reset]").map(el=>el.getBoundingClientRect().height)),
          firstHeight:first.height,dense,
          header:rect('[data-testid="training-list"] > div:first-child').height>0,
          before:rect('[data-testid="training-filter-rail"]').top<first.top,
        };
      });
      expect(result.overflow,width+" @"+zoom).toBeLessThanOrEqual(1);
      expect(result.clipped,width+" @"+zoom).toEqual([]);
      expect(result.min).toBeGreaterThanOrEqual(44);
      expect(result.overlap).toBe(false);
      expect(result.before).toBe(true);
      if(zoom===1)expect(result.header).toBe(result.dense);
    };
    mkdirSync("test-results/sce-list-selection",{recursive:true});
    for(const width of [320,390,768,1024,1180,1280,1600,1680,2560,3440,5120]){
      await check(width);
      if([320,1180,1680].includes(width))await page.screenshot({path:"test-results/sce-list-selection/training-"+width+".png"});
    }
    for(const width of [640,768,1180,1600,2560,3440])await check(width,2);
    await check(390);
    const contrast=await reset.evaluate(el=>{
      const value=(s:string)=>s.match(/\d+/g)!.slice(0,3).reduce((total,n,i)=>{
        const channel=Number(n)/255;
        return total+[.2126,.7152,.0722][i]!*(channel<=.04045 ? channel/12.92 : ((channel+.055)/1.055)**2.4);
      },0);
      const copper=value(getComputedStyle(el).color);
      return Math.min(...["255 255 255","250 243 238"].map(stop=>(value(stop)+.05)/(copper+.05)));
    });
    expect(contrast).toBeGreaterThanOrEqual(4.5);
    expect(await rail.textContent()).toContain("Filter (3)");
    expect(await page.locator("article").first().locator('[aria-hidden="true"]').first().evaluate(el=>getComputedStyle(el).backgroundImage)).toContain("linear-gradient");
    expect(await scope.inputValue()).toBe("ALL");
    expect(await reset.getAttribute("href")).toBe("/dashboard/training?seriesSort=WEEKDAY");
    expect(await page.getByRole("link",{name:"Nächste Seite"}).getAttribute("href")).toBe("/dashboard/training?"+initial.replace("page=2","page=3"));
    expect(await page.locator('[data-testid^="training-series-edit-"]').count()).toBe(8);
    await page.keyboard.press("Tab");
    expect(await reset.evaluate(el=>el===document.activeElement)).toBe(true);
    await page.keyboard.press("Tab");
    expect(await team.evaluate(el=>el===document.activeElement)).toBe(true);
    await team.selectOption("t5");
    await page.waitForFunction(()=>(window as typeof window & BrowserFixture).navigations.length===1);
    expect(await page.evaluate(()=>(window as typeof window & BrowserFixture).navigations.at(-1))).toBe("/dashboard/training?archived=1&seriesSearch=U12&seriesTeam=t5&seriesSort=WEEKDAY");
    await scope.selectOption("ARCHIVED");
    expect(await page.evaluate(()=>(window as typeof window & BrowserFixture).navigations.at(-1))).toContain("seriesStatus=ARCHIVED");
    await search.fill("Stale");
    await show("seriesTeam=missing",false);
    await page.getByText("Keine Trainings gefunden").waitFor();
    expect(await team.locator("option:checked").textContent()).toBe("Team nicht verfügbar");
    expect(await page.getByRole("link",{name:"Filter zurücksetzen"}).getAttribute("href")).toBe("/dashboard/training");
    await page.waitForTimeout(380);
    expect(await page.evaluate(()=>(window as typeof window & BrowserFixture).navigations.length)).toBe(2);
    await show("",false);
    await page.locator("article").first().waitFor();
    expect(await scope.locator("option:checked").textContent()).toBe("Alle ohne Archiv");
    expect(await reset.count()).toBe(0);
    expect(await page.locator('[data-testid^="training-series-edit-"]').count()).toBe(0);
    await search.fill("  F2  ");
    await page.waitForFunction(()=>(window as typeof window & BrowserFixture).navigations.length===3);
    expect(await page.evaluate(()=>(window as typeof window & BrowserFixture).navigations.at(-1))).toBe("/dashboard/training?seriesSearch=F2");
    expect(await rail.evaluate(el=>getComputedStyle(el).backgroundImage)).toContain("linear-gradient");
    await page.emulateMedia({forcedColors:"active"});
    expect(await rail.evaluate(el=>getComputedStyle(el).backgroundImage)).toBe("none");
    await page.emulateMedia({forcedColors:"none"});
    await page.evaluate(()=>{document.getElementById("root")!.dataset.sceTheme="dark"});
    expect(await rail.evaluate(el=>getComputedStyle(el).backgroundImage)).toBe("none");
    expect(await page.evaluate(()=>document.getAnimations().length)).toBe(0);
    expect(errors).toEqual([]);
  }finally{await browser.close()}

  // Headless shell cannot host extensions. The governance job installs
  // full Chromium, so exercise tab zoom there, with no host permissions.
  if(process.env.GITHUB_WORKFLOW!=="SCE Design System governance" && !process.env.TRAINING_NATIVE_ZOOM) return;
  const ext=mkdtempSync(resolve(tmpdir(),"training-zoom-"));
  try{
    writeFileSync(resolve(ext,"manifest.json"),JSON.stringify({
      manifest_version:3,name:"Training fixture zoom",version:"1.0",background:{service_worker:"zoom.js"},
    }));
    writeFileSync(resolve(ext,"zoom.js"),"chrome.runtime.onInstalled.addListener(()=>{});");
    const context=await chromium.launchPersistentContext("",{
      channel:"chromium",headless:true,locale:"de-CH",timezoneId:"Europe/Zurich",viewport:null,reducedMotion:"reduce",
      ignoreDefaultArgs:["--disable-extensions"],
      args:["--window-size=1280,960","--disable-extensions-except="+ext,"--load-extension="+ext],
    });
    try{
      const url="https://training.invalid/";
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
      await page.evaluate(()=>(window as typeof window & BrowserFixture).show("archived=1&seriesTeam=t0&seriesSort=WEEKDAY&page=2"));
      await page.locator("article").first().waitFor();
      await page.bringToFront();
      const before=await page.evaluate(()=>({w:innerWidth,dpr:devicePixelRatio}));
      expect(await worker.evaluate("(async()=>{const [tab]=await chrome.tabs.query({active:true});await chrome.tabs.setZoom(tab.id,2);return chrome.tabs.getZoom(tab.id)})()")).toBeCloseTo(2,2);
      await page.waitForFunction(({w,dpr})=>Math.abs(2*innerWidth-w)<=2&&Math.abs(devicePixelRatio-2*dpr)<.03,before);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
      const cdp=await context.newCDPSession(page);
      const {data}=await cdp.send("Page.captureScreenshot",{format:"png",fromSurface:true});
      writeFileSync("test-results/sce-list-selection/training-native-zoom.png",Buffer.from(data,"base64"));
      expect(await page.getByTestId("training-team-filter").inputValue()).toBe("t0");
      expect(await page.getByTestId("training-list").evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
    }finally{await context.close()}
  }finally{rmSync(ext,{recursive:true,force:true})}
},60_000);
