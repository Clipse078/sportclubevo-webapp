import {existsSync} from "node:fs";
import {resolve} from "node:path";
import {chromium} from "playwright";
import {expect,it} from "vitest";

// Design governance runs independently of disposable consent-history DDL.
const executablePath=[chromium.executablePath(),"/usr/bin/google-chrome","/usr/bin/chromium"].find(existsSync);

async function bundleStyles(){
 const {build}=await import("vite");
 const entry=resolve("synthetic-shared-focus.ts");
 const result=await build({
  configFile:false,publicDir:false,logLevel:"error",
  resolve:{alias:{"@":resolve(".")}},
  plugins:[{
   name:"synthetic-shared-focus",
   resolveId(id){if(id===entry)return entry;},
   load(id){if(id===entry)return `import "@/app/globals.css";import "@/app/warm-layout.css";`;},
  }],
  build:{write:false,cssCodeSplit:false,rollupOptions:{input:entry}},
 });
 const output=Array.isArray(result)?result[0]:result;
 if(!("output" in output))throw Error("Missing shared CSS fixture build");
 const css=output.output.find(file=>file.fileName.endsWith(".css"));
 if(css?.type!=="asset")throw Error("Missing shared CSS fixture");
 return typeof css.source==="string"?css.source:new TextDecoder().decode(css.source);
}

// Real shared styles, synthetic auth and module navigation controls only; no session or navigation.
async function checkSharedForcedColors(browser:Awaited<ReturnType<typeof chromium.launch>>,style:string){
 const page=await browser.newPage({forcedColors:"active",reducedMotion:"reduce",serviceWorkers:"block"});
 try{
  await page.route("**/*",route=>route.abort());
  await page.setContent('<!doctype html><html lang="de"><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div data-sce-theme="white" class="sce-warm-layout"><main class="sce-login"><form><label for="synthetic-email">E-Mail</label><input id="synthetic-email" class="sce-login-input" type="email"><label for="synthetic-password">Passwort</label><input id="synthetic-password" class="sce-login-input" type="password"><button type="button" class="sce-login-submit">Einloggen</button></form><nav aria-label="Synthetische Modulnavigation"><button type="button" class="sce-nav-item">Übersicht</button><button type="button" class="sce-nav-module-chevron" aria-label="Modul öffnen">+</button><a class="sce-nav-child" href="#synthetic-section">Personen</a></nav></main></div></body></html>');
  await page.addStyleTag({content:style});
  expect(await page.evaluate(()=>matchMedia("(forced-colors: active)").matches)).toBe(true);
  const highlight=await page.evaluate(()=>{
   const probe=document.createElement("span");probe.style.color="Highlight";probe.style.forcedColorAdjust="none";
   document.body.append(probe);const result=getComputedStyle(probe).color;probe.remove();return result;
  });
  for(const [width,height] of [[320,640],[1440,900]]){
   await page.setViewportSize({width,height});
   const email=page.getByLabel("E-Mail"),password=page.getByLabel("Passwort"),submit=page.getByRole("button",{name:"Einloggen"});
   const navigation=[page.getByRole("button",{name:"Übersicht"}),page.getByRole("button",{name:"Modul öffnen"}),page.getByRole("link",{name:"Personen"})];
   const controls=[email,password,submit,...navigation];
   await email.focus();
   for(const control of controls){
    expect(await control.evaluate(el=>el===document.activeElement&&el.matches(":focus-visible"))).toBe(true);
    const outline=await control.evaluate(el=>{
     const css=getComputedStyle(el);
     return {style:css.outlineStyle,colour:css.outlineColor,width:parseFloat(css.outlineWidth),offset:parseFloat(css.outlineOffset)};
    });
    expect.soft(outline,width+" shared auth/navigation keyboard focus").toMatchObject({style:"solid",colour:highlight,width:2,offset:2});
    if(control!==controls.at(-1))await control.press("Tab");
   }
  }
 }finally{await page.close();}
}

// Shared form primitives in both colour modes: no session, application actions or network.
async function checkSharedFormFocus(browser:Awaited<ReturnType<typeof chromium.launch>>,style:string){
 const page=await browser.newPage({reducedMotion:"reduce",serviceWorkers:"block"});
 try{
  await page.route("**/*",route=>route.abort());
  await page.setContent('<!doctype html><html lang="de"><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div data-sce-theme="white" class="sce-warm-layout"><main style="max-width:640px;margin:auto;padding:16px"><form style="display:grid;gap:12px"><label for="synthetic-field">Name</label><input id="synthetic-field" class="fca-input"><label for="synthetic-select">Rolle</label><select id="synthetic-select" class="fca-select"><option>Trainer</option></select><label for="synthetic-note">Notiz</label><textarea id="synthetic-note" class="fca-textarea"></textarea><label for="synthetic-search">Person suchen</label><div class="sce-page-search"><input id="synthetic-search" type="search"></div></form></main></div></body></html>');
  await page.addStyleTag({content:style});
  for(const forcedColors of ["none","active"] as const){
   await page.emulateMedia({forcedColors});
   expect(await page.evaluate(()=>matchMedia("(forced-colors: active)").matches)).toBe(forcedColors==="active");
   const colour=await page.evaluate(mode=>{
    const probe=document.createElement("span");
    probe.style.color=mode==="active"?"Highlight":"var(--sce-color-focus)";
    probe.style.forcedColorAdjust="none";
    document.querySelector(".sce-warm-layout")!.append(probe);
    const result=getComputedStyle(probe).color;probe.remove();return result;
   },forcedColors);
   for(const [width,height] of [[320,640],[1440,900]]){
    await page.setViewportSize({width,height});
    const controls=[page.getByLabel("Name",{exact:true}),page.getByLabel("Rolle"),page.getByLabel("Notiz"),page.getByLabel("Person suchen")];
    await controls[0].focus();
    for(let i=0;i<controls.length;i++){
     const control=controls[i];
     expect(await control.evaluate(el=>el===document.activeElement&&el.matches(":focus-visible"))).toBe(true);
     const focus=await control.evaluate((el,search)=>{
      const target=search?el.closest(".sce-page-search")!:el;
      const css=getComputedStyle(target);
      return {style:css.outlineStyle,colour:css.outlineColor,width:parseFloat(css.outlineWidth),offset:parseFloat(css.outlineOffset)};
     },i===3);
     expect.soft(focus,width+" "+forcedColors+" shared form keyboard focus "+i).toMatchObject({style:"solid",colour,width:2,offset:2});
     if(i<controls.length-1)await control.press("Tab");
    }
    expect.soft(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),width+" "+forcedColors+" shared form overflow").toBe(true);
   }
  }
 }finally{await page.close();}
}

it.skipIf(!executablePath)("keeps Copper White shared auth, navigation, form and search keyboard focus visible",async()=>{
 const style=await bundleStyles();
 const browser=await chromium.launch({executablePath});
 try{
  await checkSharedForcedColors(browser,style);
  await checkSharedFormFocus(browser,style);
 }finally{await browser.close();}
},30000);
