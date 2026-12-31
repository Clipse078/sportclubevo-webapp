// @vitest-environment node
import { tmpdir } from "node:os";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";
import { compile } from "tailwindcss";
import { expect, it } from "vitest";

type FixtureCall = {path:string;status:string|null;offset:number;limit:number;mode:string|null;method:string};
type FixtureWindow = Window & {
  show:(mode:string)=>void;calls:FixtureCall[];hold:string|false;release:()=>void;
  fail:number;drop:boolean;total:number;deny:boolean;wrong:boolean;duplicate:boolean;
};

const binary = process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest = it.skipIf(process.env.GITHUB_WORKFLOW !== "SCE Design System governance" && !existsSync(binary));

browserTest("website directories keep published-only readers, filter focus and page scope",async()=>{
  // Exercise real React, list, badges, table and Tailwind. All actions, data,
  // routing and shell slots are isolated. No live content is changed.
  const bundle=await build({
    write:false,bundle:true,platform:"browser",jsx:"automatic",metafile:true,alias:{"@":resolve(".")},
    define:{"process.env.NODE_ENV":'"production"'},
    plugins:[{name:"news-fixtures",setup(builder){
      builder.onResolve({filter:/^next\/link$|\/(ProductDomainSceIcon|domain-sce-icon-components|ui\/page|ui\/Button|ui\/Dialog)$/},args=>({path:args.path,namespace:"fixture"}));
      builder.onLoad({filter:/.*/,namespace:"fixture"},()=>({loader:"jsx",resolveDir:resolve("."),contents:`
        export default function Link({prefetch,...props}){return <a {...props}/>}
        export const PageSceIcon=()=>null;
        export const ProductDomainSceIcon=()=>null;
        export const SectionCard=({children})=><section>{children}</section>;
        export const EmptyState=({heading,description,action})=><div><h2>{heading}</h2><p>{description}</p>{action}</div>;
        export const Button=({onClick,disabled,loading,children})=><button onClick={onClick} disabled={disabled||loading}>{children}</button>;
        export const Dialog=({open,title,footer})=>open?<div role="dialog" aria-label={title}>{footer}</div>:null;
      `}));
    }}],
    stdin:{loader:"tsx",resolveDir:resolve("."),contents:`
      import {createRoot} from "react-dom/client";
      import Pages from "@/components/admin/pages/WebsitePageList";
      import News from "@/components/admin/news/NewsArticleList";
      const root=createRoot(document.getElementById("root"));
      window.show=mode=>root.render(mode.startsWith("pages")?<Pages key={mode} canDelete={mode==="pages-admin"}/>:<News key={mode} canDelete={mode==="admin"} canPublish={["admin","publisher"].includes(mode)} readOnly={mode==="read"}/>);
      window.calls=[];
      window.total=127;
      window.fetch=async(path,init={})=>{
        const url=new URL(path,location.origin);
        const param=url.searchParams;
        const pages=url.pathname.startsWith("/api/website-pages");
        if(!pages&&!url.pathname.startsWith("/api/news"))throw Error("Unexpected endpoint");
        const status=param.get("status");
        const offset=Number(param.get("offset"));
        const limit=Number(param.get("limit") || "200");
        window.calls.push({path:url.pathname,status,offset,limit,mode:param.get("directory"),method:init.method||"GET"});
        if(init.method==="DELETE"){
          if(window.deny)return new Response(null,{status:403});
          window.total--;
          return new Response(null,{status:204});
        }
        if(init.method==="POST"){
          if(window.drop) throw Error("Lost acknowledgement");
          return Response.json({[pages?"page":"article"]:{id:url.pathname.split("/")[3],status:param.has("action")?"DRAFT":"PUBLISHED"}});
        }
        if(window.fail) return new Response(null,{status:window.fail});
        if(window.hold===status)await new Promise(resolve=>{window.release=resolve});
        const total=status==="ARCHIVED"?0:window.total;
        const articles=Array.from({length:Math.max(0,Math.min(limit,total-offset))},(_,i)=>{
          const n=offset+i+1;
          return {id:"a"+n,title:(status||"Alle")+" Beitrag "+n+(i?"":" "+"W".repeat(108)),slug:"slug-"+n+"x".repeat(i?2:110),
            status:window.wrong?"DRAFT":status||["DRAFT","PUBLISHED","SCHEDULED","IN_REVIEW","ARCHIVED"][i%5],
            updatedAt:"2026-12-20T23:00:00Z",publishedAt:null};
        });
        if(window.duplicate&&articles.length>1)articles[1].id=articles[0].id;
        return Response.json({[pages?"pages":"articles"]:articles,meta:{total,limit,offset}});
      };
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
    await page.route("**/*",route=>route.request().url()==="http://localhost:43272/" ?
      route.fulfill({contentType:"text/html",body:'<!doctype html><html lang="de"><div data-sce-theme="white" id="root"></div></html>'}) : route.abort());
    await page.goto("http://localhost:43272/");
    await page.addStyleTag({content:styles});
    await page.addScriptTag({content:bundle.outputFiles[0]!.text});
    const show=async(mode:string)=>page.evaluate(mode=>(window as FixtureWindow).show(mode),mode);
    const button=(name:string)=>page.getByRole("button",{name,exact:true});
    const rows=page.locator("tbody tr");
    const status=page.getByRole("status").first();
    const last=()=>page.evaluate(()=>(window as FixtureWindow).calls.at(-1));
    const check=async(width:number,zoom=1)=>{
      await page.setViewportSize({width,height:910});
      await page.evaluate(zoom=>{document.body.style.zoom=String(zoom)},zoom);
      const measurement=await page.evaluate(()=>({
        overflow:document.documentElement.scrollWidth-innerWidth,
        min:Math.min(...Array.from(document.querySelectorAll("nav button,[aria-pressed],tbody .sce-icon-button"),el=>el.getBoundingClientRect().height)),
        clipped:Array.from(document.querySelectorAll("tbody td,nav button,[aria-pressed]")).some(el=>el.scrollWidth>el.clientWidth+1 && el.clientWidth>0),
      }));
      expect(measurement.overflow, width+" @"+zoom).toBeLessThanOrEqual(1);
      expect(measurement.min).toBeGreaterThanOrEqual(44);
      expect(measurement.clipped,width+" @"+zoom).toBe(false);
    };
    await show("admin");
    await rows.first().waitFor();
    expect(await rows.count()).toBe(25);
    expect(await rows.first().textContent()).toContain("21.12.2026");
    expect(await last()).toMatchObject({offset:0,limit:25,mode:"publish",status:null});
    expect(await page.getByRole("button",{name:/^Veröffentlichen · .* 4$/}).count()).toBe(0);
    mkdirSync("test-results/sce-list-selection",{recursive:true});
    for(const width of [320,390,768,1180,1440,1600,2560,3440,5120]){
      await check(width);
      if([320,1440].includes(width))await page.screenshot({path:"test-results/sce-list-selection/news-"+width+".png"});
    }
    for(const width of [640,768,1180,1600,2560,3440]) await check(width,2);
    await check(390);
    const group=page.getByRole("group",{name:"Artikelstatus"});
    const gradient=()=>group.evaluate(el=>getComputedStyle(el.parentElement!).backgroundImage);
    const luminance=(color:string)=>color.match(/\d+/g)!.slice(0,3).reduce((sum,n,i)=>{
      const x=Number(n)/255;
      return sum+[.2126,.7152,.0722][i]!*(x<=.04045?x/12.92:((x+.055)/1.055)**2.4);
    },0);
    const checkTones=async()=>{
      const samples=await page.locator("tbody [data-sce-status-tone]").evaluateAll(badges=>{
        const ctx=document.createElement("canvas").getContext("2d",{willReadFrequently:true})!;
        function sample(layers:[string,number][]){
          ctx.fillStyle="#fff";
          ctx.globalAlpha=1;
          ctx.fillRect(0,0,1,1);
          for(const [color,opacity] of layers){
            ctx.globalAlpha=opacity;
            ctx.fillStyle=color;
            ctx.fillRect(0,0,1,1);
          }
          return ctx.getImageData(0,0,1,1).data.slice(0,3).join(" ");
        }
        return badges.slice(0,5).map(badge=>{
          const style=getComputedStyle(badge);
          const opacity=Number(style.opacity);
          if(opacity!==1)throw Error("Faded status");
          return {label:badge.textContent,fg:sample([[style.color,opacity]]),bg:sample([[style.backgroundColor,opacity]])};
        });
      });
      expect(new Set(samples.map(s=>s.label)).size).toBe(5);
      for(const tone of samples){
        const a=luminance(tone.fg), b=luminance(tone.bg);
        expect((Math.max(a,b)+.05)/(Math.min(a,b)+.05),String(tone.label)).toBeGreaterThanOrEqual(4.5);
      }
    };
    await checkTones();
    const foreground=await status.evaluate(el=>getComputedStyle(el).color);
    expect(1.05/(luminance(foreground)+.05)).toBeGreaterThanOrEqual(4.5);
    const copper=await button("Alle").evaluate(el=>getComputedStyle(el).color);
    expect(copper).toBe("rgb(163, 80, 26)");
    for(const stop of ["255 255 255","250 243 238"]){
      expect((luminance(stop)+.05)/(luminance(copper)+.05)).toBeGreaterThanOrEqual(4.5);
    }
    expect(await gradient()).toContain("linear-gradient");
    await page.emulateMedia({forcedColors:"active"});
    expect(await gradient()).toBe("none");
    await page.emulateMedia({forcedColors:"none"});
    await page.evaluate(()=>{document.getElementById("root")!.dataset.sceTheme="dark"});
    expect(await gradient()).toBe("none");
    await checkTones();
    await page.keyboard.press("Tab");
    expect(await button("Alle").evaluate(el=>el===document.activeElement)).toBe(true);
    const next=page.getByRole("navigation",{name:"Artikelseiten oben"}).getByText("Weiter");
    await next.press("Enter");
    await page.getByText("26–50 von 127 Artikeln").waitFor();
    expect(await status.evaluate(el=>el===document.activeElement)).toBe(true);
    expect(await last()).toMatchObject({offset:25});
    await page.evaluate(()=>{(window as FixtureWindow).hold="DRAFT"});
    await button("Entwurf").press("Space");
    await page.waitForFunction(()=>!!(window as FixtureWindow).release);
    expect(await rows.count()).toBe(0);
    expect(await page.evaluate(()=>document.getAnimations().length)).toBe(0);
    await button("Geplant").press("Enter");
    await rows.first().waitFor();
    expect(await last()).toMatchObject({offset:0,status:"SCHEDULED"});
    await page.evaluate(async()=>{(window as FixtureWindow).hold=false;(window as FixtureWindow).release();await new Promise(requestAnimationFrame)});
    expect(await rows.first().textContent()).toContain("SCHEDULED Beitrag 1");
    await button("Archiviert").click();
    await button("Alle Artikel anzeigen").press("Enter");
    await rows.first().waitFor();
    expect(await button("Alle").getAttribute("aria-pressed")).toBe("true");
    await page.evaluate(()=>{(window as FixtureWindow).fail=403});
    await button("News aktualisieren").click();
    await page.getByText(/Zugriff geändert/).waitFor();
    expect(await rows.count()).toBe(0);
    await page.evaluate(()=>{(window as FixtureWindow).fail=0});
    await button("Erneut laden").press("Enter");
    await rows.first().waitFor();
    await page.evaluate(()=>{(window as FixtureWindow).drop=true});
    await page.getByRole("button",{name:/^Veröffentlichen ·/}).first().press("Enter");
    await page.getByText(/Änderung nicht bestätigt/).waitFor();
    await rows.first().waitFor();
    expect(await page.evaluate(()=>(window as FixtureWindow).calls.filter(c=>c.method==="POST").length)).toBe(1);
    await page.evaluate(()=>{(window as FixtureWindow).total=26;(window as FixtureWindow).deny=true});
    await next.press("Enter");
    await page.getByText("26–26 von 26 Artikeln").waitFor();
    await page.getByRole("button",{name:/^Endgültig löschen ·/}).press("Enter");
    await button("Endgültig löschen").press("Enter");
    await page.getByText(/Keine Berechtigung/).waitFor();
    expect(await rows.count()).toBe(1);
    await page.evaluate(()=>{(window as FixtureWindow).deny=false});
    await button("Endgültig löschen").press("Enter");
    await page.getByText("1–25 von 25 Artikeln").waitFor();
    expect(await next.count()).toBe(0);
    await show("editor");
    await page.waitForFunction(()=>(window as FixtureWindow).calls.at(-1)!.mode==="edit");
    await rows.first().waitFor();
    expect(await page.getByRole("link",{name:/^Bearbeiten ·/}).count()).toBe(25);
    expect(await rows.getByRole("button").count()).toBe(0);
    await page.evaluate(()=>{(window as FixtureWindow).wrong=true});
    await show("read");
    await button("Erneut laden").waitFor();
    expect(await rows.count()).toBe(0);
    expect(await group.count()).toBe(0);
    expect(await last()).toMatchObject({mode:"read",status:"PUBLISHED"});
    await page.evaluate(()=>{(window as FixtureWindow).wrong=false});
    await button("Erneut laden").press("Enter");
    await rows.first().waitFor();
    expect(await rows.locator("button,a").count()).toBe(0);
    await page.evaluate(()=>{
      const state=window as FixtureWindow;
      state.total=127;
      state.drop=false;
      document.getElementById("root")!.dataset.sceTheme="white";
    });
    await show("pages-admin");
    const table=page.getByRole("table",{name:"Seiten"});
    await table.waitFor();
    expect(await last()).toMatchObject({path:"/api/website-pages",mode:"publish",limit:25});
    await checkTones();
    const builder=page.getByRole("link",{name:/^Page Builder · /});
    expect(await builder.count()).toBe(25);
    expect(await builder.first().getAttribute("href")).toBe("/dashboard/website/pages/a1/builder");
    for(const width of [320,390,768,1180,1440,1600,2560,3440,5120]){
      await check(width);
      if([320,1440].includes(width))await page.screenshot({path:"test-results/sce-list-selection/website-pages-"+width+".png"});
    }
    await check(640,2);
    await check(768,2);
    await check(320);
    await page.getByRole("navigation",{name:"Seitennavigation unten"}).getByText("Weiter").press("Enter");
    await page.getByText("26–50 von 127 Seiten").waitFor();
    expect(await builder.first().getAttribute("href")).toBe("/dashboard/website/pages/a26/builder");
    await page.getByRole("button",{name:/^Veröffentlichen ·/}).first().press("Enter");
    await page.getByText("Seite veröffentlicht.").waitFor();
    await table.waitFor();
    expect(await page.evaluate(()=>(window as FixtureWindow).calls.at(-2))).toMatchObject({method:"POST",path:"/api/website-pages/a26/publish"});
    await button("Archiviert").press("Enter");
    await button("Alle Seiten anzeigen").press("Enter");
    await table.waitFor();
    expect(await last()).toMatchObject({status:null,offset:0});
    await show("pages-manager");
    await page.waitForFunction(()=>document.querySelectorAll('a[title="Page Builder"]').length===25&&!document.querySelector('[title="Endgültig löschen"]'));
    expect(await table.getByRole("button",{name:/^Endgültig löschen/}).count()).toBe(0);
    await page.evaluate(()=>{(window as FixtureWindow).duplicate=true});
    await button("Seiten aktualisieren").press("Enter");
    await button("Erneut laden").waitFor();
    expect(await rows.count()).toBe(0);
    await page.evaluate(()=>{(window as FixtureWindow).duplicate=false});
    await button("Erneut laden").press("Enter");
    await table.waitFor();
    expect(await builder.count()).toBe(25);
    expect(errors).toEqual([]);
  }finally{await browser.close()}

  // Headless shell cannot host extensions. The governance job installs
  // full Chromium, so exercise tab zoom there, with no host permissions.
  if(process.env.GITHUB_WORKFLOW!=="SCE Design System governance" && !process.env.NEWS_NATIVE_ZOOM) return;
  const ext=mkdtempSync(resolve(tmpdir(),"news-zoom-"));
  try{
    writeFileSync(resolve(ext,"manifest.json"),JSON.stringify({
      manifest_version:3,name:"News fixture zoom",version:"1.0",background:{service_worker:"zoom.js"},
    }));
    writeFileSync(resolve(ext,"zoom.js"),"chrome.runtime.onInstalled.addListener(()=>{});");
    const context=await chromium.launchPersistentContext("",{
      channel:"chromium",headless:true,locale:"de-CH",timezoneId:"Europe/Zurich",viewport:null,reducedMotion:"reduce",
      ignoreDefaultArgs:["--disable-extensions"],
      args:["--window-size=1280,960","--disable-extensions-except="+ext,"--load-extension="+ext],
    });
    try{
      const url="https://weekly-news.invalid/";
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
      await page.evaluate(()=>(window as FixtureWindow).show("admin"));
      await page.getByRole("table").waitFor();
      await page.bringToFront();
      const before=await page.evaluate(()=>({w:innerWidth,dpr:devicePixelRatio}));
      expect(await worker.evaluate("(async()=>{const [tab]=await chrome.tabs.query({active:true});await chrome.tabs.setZoom(tab.id,2);return chrome.tabs.getZoom(tab.id)})()")).toBeCloseTo(2,2);
      await page.waitForFunction(({w,dpr})=>Math.abs(2*innerWidth-w)<=2&&Math.abs(devicePixelRatio-2*dpr)<.03,before);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
      expect(await page.locator("tbody tr").first().textContent()).toContain("21.12.2026");
      const cdp=await context.newCDPSession(page);
      const {data}=await cdp.send("Page.captureScreenshot",{format:"png",fromSurface:true});
      writeFileSync("test-results/sce-list-selection/news-native-zoom.png",Buffer.from(data,"base64"));
      await page.getByRole("button",{name:"Geplant",exact:true}).press("Enter");
      await page.getByText(/SCHEDULED Beitrag 1 /).first().waitFor();
      await page.evaluate(()=>(window as FixtureWindow).show("pages-admin"));
      await page.getByRole("table",{name:"Seiten"}).waitFor();
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
      const shot=await cdp.send("Page.captureScreenshot",{format:"png",fromSurface:true});
      writeFileSync("test-results/sce-list-selection/pages-native-zoom.png",Buffer.from(shot.data,"base64"));
    }finally{await context.close()}
  }finally{rmSync(ext,{recursive:true,force:true})}
},60_000);
