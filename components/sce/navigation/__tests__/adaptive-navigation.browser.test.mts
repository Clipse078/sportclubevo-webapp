// @vitest-environment node
import {existsSync,readFileSync} from "node:fs";
import {build} from "esbuild";
import {chromium} from "playwright";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import {expect,it} from "vitest";

const executablePath=process.env.SCE_TEST_CHROMIUM_EXECUTABLE||chromium.executablePath();
const browserTest=it.skipIf(!process.env.SCE_TEST_CHROMIUM_EXECUTABLE&&!existsSync(executablePath));
type FixtureWindow=Window&{limited:()=>void};
browserTest("CR084 responsive navigation reserves content space and remains stable across routes, resize and reduced permissions",async()=>{
  const result=await build({bundle:true,write:false,jsx:"automatic",platform:"browser",define:{"process.env.NODE_ENV":'"production"'},
    plugins:[{name:"synthetic-route",setup(b){
      b.onResolve({filter:/^@\/components\/sce\/navigation\/IntentLink$/},()=>({path:"fixture-link",namespace:"fixture"}));
      b.onLoad({filter:/.*/,namespace:"fixture"},()=>({loader:"tsx",resolveDir:process.cwd(),contents:`
        export default function Link({href,onClick,...props}){
          return <a {...props} href={href} onClick={e=>{e.preventDefault();onClick?.(e);window.fixtureNavigate(href)}}/>
        }
      `}));
    }}],
    stdin:{loader:"tsx",resolveDir:process.cwd(),contents:`
      import {createRoot} from "react-dom/client";
      import {useState} from "react";
      import {AdaptiveNavigationSurface} from "./components/sce/navigation/AdaptiveNavigationSurface";
      import {NavigationSearchLauncher} from "./components/sce/navigation/NavigationSearchLauncher";
      import {adaptiveClubNavigation} from "./lib/nav/adaptive-club-navigation";
      import {buildAppNavigationModelForUser,resolveActiveAppNavigation,buildNavigationHref} from "./lib/nav/app-navigation-model";
      import {PERMISSIONS} from "./lib/permissions/permissions";
      const labels={navigation:"Navigation",areas:"Vereinsbereiche",expand:"Navigation ausklappen",collapse:"Navigation einklappen",dashboard:"Dashboard",overview:"Übersicht",personal:"Meine Aufgaben",tasks:"Aufgaben",planning:"Planung",more:"Mehr",mobile:"Mobile Hauptnavigation",close:"Navigation schliessen",submenu:"Untermenü"};
      function Fixture(){
        const [location,setLocation]=useState("/dashboard?season=2026%2F2027"),[moreOpen,setMoreOpen]=useState(false),[limited,setLimited]=useState(false);
        window.fixtureNavigate=setLocation;window.limited=()=>{setLimited(true);setMoreOpen(false)};
        const [pathname,query]=location.split("?"),search=new URLSearchParams(query);
        const model=buildAppNavigationModelForUser(limited?[]:Object.values(PERMISSIONS),"club",{personalActionsModule:true,vereinsleitungWorkspace:!limited});
        const navigation=adaptiveClubNavigation(model,true,!limited),active=resolveActiveAppNavigation(pathname,model,search);
        return <div data-sce-modal-background data-sce-adaptive-club className="sce-authenticated-app-shell sce-app-shell-global-nav" style={{display:"flex",minHeight:"100vh",flexDirection:"column"}}>
          <div className="sce-authenticated-sticky-shell-chrome">
            <div className="synthetic-safety">Synthetic STAGE safety notice</div>
            <header className="sce-global-app-header sce-adaptive-header"><strong>Test club</strong>
              <NavigationSearchLauncher domains={model.domains} permissionKeys={Object.values(PERMISSIONS)} domainLabel={d=>d.fallbackLabel} resolveHref={href=>buildNavigationHref(href,search.get("season"))} navigate={setLocation} beforeOpen={()=>setMoreOpen(false)} underlayOpen={()=>Boolean(document.querySelector('.sce-adaptive-navigation[data-more-open="true"]'))}/></header>
            <AdaptiveNavigationSurface key={String(limited)} {...{navigation,active,pathname,search,labels,moreOpen}} onMoreChange={setMoreOpen}
              resolveHref={href=>buildNavigationHref(href,search.get("season"))} domainLabel={d=>d.id==="club"?"Verein":d.fallbackLabel}/>
          </div>
          <main className="sce-app-main-with-mobile-nav" style={{minHeight:"1900px",minWidth:0,padding:16}}><h1>Arbeitsbereich</h1><button type="button">Inhalt</button></main>
        </div>
      }
      createRoot(document.getElementById("root")).render(<Fixture/>);
    `}});
  const root=(await postcss([tailwind({optimize:{minify:true}})]).process(readFileSync("app/globals.css","utf8"),{from:process.cwd()+"/app/globals.css"})).css;
  const css=["authenticated-shell","global-app-navigation","adaptive-club-navigation"].map(name=>readFileSync("app/(admin)/"+name+".css","utf8")).join("\n");
  const browser=await chromium.launch({executablePath,headless:true});
  try{
    const page=await browser.newPage({locale:"de-CH",viewport:{width:1440,height:900}});
    const errors:string[]=[];page.on("pageerror",e=>errors.push(e.message));await page.route("**/*",route=>route.abort());
    await page.setContent('<!doctype html><html lang="de"><body><div id="root"></div></body></html>');
    await page.addStyleTag({content:css+`
      *{box-sizing:border-box}body{margin:0;font:15px system-ui}button{font:inherit;border:0;background:none;color:inherit}a{color:inherit}
      :root{--sce-primary:#a3501a;--foreground:#18304a;--surface:white;--surface-2:#f5f6f7;--border:#d8dde2;--text-2:#52647a;--sce-app-chrome:white;--sce-app-background:white;--sce-app-background-image:none;--sce-warm-canvas:white;--sce-sand:#f7eee5;--sce-focus-ring-color:#a3501a}
      .synthetic-safety{height:28px;background:#fff4d6;padding:4px 12px}
    `});
    await page.addScriptTag({content:result.outputFiles[0]!.text});page.setDefaultTimeout(6000);
    const sidebar=page.getByRole("complementary",{name:"Navigation"}),club=sidebar.getByRole("button",{name:"Verein",exact:true});
    await club.waitFor(); const main=page.getByRole("main");
    const noOverflow=async()=>expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
    const geometry=async(inset:number)=>{
      await expect.poll(async()=>Math.round((await sidebar.boundingBox())!.width)).toBe(inset);
      await expect.poll(async()=>Math.round((await main.boundingBox())!.x)).toBe(inset);
      expect(await sidebar.evaluate(el=>el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(901);
      await noOverflow();
    };
    await geometry(252);
    await club.click();const teams=sidebar.getByRole("link",{name:"Personen & Teams"});
    await teams.hover();await main.getByRole("button",{name:"Inhalt"}).click();expect(await club.getAttribute("aria-expanded")).toBe("true");
    await teams.click();expect(await club.getAttribute("aria-expanded")).toBe("true");
    expect(await teams.getAttribute("aria-current")).toBe("page");
    await page.evaluate(()=>window.scrollTo(0,400));await geometry(252);
    expect(await sidebar.evaluate(el=>el.getBoundingClientRect().top)).toBeGreaterThanOrEqual(90);
    await sidebar.getByRole("button",{name:"Navigation einklappen"}).click();await geometry(72);
    await club.focus();await page.keyboard.press("Enter");await geometry(252);
    for(const width of [1200,1280,1920,3440,5120]){await page.setViewportSize({width,height:900});await geometry(252)}
    await sidebar.getByRole("button",{name:"Navigation einklappen"}).click();
    for(const width of [768,1024]){await page.setViewportSize({width,height:900});await geometry(72)}
    await sidebar.getByRole("button",{name:"Navigation ausklappen"}).click();await geometry(252);
    const railResize=page.locator(".sce-rail-resize");
    await railResize.focus();await page.keyboard.press("ArrowRight");await geometry(260);
    await expect.poll(()=>page.locator("html").evaluate(el=>el.style.getPropertyValue("--sce-user-rail-width"))).toBe("260px");
    await page.setViewportSize({width:390,height:844});
    const mobile=page.getByRole("navigation",{name:labelsMobile()});
    await mobile.getByRole("button",{name:"Mehr"}).waitFor();
    expect(await sidebar.isVisible()).toBe(false);await noOverflow();
    await page.locator(".sce-adaptive-sidebar .sce-adaptive-tree").waitFor({state:"detached"});
    await railResize.waitFor({state:"detached"});
    await expect.poll(()=>page.locator("html").evaluate(el=>el.style.getPropertyValue("--sce-user-rail-width"))).toBe("");
    await page.setViewportSize({width:390,height:540});
    expect(await railResize.count()).toBe(0);
    expect(await page.locator("html").evaluate(el=>el.style.getPropertyValue("--sce-user-rail-width"))).toBe("");
    await page.setViewportSize({width:390,height:844});
    expect(await mobile.getByRole("link").allTextContents()).toEqual(["Übersicht","Planung","Aufgaben"]);
    await mobile.getByRole("button",{name:"Mehr"}).click();
    const more=page.getByRole("region",{name:"Navigation"});
    await expect.poll(()=>more.getByRole("button",{name:"Navigation schliessen"}).evaluate(el=>document.activeElement===el)).toBe(true);
    expect(await main.isVisible()).toBe(false);
    expect(await page.locator("html").getAttribute("data-sce-adaptive-more-open")).toBe("true");
    expect(await page.locator("html").evaluate(el=>getComputedStyle(el).overflowY)).toBe("hidden");
    // Exercise the exact native dialog and retained phone drawer together,
    // under real compiled Tailwind rules rather than jsdom modal mocks.
    const rootStyle=await page.addStyleTag({content:root});
    await rootStyle.evaluate(el=>document.head.prepend(el));
    const searchTrigger=page.getByRole("button",{name:"Verein durchsuchen"});
    const searchDialog=page.getByRole("dialog",{name:"Verein durchsuchen"});
    await searchTrigger.click();await searchDialog.getByRole("combobox").waitFor();
    expect(await searchDialog.evaluate(el=>el.matches(":modal")&&getComputedStyle(el).visibility==="visible")).toBe(true);
    const searchScroll=searchDialog.getByTestId("navigation-search-scroll");
    const searchField=searchDialog.getByRole("combobox");
    expect(await searchScroll.evaluate(el=>({contain:getComputedStyle(el).contain,overflow:getComputedStyle(el).overflowY}))).toEqual({contain:"strict",overflow:"auto"});
    const fieldTop=(await searchField.boundingBox())!.y;
    // Short phone viewports approximate the available area with a keyboard open.
    for (const width of [390,320]) {
      await page.setViewportSize({width,height:340});
      expect(await searchScroll.evaluate(el=>el.clientHeight>0&&el.scrollHeight>el.clientHeight)).toBe(true);
      await searchScroll.evaluate(el=>{el.scrollTop=el.scrollHeight});
      expect(await searchScroll.evaluate(el=>el.scrollTop)).toBeGreaterThan(0);
      expect((await searchField.boundingBox())!.y).toBe(fieldTop);
      expect(await searchField.evaluate(el=>el===document.activeElement)).toBe(true);
      await noOverflow();
    }
    await page.setViewportSize({width:390,height:844});
    await more.waitFor({state:"detached"});
    const cachedDrawer=page.locator(".sce-adaptive-mobile-more");
    expect(await cachedDrawer.count()).toBe(1);
    expect(await cachedDrawer.isVisible()).toBe(false);
    expect(await cachedDrawer.getAttribute("inert")).not.toBeNull();
    expect(await cachedDrawer.getAttribute("aria-hidden")).toBe("true");
    expect(await cachedDrawer.evaluate(el=>{const style=getComputedStyle(el);return {hasLayout:el.getBoundingClientRect().width>0,visibility:style.visibility,pointerEvents:style.pointerEvents}})).toEqual({hasLayout:true,visibility:"hidden",pointerEvents:"none"});
    await page.keyboard.press("Escape");await searchDialog.waitFor({state:"hidden"});
    expect(await searchTrigger.evaluate(el=>el===document.activeElement)).toBe(true);
    const rawSearch=page.locator('dialog[aria-label="Verein durchsuchen"]');
    expect(await searchDialog.count()).toBe(0);
    expect(await rawSearch.evaluate(el=>{const modal=el as HTMLDialogElement,previous=document.activeElement;modal.querySelector("input")?.focus({preventScroll:true});const style=getComputedStyle(modal);return {open:modal.open,display:style.display,hasLayout:modal.getBoundingClientRect().width>0,focusUnchanged:previous===document.activeElement}})).toEqual({open:false,display:"none",hasLayout:false,focusUnchanged:true});
    expect(await main.isVisible()).toBe(true);
    expect(await page.locator("html").getAttribute("data-sce-adaptive-more-open")).toBeNull();
    expect(await page.locator("html").evaluate(el=>getComputedStyle(el).overflowY)).not.toBe("hidden");
    await rootStyle.evaluate(el=>{el.parentNode?.removeChild(el);});await rootStyle.dispose();
    await mobile.getByRole("button",{name:"Mehr"}).click();await more.waitFor();
    // Crossing the phone breakpoint closes More and transfers focus to the
    // visible tablet control. Returning to a phone must not resurrect it.
    await page.setViewportSize({width:1024,height:900});
    await expect.poll(()=>more.count()).toBe(0);
    await club.waitFor();expect(await club.getAttribute("aria-expanded")).toBe("true");
    await teams.waitFor();
    await expect.poll(()=>sidebar.getByRole("button",{name:"Navigation einklappen"}).evaluate(el=>document.activeElement===el)).toBe(true);
    await geometry(260);
    await railResize.focus();await page.keyboard.press("Enter");await geometry(252);
    expect(await main.isVisible()).toBe(true);
    expect(await page.locator("html").getAttribute("data-sce-adaptive-more-open")).toBeNull();
    await page.setViewportSize({width:390,height:844});
    await mobile.getByRole("button",{name:"Mehr"}).waitFor();
    expect(await mobile.getByRole("button",{name:"Mehr"}).getAttribute("aria-expanded")).toBe("false");
    expect(await more.count()).toBe(0);
    await mobile.getByRole("button",{name:"Mehr"}).click();
    await page.setViewportSize({width:320,height:780});await noOverflow();
    // Escape works even when focus moves outside the More region onto a persistent tab.
    await mobile.getByRole("link",{name:"Übersicht"}).focus();
    expect(await mobile.isVisible()).toBe(true);await page.keyboard.press("Escape");await expect.poll(()=>more.count()).toBe(0);
    expect(await mobile.getByRole("button",{name:"Mehr"}).evaluate(el=>document.activeElement===el)).toBe(true);
    const hiddenPanel=page.locator(".sce-adaptive-mobile-more");
    expect(await hiddenPanel.count()).toBe(1);
    expect(await hiddenPanel.isVisible()).toBe(false);
    expect(await hiddenPanel.getAttribute("inert")).not.toBeNull();
    expect(await hiddenPanel.getAttribute("aria-hidden")).toBe("true");
    expect(await hiddenPanel.evaluate(el=>{
      const previous=document.activeElement,style=getComputedStyle(el);
      el.querySelector("button")?.focus({preventScroll:true});
      return {hasLayout:el.getBoundingClientRect().width>0,visibility:style.visibility,pointerEvents:style.pointerEvents,focusUnchanged:previous===document.activeElement};
    })).toEqual({hasLayout:true,visibility:"hidden",pointerEvents:"none",focusUnchanged:true});
    const originalPanel=await hiddenPanel.elementHandle();
    await mobile.getByRole("button",{name:"Mehr"}).click();
    expect(await more.isVisible()).toBe(true);
    expect(await originalPanel?.evaluate(el=>el===document.querySelector(".sce-adaptive-mobile-more"))).toBe(true);
    expect(await hiddenPanel.getAttribute("inert")).toBeNull();
    expect(await hiddenPanel.getAttribute("aria-hidden")).toBeNull();
    await originalPanel?.dispose();
    await page.evaluate(()=>(window as unknown as FixtureWindow).limited());
    await expect.poll(()=>mobile.getByRole("link").allTextContents()).toEqual(["Übersicht","Aufgaben"]);
    await mobile.getByRole("button",{name:"Mehr"}).click();expect(await more.getByRole("button",{name:"Administration"}).count()).toBe(0);
    expect(await more.getByText("Finanzen",{exact:true}).count()).toBe(0);
    await noOverflow();expect(errors).toEqual([]);
  }finally{await browser.close()}
},45000);
function labelsMobile(){return "Mobile Hauptnavigation"}
