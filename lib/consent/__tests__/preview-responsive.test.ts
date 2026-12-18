import {existsSync} from "node:fs";
import {resolve} from "node:path";
import {chromium, type Page} from "playwright";
import {it,expect,vi} from "vitest";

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
   if(innerWidth<=480&&rect.height<44)failures.push("short target "+element.tagName+" "+rect.height);
  }
  return failures;
 });
 expect.soft(issues,state).toEqual([]);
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
    return route.fulfill({contentType:"text/html; charset=utf-8",body:'<!doctype html><html lang="de"><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><main></main></body></html>'});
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
   await page.getByLabel("Vollständiger Name").fill("S".repeat(180));
   await page.getByLabel("Als gesetzliche Vertretung").check();
   await checkLayout(page,width+" declaration");
  }
  expect(unexpected).toEqual([]);
  // Lab signal only. Browser scheduling in shared CI cannot establish field INP.
  console.info("Consent review click to focus + two frames (ms)",JSON.stringify(sizes.map(([w],i)=>[w,timings[i]])));
 }finally{await browser.close();}
},90000);
