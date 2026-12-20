import {existsSync} from "node:fs";
import {resolve} from "node:path";
import {chromium, type Page} from "playwright";
import {it,expect,vi} from "vitest";
import {contrastRatio} from "../../design-system/sce-white-edition-contrast";

// Use the installed browser only. Never fetch a browser or contact a deployment.
const executablePath=[chromium.executablePath(),"/usr/bin/google-chrome","/usr/bin/chromium"].find(existsSync);
const sizes=[[320,640],[390,844],[480,720],[481,720],[768,1024],[1180,720],[1440,900],
 [1600,900],[2560,1080],[3440,1440],[5120,1440]] as const;

async function bundlePreview(){
 const {build}=await import("vite");
 const {default:react}=await import("@vitejs/plugin-react");
 const entry=resolve("synthetic-consent.ts");
 const result=await build({
  configFile:false,publicDir:false,logLevel:"error",
  resolve:{alias:{"@":resolve(".")}},
  oxc:{jsx:{runtime:"automatic",development:false}},
  plugins:[react(),{
   name:"synthetic-consent",
   resolveId(id){if(id===entry)return entry;
    if(id==="next/image")return "\0"+id;},
   load(id){
    if(id==="\0next/image")return 'export default function Image(){throw Error("Unexpected photo in synthetic preview")}';
    if(id===entry)return `
     import "@/app/globals.css";
     import "@/app/warm-layout.css";
     import {createElement} from "react";
     import {createRoot} from "react-dom/client";
     import {ConsentFormPreview} from "@/components/consent/ConsentFormPreview";
     createRoot(document.querySelector("main")).render(createElement(ConsentFormPreview));
    `;
   },
  }],
  build:{write:false,cssCodeSplit:false,rollupOptions:{input:entry}},
 });
 const output=Array.isArray(result)?result[0]:result;
 if(!("output" in output))throw Error("Missing fixture build");
 const js=output.output.find(file=>file.type==="chunk"&&file.isEntry);
 const css=output.output.find(file=>file.fileName.endsWith(".css"));
 if(js?.type!=="chunk"||css?.type!=="asset")throw Error("Missing consent assets");
 return {script:js.code,style:typeof css.source==="string"?css.source:new TextDecoder().decode(css.source)};
}

async function checkLayout(page:Page,state:string){
 const issues=await page.evaluate(()=>{
  const failures:string[]=[];
  if(document.documentElement.scrollWidth>innerWidth+1)failures.push("page overflow");
  // Global scrollbar-gutter: stable reserves space inside the viewport even on short pages.
  const main=document.querySelector("main")!;
  const area=main.getBoundingClientRect();
  const card=main.lastElementChild!.getBoundingClientRect();
  if(card.width>801)failures.push("form width "+card.width);
  const offset=(card.left+card.right-area.left-area.right)/2;
  if(Math.abs(offset)>1)failures.push("form offset "+offset);
  for(const element of document.querySelectorAll<HTMLElement>('button:not([role=switch]),label:has(input[type=radio]),label:has([role=switch]),summary,input[autocomplete=name]')){
   const rect=element.getBoundingClientRect();
   if(!rect.width||rect.left<area.left-1||rect.right>area.right+1||(element.scrollWidth>element.clientWidth+1&&element.tagName!=="INPUT")){
    failures.push("clipped "+element.tagName+" "+element.textContent?.slice(0,32));
   }
   if(Math.min(innerWidth,innerHeight)<=480&&rect.height<44)failures.push("short target "+element.tagName+" "+rect.height);
  }
  for(const el of document.querySelectorAll<HTMLElement>('h1,form dd,[role="alert"],[role="status"]')){
   if(el.scrollWidth>el.clientWidth+1)failures.push("clipped "+el.tagName+" "+el.textContent?.slice(0,32));
  }
  return failures;
 });
 expect.soft(issues,state).toEqual([]);
}

// Measure inside Chromium so scrolling and Playwright polling do not inflate feedback time.
async function submitPreview(page:Page,feedback:"alert"|"status",touch:boolean){
 const submit=page.locator('form button[type="submit"]');
 await submit.evaluate((el,role)=>{
  performance.clearMeasures("preview-feedback");
  el.addEventListener("click",()=>{
   const start=performance.now();
   const frame=()=>{
    const target=document.querySelector<HTMLElement>('[role="'+role+'"]');
    if(target?.getClientRects().length){
     requestAnimationFrame(()=>performance.measure("preview-feedback",{start,end:performance.now()}));
    }else if(performance.now()-start<5000)requestAnimationFrame(frame);
   };
   requestAnimationFrame(frame);
  },{once:true});
 },feedback);
 if(touch)await submit.tap();
 else await submit.press("Enter");
 await page.getByRole(feedback).waitFor();
 await page.waitForFunction(()=>performance.getEntriesByName("preview-feedback","measure").length>0);
 return page.evaluate(()=>Math.round(performance.getEntriesByName("preview-feedback","measure")[0].duration));
}

async function checkRecoveryLayouts(page:Page){
 const mode=(name:string)=>page.getByRole("group",{name:"Vorschauzustände"}).getByRole("button",{name:new RegExp("^"+name+"$","i")});
 const review=page.getByRole("button",{name:/^Auswahl prüfen$/i});
 for(const [width,height] of [[320,640],[390,844],[1440,900],[3440,1440]]){
  const touch=width<=480;
  await page.setViewportSize({width,height});
  for(const [name,title] of [["Abgelaufen","Freigabelink nicht verfügbar"],["Berechtigung offen","Berechtigung bestätigen"]]){
   await mode(name).click();
   await page.locator("h1").filter({hasText:title}).waitFor();
   expect(await page.locator('form,input[type="radio"]').count()).toBe(0);
   await checkLayout(page,width+" "+name);
  }
  await mode("Verbindungsfehler").click();
  await page.locator('label:has(input[value="DENIED"])').click();
  await review.click();
  const failure=await submitPreview(page,"alert",touch);
  await checkLayout(page,width+" retry alert");
  if(touch){
   await page.setViewportSize({width:height,height:width});
   await checkLayout(page,height+" landscape retry");
  }
  expect(await page.getByRole("alert").isVisible()).toBe(true);
  expect(await page.locator("form dd").textContent()).toBe("Nicht zustimmen");
  const recovery=await submitPreview(page,"status",touch);
  await page.locator("h1:focus").filter({hasText:"Abgabe simuliert"}).waitFor();
  expect(await page.getByRole("alert").count()).toBe(0);
  await checkLayout(page,(touch?height:width)+" recovered");
  await mode("Widerruf").click();
  await page.locator('label:has(input[value="WITHDRAWN"])').click();
  await review.click();
  await page.locator("form dd").waitFor();
  if(touch)await page.setViewportSize({width,height});
  await checkLayout(page,width+" withdrawal review");
  const withdrawal=await submitPreview(page,"status",touch);
  await page.locator("h1:focus").filter({hasText:"Widerruf simuliert"}).waitFor();
  await checkLayout(page,width+" withdrawal complete");
  console.info("Synthetic click to feedback + frame (ms)",JSON.stringify({width,retryWidth:touch?height:width,failure,recovery,withdrawal}));
 }
}

// Forced-colors emulation is a browser lab check, not a substitute for device AT.
async function checkForcedColors(page:Page){
 await page.emulateMedia({forcedColors:"active"});
 try{
  expect(await page.evaluate(()=>matchMedia("(forced-colors: active)").matches)).toBe(true);
  const mode=(name:string)=>page.getByRole("group",{name:"Vorschauzustände"}).getByRole("button",{name,exact:true});
  const outline=async(el:ReturnType<Page["locator"]>)=>el.evaluate(node=>{
   const style=getComputedStyle(node);
   return {style:style.outlineStyle,width:parseFloat(style.outlineWidth),colour:style.outlineColor};
  });
  const highlight=await page.evaluate(()=>{
   const probe=document.createElement("span");probe.style.color="Highlight";probe.style.forcedColorAdjust="none";
   document.body.append(probe);const result=getComputedStyle(probe).color;probe.remove();return result;
  });
  for(const [width,height] of [[320,640],[1440,900]]){
   await page.setViewportSize({width,height});
   await mode("Erklärung der Berechtigung").click();
   const name=page.getByLabel("Vollständiger Name");
   await name.focus();
   expect.soft(await outline(name),width+" forced-colors input focus").toMatchObject({style:"solid",colour:highlight,width:2});
   const declarationSwitch=page.getByRole("switch").first();
   expect(await declarationSwitch.getAttribute("aria-checked")).toBe("false");
   await declarationSwitch.press("Space");
   await expect.poll(()=>declarationSwitch.getAttribute("aria-checked")).toBe("true");
   expect(await declarationSwitch.evaluate(el=>el.matches(":focus-visible"))).toBe(true);
   expect.soft(await outline(declarationSwitch),width+" forced-colors switch focus").toMatchObject({style:"solid",colour:highlight,width:2});
   await declarationSwitch.press("Space");
   await expect.poll(()=>declarationSwitch.getAttribute("aria-checked")).toBe("false");
   await checkLayout(page,width+" forced-colors declaration");
   await mode("Auswahl und Prüfung").click();
   const choice=page.locator('label:has(input[value="DENIED"])');
   await choice.locator("input").press("Space");
   expect(await choice.locator("input").isChecked()).toBe(true);
   const selected=await outline(choice);
   expect.soft(selected.style,width+" forced-colors selected refusal").toBe("solid");
   expect.soft(selected.width,width+" forced-colors selected refusal boundary").toBeGreaterThanOrEqual(2);
   await checkLayout(page,width+" forced-colors refusal");
   // A shared Button must retain visible focus even when forced-colors removes its ring shadow.
   const primary=page.getByRole("button",{name:"Auswahl prüfen",exact:true});
   await choice.locator("input").press("Tab"); // privacy summary
   await page.keyboard.press("Tab");
   expect(await primary.evaluate(el=>el===document.activeElement&&el.matches(":focus-visible"))).toBe(true);
   expect.soft(await outline(primary),width+" forced-colors primary action focus").toMatchObject({style:"solid",colour:highlight,width:2});
   await primary.press("Enter");
   await page.locator("h1:focus").filter({hasText:"Auswahl prüfen"}).waitFor();
   const secondary=page.getByRole("button",{name:"Auswahl ändern",exact:true});
   await page.keyboard.press("Tab");
   expect(await secondary.evaluate(el=>el===document.activeElement&&el.matches(":focus-visible"))).toBe(true);
   expect.soft(await outline(secondary),width+" forced-colors secondary action focus").toMatchObject({style:"solid",colour:highlight,width:2});
   const save=page.getByRole("button",{name:"Entscheidungen speichern",exact:true});
   await page.keyboard.press("Tab");
   expect(await save.evaluate(el=>el===document.activeElement&&el.matches(":focus-visible"))).toBe(true);
   expect.soft(await outline(save),width+" forced-colors save action focus").toMatchObject({style:"solid",colour:highlight,width:2});
   // Do not submit: only the keyboard focus appearance is under test.
  }
 }finally{await page.emulateMedia({forcedColors:"none"});}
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

it.skipIf(!executablePath)("keeps the synthetic consent flow usable from narrow phones through ultrawide",async()=>{
 // Keep the JSX transform and React runtime in the same mode inside Vitest.
 vi.stubEnv("NODE_ENV","production");
 const {script,style}=await bundlePreview().finally(()=>vi.unstubAllEnvs());
 const browser=await chromium.launch({executablePath});
 try{
  const page=await browser.newPage({hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
  page.setDefaultTimeout(5000);
  const unexpected:string[]=[];
  page.on("pageerror",error=>unexpected.push(error.message));
  page.on("console",message=>{if(message.type()==="error")unexpected.push(message.text().slice(0,200));});
  await page.route("**/*",route=>{
   const request=route.request();
   if(request.url()==="https://preview.invalid/"&&request.isNavigationRequest()&&request.method()==="GET")
    return route.fulfill({contentType:"text/html; charset=utf-8",body:'<!doctype html><html lang="de"><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div data-sce-theme="white" class="sce-light-page sce-warm-layout min-h-screen"><main class="relative z-10 min-h-screen w-full"></main></div></body></html>'});
   unexpected.push(request.resourceType());
   return route.abort();
  });
  await page.goto("https://preview.invalid/");
  await page.addStyleTag({content:style});
  await page.addScriptTag({type:"module",content:script});
  try{
   await page.getByRole("group",{name:"Vorschauzustände"}).waitFor();
  }catch(error){
   throw new Error("Synthetic preview failed to mount. "+JSON.stringify(unexpected),{cause:error});
  }
  const button=(name:string)=>page.getByRole("button",{name:new RegExp("^"+name+"$","i")});
  const choose=page.locator('label:has(input[value="DENIED"])');
  const timings:number[]=[];
  for(const [width,height] of sizes){
   await page.setViewportSize({width,height});
   await button("Auswahl und Prüfung").click();
   await choose.waitFor();
   await checkLayout(page,width+" choice");
   if(width<=480)await choose.tap();
   else await choose.click();
   await page.locator("summary").press("Enter");
   await page.locator("details[open]").waitFor();
   await checkLayout(page,width+" details");
   const review=button("Auswahl prüfen");
   await review.evaluate(el=>el.addEventListener("click",()=>performance.mark("review-start"),{once:true}));
   if(width<=480)await review.tap();
   else await review.press("Enter");
   await page.locator("h1:focus").filter({hasText:"Auswahl prüfen"}).waitFor();
   timings.push(await page.evaluate(async()=>{
    await new Promise<void>(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())));
    return Math.round(performance.measure("review","review-start").duration);
   }));
   await checkLayout(page,width+" review");
   await button("Auswahl ändern").click();
   expect(await choose.locator("input").isChecked()).toBe(true);
   await button("Erklärung der Berechtigung").click();
   const name=page.getByLabel("Vollständiger Name");
   const boundary=await name.evaluate(el=>{
    const style=getComputedStyle(el);
    return {border:style.borderTopColor,fill:style.backgroundColor,
     canvas:getComputedStyle(el.closest('[data-sce-theme="white"]')!).backgroundColor};
   });
   const hex=(value:string)=>{
    const channels=/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/.exec(value);
    if(!channels)throw Error("Unexpected resolved colour: "+value);
    return "#"+channels.slice(1).map(v=>Number(v).toString(16).padStart(2,"0")).join("");
   };
   expect.soft(contrastRatio(hex(boundary.border),hex(boundary.fill)),width+" field boundary / fill").toBeGreaterThanOrEqual(3);
   expect.soft(contrastRatio(hex(boundary.border),hex(boundary.canvas)),width+" field boundary / canvas").toBeGreaterThanOrEqual(3);
   await name.focus();
   const focus=await name.evaluate(el=>{
    const style=getComputedStyle(el);
    return {style:style.outlineStyle,width:parseFloat(style.outlineWidth),colour:style.outlineColor};
   });
   expect.soft(focus.style,width+" field focus style").toBe("solid");
   expect.soft(focus.width,width+" field focus width").toBeGreaterThanOrEqual(2);
   expect.soft(contrastRatio(hex(focus.colour),hex(boundary.canvas)),width+" field focus contrast").toBeGreaterThanOrEqual(3);
   await name.fill("S".repeat(180));
   await page.getByLabel("Als gesetzliche Vertretung").check();
   const declarationSwitch=page.getByRole("switch").first();
   const trackAndThumb=()=>declarationSwitch.evaluate(el=>({
    track:getComputedStyle(el).backgroundColor,
    thumb:getComputedStyle(el.querySelector("span")!).backgroundColor,
    surface:getComputedStyle(el.closest("label")!).backgroundColor,
   }));
   expect(await declarationSwitch.getAttribute("aria-checked")).toBe("false");
   const off=await trackAndThumb();
   expect.soft(contrastRatio(hex(off.track),hex(off.thumb)),width+" unchecked track / thumb").toBeGreaterThanOrEqual(3);
   expect.soft(contrastRatio(hex(off.track),hex(off.surface)),width+" unchecked track / row").toBeGreaterThanOrEqual(3);
   await declarationSwitch.press("Space");
   await expect.poll(()=>declarationSwitch.getAttribute("aria-checked")).toBe("true");
   const on=await trackAndThumb();
   expect.soft(contrastRatio(hex(on.track),hex(on.thumb)),width+" checked track / thumb").toBeGreaterThanOrEqual(3);
   await declarationSwitch.press("Space");
   await expect.poll(()=>declarationSwitch.getAttribute("aria-checked")).toBe("false");
   await checkLayout(page,width+" declaration");
  }
  await checkRecoveryLayouts(page);
  await checkForcedColors(page);
  await checkSharedForcedColors(browser,style);
  await checkSharedFormFocus(browser,style);
  expect(unexpected).toEqual([]);
  // Lab signal only. Browser scheduling in shared CI cannot establish field INP.
  console.info("Consent review click to focus + two frames (ms)",JSON.stringify(sizes.map(([w],i)=>[w,timings[i]])));
 }finally{await browser.close();}
},90000);
