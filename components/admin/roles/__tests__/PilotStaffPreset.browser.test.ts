// @vitest-environment node
type BrowserFixture = Window & { posts: {permissionKeys:string[]; name:string; isActive:boolean}[]; rejectNext:boolean; show(mode:string):void };
import { compile } from "tailwindcss";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";
import { expect, it } from "vitest";
import { PILOT_STAFF_PERMISSION_KEYS } from "@/lib/roles/pilot-staff-preset";

const executable = process.env.SCE_FIXTURE_CHROMIUM_EXECUTABLE;
const browserTest = it.skipIf(!executable && !process.env.GITHUB_ACTIONS && !existsSync(chromium.executablePath()));
const folder = resolve("components/admin/roles");

browserTest("Club Staff preparation, exact review and explicit create stay usable and delegation-scoped", async () => {
  const bundle = await build({
    alias: { "@": resolve(".") }, bundle: true, write: false, metafile: true, platform: "browser", jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    stdin: { loader: "tsx", resolveDir: folder, contents: `
      import { createRoot } from "react-dom/client";
      import CreateTenantRoleForm from "./CreateTenantRoleForm";
      import { PERMISSIONS } from "@/lib/permissions/permissions";
      import { PILOT_STAFF_PERMISSION_KEYS } from "@/lib/roles/pilot-staff-preset";
      const root = createRoot(document.getElementById("root"));
      const all = Object.values(PERMISSIONS);
      const moduleFor=key=>key.startsWith("planning.allocations.")?"TRAININGS":key.split(".")[0].toUpperCase();
      const groups = [...new Set(all.map(moduleFor))].map(module=>({module,permissions:all.filter(k=>moduleFor(k)===module).map(key=>({id:key,key,name:key,module}))}));
      let counter=0;
      window.posts=[];
      window.rejectNext=false;
      window.fetch=async (url, init)=>{
        if(url!=="/api/tenant/roles" || init.method!=="POST") throw Error("Unexpected network");
        window.posts.push(JSON.parse(init.body));
        if(window.rejectNext){window.rejectNext=false;return {ok:false,json:async()=>({error:"Fixture-Zugriff verweigert"})}}
        return {ok:true,json:async()=>({role:{id:"fixture-role"}})};
      };
      window.show=(mode)=>root.render(<CreateTenantRoleForm key={++counter} moduleGroups={groups} actorDelegatablePermissionKeys={mode==="partial"?["teams.view","teams.manage","consent.media.view"]:mode==="empty"?[]:all} onSuccess={id=>document.body.dataset.saved=id} />);
      window.show("full");
    ` },
    // Only unrelated advanced matrix/summary and framework navigation are fixture
    // substitutes. The preset, real form state/requests, SectionCard, stepper,
    // permission metadata, exact disclosure and catalog/delegation helpers run.
    plugins: [{ name: "fixture-dependencies", setup(builder) {
      builder.onResolve({ filter: /^(next\/navigation|@\/components\/admin\/roles\/(PermissionMatrixFields|RolePermissionPreviewPanel)|@\/lib\/roles\/nav-permission-presentation|@\/components\/ui\/SwitchToggle)$/ }, args=>({path:args.path,namespace:"fixture"}));
      builder.onLoad({ filter: /.*/, namespace: "fixture" }, args=>({
        loader:"jsx",resolveDir:folder,contents:args.path==="next/navigation"
          ? 'export const useRouter=()=>({push(){},refresh(){}});'
          : args.path.endsWith("nav-permission-presentation")
            ? 'export const buildNavPermissionPresentationFromModuleGroups=()=>({});export const buildNavPermissionSummary=(_p,s)=>[{label:"Ausgewählt",modules:[String(s.size)+" Rechte"]}];'
            : args.path.endsWith("SwitchToggle")
              ? 'import React from "react";export function SwitchToggle({id,label,checked,onChange}){return <label htmlFor={id}>{label}<button id={id} type="button" role="switch" aria-checked={checked} onClick={()=>onChange(!checked)}>Aktiv</button></label>}'
              : 'import React from "react";export default function Fixture(){return <div className="rounded-lg border p-3 text-sm">Erweiterte Ansicht</div>}'
      }));
    } }],
  });
  const tailwind = ["theme","preflight","utilities"].map(part=>readFileSync(resolve("node_modules/tailwindcss",part+".css"),"utf8")).join("\n");
  const compiler = await compile(tailwind);
  const sources = Object.keys(bundle.metafile.inputs).filter(path=>/^(components|lib)\//.test(path))
    .map(path=>readFileSync(resolve(path),"utf8")).join(" ");
  const css = compiler.build(sources.split(/[\s"<>\x60']+/));
  const styles=css+"\n"+readFileSync("app/globals.css","utf8").replace(/^@import[^;]+;/gm,"")+"\n"+readFileSync("app/warm-layout.css","utf8")+"\nbody{padding:12px}#root{max-width:1180px;margin-inline:auto;min-width:0}";
  const html='<!doctype html><html lang="de"><body class="sce-warm-layout" data-sce-theme="white"><div id="root"></div></body></html>';
  mkdirSync("test-results/pilot-role-preset",{recursive:true});
  const browser=await chromium.launch({executablePath:executable||undefined});
  try{
    const page=await browser.newPage({ locale:"de-CH",reducedMotion:"reduce" });
    const errors:string[]=[];
    page.on("pageerror",e=>errors.push(e.message));
    await page.route("**/*",route=>{errors.push(route.request().url());return route.abort()});
    await page.setContent(html);
    await page.addStyleTag({content:styles});
    await page.addScriptTag({content:bundle.outputFiles[0]!.text});
    const usePreset=page.getByRole("button",{name:"Vorlage prüfen"});
    await usePreset.waitFor();
    expect(await page.getByLabel("Rollenname").isVisible()).toBe(false);
    for(const width of [320,390,768,1180,1600,2560,3440,5120]){
      await page.setViewportSize({width,height:900});
      await usePreset.waitFor();
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
      expect((await usePreset.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      if (width===320||width===1180) await page.screenshot({path:"test-results/pilot-role-preset/preset-"+width+".png",fullPage:true});
    }
    await page.setViewportSize({width:390,height:844});
    await page.evaluate(()=>{document.body.style.zoom="2"});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
    await page.evaluate(()=>{document.body.style.zoom="1"});
    await usePreset.focus();
    await page.keyboard.press("Enter");
    await page.getByText("Die Rolle wird ohne Personenzuweisungen erstellt.",{exact:false}).waitFor();
    expect(await page.evaluate(()=>document.activeElement?.getAttribute("aria-label"))).toBe("Rolle überprüfen");
    expect(await page.evaluate(()=>(window as typeof window & BrowserFixture).posts.length)).toBe(0);
    const details=page.getByText("Alle "+PILOT_STAFF_PERMISSION_KEYS.length+" ausgewählten Rechte prüfen");
    await details.click();
    expect(await page.getByText("Teams verwalten",{exact:true}).count()).toBe(1);
    expect(await page.getByText("Teamkommunikation ansehen",{exact:true}).count()).toBe(1);
    expect(await page.getByText("Vereinskommunikation ansehen",{exact:true}).count()).toBe(1);
    for(const width of [320,390,768,1180,1600,2560,3440,5120]){
      await page.setViewportSize({width,height:900});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
    }
    await page.setViewportSize({width:320,height:900});
    await page.screenshot({path:"test-results/pilot-role-preset/review-320.png",fullPage:true});
    await page.evaluate(()=>{(window as typeof window & BrowserFixture).rejectNext=true});
    await page.getByRole("button",{name:"Rolle erstellen",exact:true}).click();
    await page.getByRole("alert").filter({hasText:"Fixture-Zugriff verweigert"}).waitFor();
    await page.getByRole("button",{name:"Rolle erstellen",exact:true}).click();
    await page.waitForFunction(()=>document.body.dataset.saved==="fixture-role");
    const posts=await page.evaluate(()=>(window as typeof window & BrowserFixture).posts);
    expect(posts).toHaveLength(2);
    expect(posts[0]).toEqual(posts[1]);
    expect(posts[1]).toMatchObject({name:"Club Staff",isActive:true,permissionKeys:PILOT_STAFF_PERMISSION_KEYS});
    expect(posts[1]).not.toHaveProperty("userIds");
    await page.evaluate(()=>(window as typeof window & BrowserFixture).show("partial"));
    await page.getByText("2 von "+PILOT_STAFF_PERMISSION_KEYS.length+" Rechten").waitFor();
    await page.getByRole("button",{name:"Vorlage prüfen"}).click();
    await page.getByRole("button",{name:"Rolle erstellen",exact:true}).click();
    await page.waitForFunction(()=>(window as typeof window & BrowserFixture).posts.length===3);
    expect((await page.evaluate(()=>(window as typeof window & BrowserFixture).posts[2])).permissionKeys).toEqual(["teams.view","teams.manage"]);
    await page.evaluate(()=>(window as typeof window & BrowserFixture).show("empty"));
    await page.getByText("0 von "+PILOT_STAFF_PERMISSION_KEYS.length+" Rechten").waitFor();
    expect(await usePreset.isDisabled()).toBe(true);
    await page.getByRole("button",{name:"Individuelle Rolle erstellen"}).click();
    await page.getByLabel("Rollenname").fill("Sonderaufgabe");
    expect(await page.getByRole("button",{name:"Weiter zu Berechtigungen"}).isVisible()).toBe(true);
    expect(await page.evaluate(()=>(window as typeof window & BrowserFixture).posts.length)).toBe(3);
    expect(errors).toEqual([]);
  } finally {await browser.close()}

  if (!process.env.GITHUB_ACTIONS || executable) return;
  const extension=mkdtempSync(resolve(tmpdir(),"pilot-role-zoom-"));
  try {
    writeFileSync(resolve(extension,"manifest.json"),JSON.stringify({manifest_version:3,name:"Role fixture zoom",version:"1.0",background:{service_worker:"zoom.js"}}));
    writeFileSync(resolve(extension,"zoom.js"),"chrome.runtime.onInstalled.addListener(()=>{});");
    const ctx=await chromium.launchPersistentContext("",{channel:"chromium",headless:true,viewport:null,reducedMotion:"reduce",ignoreDefaultArgs:["--disable-extensions"],args:["--window-size=1280,960","--disable-extensions-except="+extension,"--load-extension="+extension]});
    try {
      const url="https://role-fixture.invalid/";
      await ctx.route("**/*",route=>route.request().url()===url&&route.request().isNavigationRequest()?route.fulfill({contentType:"text/html",body:html}):route.abort());
      const worker=ctx.serviceWorkers()[0]??await ctx.waitForEvent("serviceworker",{timeout:8000});
      const page=ctx.pages()[0]??await ctx.newPage();
      await page.goto(url);
      await page.addStyleTag({content:styles});await page.addScriptTag({content:bundle.outputFiles[0]!.text});
      await page.getByRole("button",{name:"Vorlage prüfen"}).waitFor();
      await page.bringToFront();
      const before=await page.evaluate(()=>({w:innerWidth,dpr:devicePixelRatio}));
      expect(await worker.evaluate("(async()=>{const [tab]=await chrome.tabs.query({active:true});await chrome.tabs.setZoom(tab.id,2);return chrome.tabs.getZoom(tab.id)})()")).toBeCloseTo(2,2);
      await page.waitForFunction(({w,dpr})=>Math.abs(2*innerWidth-w)<=2&&Math.abs(devicePixelRatio-2*dpr)<.03,before);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
      await page.getByRole("button",{name:"Vorlage prüfen"}).click();
      expect(await page.getByRole("button",{name:"Rolle erstellen",exact:true}).isVisible()).toBe(true);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
      const cdp=await ctx.newCDPSession(page);const {data}=await cdp.send("Page.captureScreenshot",{format:"png",fromSurface:true});
      writeFileSync("test-results/pilot-role-preset/review-native-zoom.png",Buffer.from(data,"base64"));
    } finally {await ctx.close()}
  }finally{rmSync(extension,{recursive:true,force:true})}
},60_000);
