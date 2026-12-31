// @vitest-environment node
import { tmpdir } from "node:os";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";
import { compile } from "tailwindcss";
import { expect, it } from "vitest";

type FixtureWindow = typeof window & { show(props?: Record<string,unknown>): void; paths: string[]; leave(): void; };

const binary = process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest = it.skipIf(process.env.GITHUB_WORKFLOW !== "SCE Design System governance" && !existsSync(binary));

browserTest("tournament scope, reset, search navigation and compact layout",async()=>{
  // Actual workspace, filter rail, toolbar, switches, URL and list derivation.
  // Stub unrelated card details, month grid and navigation destinations.
  const bundle=await build({
    write:false,bundle:true,platform:"browser",jsx:"automatic",metafile:true,alias:{"@":resolve(".")},
    define:{"process.env.NODE_ENV":'"production"'},
    plugins:[{name:"tournament-fixtures",setup(builder){
      builder.onResolve({filter:/^next\/(link|navigation)$|\/(management-tournament-presentation|sporting-activity-design|sporting-activity-presentation\/compact|matchcenter\/management-view|training\/date-range|planning-hub\/planner-url|domain-sce-icon-components|EmptyState|TurniereManagementRow|TurniereManagementMonthCalendar|TurniereManagementHeaderMenu)$/},args=>({path:args.path,namespace:"fixture"}));
      builder.onLoad({filter:/.*/,namespace:"fixture"},()=>({loader:"jsx",resolveDir:resolve("."),contents:`
        export const useRouter=()=>({push:window.navigate});
        export const buildPlanningHubHref=()=>"/week",resolveTrainingWeekWindow=()=>({param:"2030-09"}),TRAINING_DEFAULT_TIMEZONE="Europe/Zurich";
        export const buildTurniereManagementActivityPresentation=()=>null,formatSportingActivityCompactAgendaSecondaryLine=()=>"",buildTournamentOrganiserClubIdentity=()=>null,matchDayKeyInTimezone=()=>null;
        export const TurniereManagementPageTitle=()=>null,TournamentSceIcon=()=>null;
        export const EmptyState=({heading,action})=><div>{heading}{action}</div>;
        export default function Slot({prefetch,href,tournament,canManage,compact,...props}){
          if(tournament)return <article data-edit={String(canManage)} data-compact={String(compact)}>{tournament.title}</article>;
          if(href)return <a href={href} {...props} onClick={e=>{e.preventDefault();window.navigate(href)}}/>;
          return <div/>;
        }
      `}));
    }}],
    stdin:{resolveDir:resolve("."),loader:"jsx",contents:`
      import {createRoot} from "react-dom/client";
      import {flushSync} from "react-dom";
      import Workspace from "@/components/admin/tournamentcenter/TournamentCenterWorkspace";
      const root=createRoot(document.getElementById("root"));
      const teams=[{id:"a",label:"Junioren "+"W".repeat(90)},{id:"b",label:"Aktive"}];
      const rows=Array.from({length:32},(_,i)=>({
        id:"t"+i,tenantId:"club",title:"Cup "+i,description:null,status:"SCHEDULED",location:"Sportplatz "+"Z".repeat(80),
        source:"MANUAL",startAt:"2030-09-19T08:00:00.000Z",endAt:null,homeAway:"HOME",organizerName:"Test",
        participants:[],team:{id:i%2?"a":"b",name:"Junioren",slug:"e",category:"JUNIOREN",ageGroup:"E"},
        resourceAllocations:[],visibility:{websiteVisible:i%2===1}
      }));
      window.paths=[];
      window.navigate=href=>window.paths.push(href);
      window.show=(patch={})=>flushSync(()=>root.render(<Workspace
        hidePageHeader tournaments={rows} scope="ALL" search="" teamFilter={null} monthParam={null}
        statusFilter={null} actionFilter="ALLE" group="MONTH" sort="TITLE" categoryFilter={null}
        ageFilter={null} locationFilter={null} ownOnly={false} publicOnly={false} listView="KOMPAKT"
        teamOptions={teams} canCreate={false} {...patch}/>));
      window.leave=()=>flushSync(()=>root.render(null));
    `},
  });
  const source=Object.keys(bundle.metafile.inputs).filter(p=>/^(components|lib)\//.test(p)).map(p=>readFileSync(p,"utf8")).join(" ");
  const compiler=await compile(["theme","preflight","utilities"].map(k=>readFileSync(resolve("node_modules/tailwindcss",k+".css"),"utf8")).join("\n"));
  const css=compiler.build(source.split(/[\s"'`]+/));
  const styles=css+"\n:root{--foreground:#18304a;--text-2:#52647a;--sce-primary:#a3501a;--sce-primary-light:#faf3ee;--surface:#fff;--surface-2:#f8fafc;--border:#e2e5e9;--muted:#52647a}[data-sce-theme=dark]{--surface:#121a2e;--surface-2:#1a2236;--foreground:#f8fafc;--text-2:#94a3b8;--sce-primary:#d4843a;color:var(--foreground)}body{--sce-color-accent-primary:#a3501a;--sce-color-border-strong:#52647a;color:var(--foreground);padding:12px}.fca-search-input{padding-left:38px}.fca-input{border:1px solid #52647a;background:var(--surface)}.sce-icon-button{display:inline-flex;width:32px;height:32px;align-items:center;justify-content:center}";
  const browser=await chromium.launch({executablePath:binary,headless:true});
  try {
    const page=await browser.newPage({viewport:{width:320,height:910},locale:"de-CH",timezoneId:"Europe/Zurich",reducedMotion:"reduce",hasTouch:true});
    const errors:string[]=[];
    page.on("pageerror",error=>errors.push(error.message));
    page.setDefaultTimeout(4500);
    await page.route("**/*",route=>route.request().url()==="http://localhost:43275/" ?
      route.fulfill({contentType:"text/html",body:'<!doctype html><html lang="de"><div data-sce-theme="white" id="root"></div></html>'}) : route.abort());
    await page.goto("http://localhost:43275/");
    await page.addStyleTag({content:styles});
    await page.addScriptTag({content:bundle.outputFiles[0]!.text});

    const show=(props:Record<string,unknown>={})=>page.evaluate(p=>(window as FixtureWindow).show(p),props);
    const paths=()=>page.evaluate(()=>(window as FixtureWindow).paths.splice(0));
    const query=async()=>{
      const history=await paths();
      expect(history).toHaveLength(1);
      return Object.fromEntries(new URL(history[0]!,"https://fixture.invalid").searchParams);
    };
    const search=page.getByTestId("turniere-search");
    const rail=page.getByTestId("turniere-filter-rail");
    await show();
    expect(errors).toEqual([]);
    await search.waitFor();
    expect(await page.locator("article").count()).toBe(32);
    expect(await page.locator("article[data-edit=true]").count()).toBe(0);
    await page.clock.install({time:new Date("2026-12-01T10:00:00Z")});
    await page.clock.pauseAt(new Date("2026-12-01T10:10:00Z"));
    await search.fill("Cup 2");
    await rail.getByLabel("Status",{exact:true}).selectOption("LIVE");
    await page.clock.fastForward(550);
    expect(await query()).toEqual({scope:"all",view:"kompakt",sort:"title",q:"Cup 2",status:"live"});
    await show({search:"Cup 2",statusFilter:"LIVE"});
    await search.fill("Week");
    await page.getByTestId("turniere-filter-reset").click();
    await page.clock.fastForward(400);
    expect(await query()).toEqual({scope:"all",view:"kompakt",sort:"title"});
    await show();
    await search.fill("Transient");
    await page.getByTestId("turniere-filter-reset").click();
    await page.clock.fastForward(500);
    expect(await search.inputValue()).toBe("");
    expect(await query()).toEqual({scope:"all",view:"kompakt",sort:"title"});
    await search.fill("On history change");
    await page.evaluate(()=>dispatchEvent(new PopStateEvent("popstate")));
    await page.clock.fastForward(400);
    expect(await paths()).toEqual([]);
    await search.fill("Cup 3");
    await page.clock.fastForward(400);
    expect(await query()).toMatchObject({q:"Cup 3"});
    await search.fill("Cup 31");
    await show({search:"Cup 3"});
    expect(await search.inputValue()).toBe("Cup 31");
    await page.clock.fastForward(400);
    expect(await query()).toMatchObject({q:"Cup 31"});
    await show({search:"Cup 31"});
    await show({search:"Cup 3"});
    const team=rail.getByLabel("Team",{exact:true});
    await team.selectOption("a");
    expect(await query()).toMatchObject({team:"a",q:"Cup 3"});
    await show({teamFilter:"a",canCreate:true});
    expect(await page.locator('article[data-edit="true"]').count()).toBe(16);
    await rail.getByRole("switch").last().focus();
    await page.keyboard.press("Space");
    expect(await query()).toMatchObject({team:"a",visibility:"public"});
    await show({teamUnavailable:true,tournaments:[]});
    expect(await page.locator("article").count()).toBe(0);
    await page.getByText("Teamfilter entfernen").click();
    expect((await query()).team).toBeUndefined();
    await show({tournaments:[]});
    expect(await page.getByText("Noch keine Turniere").count()).toBe(1);
    await show({locationFilter:"expired"});
    expect(await rail.getByLabel("Ort").locator("option:checked").innerText()).toBe("Nicht verfügbar");
    await show({teamFilter:"a",monthParam:"2030-09",publicOnly:true});
    expect(await page.getByRole("status").innerText()).toContain("16 Turniere · 3 Filter aktiv");
    const chip=page.getByRole("link",{name:/Teamfilter entfernen/});
    expect(await chip.innerText()).toContain("W".repeat(90));
    await chip.click();
    expect(await query()).toEqual({scope:"all",month:"2030-09",visibility:"public",view:"kompakt",sort:"title"});
    await page.getByText("Zu den Filtern").focus();
    await page.keyboard.press("Enter");
    expect(await rail.evaluate(el=>el===document.activeElement)).toBe(true);
    mkdirSync("test-results/sce-list-selection",{recursive:true});
    const check=async(width:number,zoom=1)=>{
      await page.setViewportSize({width,height:940});
      await page.evaluate(z=>{document.body.style.zoom=String(z)},zoom);
      const result=await page.evaluate(()=>({
        overflow:document.documentElement.scrollWidth-innerWidth,
        clipped:Array.from(document.querySelectorAll("nav,[role=group],label,section,[data-testid=turniere-filter-rail]"))
          .filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>({tag:el.tagName,id:el.getAttribute("data-testid"),overflow:el.scrollWidth-el.clientWidth})),
        small:Array.from(document.querySelectorAll("select,input,a,[data-sce-binary-setting-row] label, [data-testid=turniere-filter-own-only] label, [data-testid=turniere-filter-public-only] label"))
          .filter(el=>el.clientWidth>0&&el.getBoundingClientRect().height<44).map(el=>el.textContent),
        motion:getComputedStyle(document.querySelector("[data-testid=turniere-tab-all]")!).transitionDuration,
      }));
      expect(result,[width,zoom].join("/")).toEqual({overflow:0,clipped:[],small:[],motion:"0s"});
      if(zoom===1 && [320,1180,2560].includes(width)){
        await page.screenshot({path:"test-results/sce-list-selection/tournament-"+width+".png",fullPage:true});
      }
    };
    for(const width of [320,390,768,1180,1600,2560,3440,5120])await check(width);
    for(const width of [640,768,1180])await check(width,2);
    const bg=()=>rail.evaluate(el=>getComputedStyle(el).backgroundImage);
    expect(await bg()).toContain("linear-gradient");
    await page.emulateMedia({forcedColors:"active"});
    expect(await bg()).toBe("none");
    await page.emulateMedia({forcedColors:"none"});
    await page.evaluate(()=>document.getElementById("root")!.setAttribute("data-sce-theme","dark"));
    expect(await bg()).toBe("none");
    await search.fill("Cup 4");
    await page.evaluate(()=>(window as FixtureWindow).leave());
    await page.clock.fastForward(500);
    expect(await paths()).toEqual([]);
    expect(errors).toEqual([]);
  }finally{await browser.close()}

  // Headless shell cannot host extensions. The governance job installs
  // full Chromium, so exercise tab zoom there, with no host permissions.
  if(process.env.GITHUB_WORKFLOW!=="SCE Design System governance" && !process.env.TOURNAMENT_NATIVE_ZOOM) return;
  const ext=mkdtempSync(resolve(tmpdir(),"tournament-zoom-"));
  try{
    writeFileSync(resolve(ext,"manifest.json"),JSON.stringify({
      manifest_version:3,name:"Tournament fixture zoom",version:"1.0",background:{service_worker:"zoom.js"},
    }));
    writeFileSync(resolve(ext,"zoom.js"),"chrome.runtime.onInstalled.addListener(()=>{});");
    const context=await chromium.launchPersistentContext("",{
      channel:"chromium",headless:true,locale:"de-CH",timezoneId:"Europe/Zurich",viewport:null,reducedMotion:"reduce",
      ignoreDefaultArgs:["--disable-extensions"],
      args:["--window-size=1280,960","--disable-extensions-except="+ext,"--load-extension="+ext],
    });
    try{
      const url="https://tournament.invalid/";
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
      await page.evaluate(()=>(window as FixtureWindow).show({teamFilter:"a"}));
      await page.locator("article").first().waitFor();
      await page.bringToFront();
      const before=await page.evaluate(()=>({w:innerWidth,dpr:devicePixelRatio}));
      expect(await worker.evaluate("(async()=>{const [tab]=await chrome.tabs.query({active:true});await chrome.tabs.setZoom(tab.id,2);return chrome.tabs.getZoom(tab.id)})()")).toBeCloseTo(2,2);
      await page.waitForFunction(({w,dpr})=>Math.abs(2*innerWidth-w)<=2&&Math.abs(devicePixelRatio-2*dpr)<.03,before);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
      const cdp=await context.newCDPSession(page);
      const {data}=await cdp.send("Page.captureScreenshot",{format:"png",fromSurface:true});
      writeFileSync("test-results/sce-list-selection/tournament-native-zoom.png",Buffer.from(data,"base64"));
      expect(await page.getByLabel("Team",{exact:true}).inputValue()).toBe("a");
      expect(await page.getByTestId("turniere-filter-rail").evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
    }finally{await context.close()}
  }finally{rmSync(ext,{recursive:true,force:true})}
},60_000);
