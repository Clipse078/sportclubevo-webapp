import {existsSync} from "node:fs";
import {readFile} from "node:fs/promises";
import {resolve} from "node:path";
import {chromium} from "playwright";
import {it,expect,vi} from "vitest";
import receipt from "../fixtures/deployed-synthetic-receipt-20261216.json";
import registry from "../fixtures/synthetic-trusted-public-keys.json";
import {verifyConsentReceiptWithRegistry} from "../verification-keys";

// Use the installed browser only. Never fetch a browser or contact a deployment.
const executablePath=[chromium.executablePath(),"/usr/bin/google-chrome","/usr/bin/chromium"].find(existsSync);


async function bundleReceipt(){
 const {build}=await import("vite");
 const {default:react}=await import("@vitejs/plugin-react");
 const entry=resolve("synthetic-receipt.ts");
 const result=await build({
  configFile:false,publicDir:false,logLevel:"error",
  resolve:{alias:{"@":resolve(".")}},
  oxc:{jsx:{runtime:"automatic",development:false}},
  plugins:[react(),{
   name:"synthetic-receipt",
   resolveId(id){if(id===entry)return entry;
    if(id==="next/image")return "\0"+id;},
   load(id){
    if(id==="\0next/image")return 'export default function Image(){throw Error("Unexpected photo in synthetic preview")}';
    if(id===entry)return `
     import "@/app/globals.css";
     import {createElement} from "react";
     import {createRoot} from "react-dom/client";
     import {ConsentPublicFlow} from "@/components/consent/ConsentPublicFlow";
     import {consentPublicFlowTransport} from "@/lib/consent/public-flow-transport";
     const transport=consentPublicFlowTransport("/api/public/consent/${receipt.payload.tenantId}", "a".repeat(43));
     createRoot(document.querySelector("main")).render(createElement(ConsentPublicFlow,{transport}));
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

it.skipIf(!executablePath)("checks signed downloads across viewport changes without resubmitting",async()=>{
 vi.stubEnv("NODE_ENV","production");
 const {script,style}=await bundleReceipt().finally(()=>vi.unstubAllEnvs());
 const browser=await chromium.launch({executablePath});
 try{
  const page=await browser.newPage({acceptDownloads:true,serviceWorkers:"block",hasTouch:true,viewport:{width:390,height:844}});
  page.setDefaultTimeout(6000);
  const {payload}=receipt;
  // Match the archived request without importing any signing key into the browser.
  await page.addInitScript(key=>Object.defineProperty(crypto,"randomUUID",{value:()=>key}),payload.requestKey);
  const origin="https://receipt.invalid",calls:string[]=[];
  const view={sessionKey:"synthetic",expiresAt:"2099-01-01T00:00:00Z",withdrawalOnly:false,
   wordingHash:payload.template.wordingHash,wording:payload.template.wording,tenantName:payload.tenantName,
   subject:{name:payload.subjectName},responder:{name:payload.actorName}};
  await page.route("**/*",route=>{
   const req=route.request();
   if(req.url()===origin+"/"&&req.isNavigationRequest()&&req.method()==="GET")
    return route.fulfill({contentType:"text/html; charset=utf-8",body:'<!doctype html><html lang="de"><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><main></main></body></html>'});
   if(req.url()===origin+"/api/public/consent/"+payload.tenantId&&req.method()==="POST"){
    const body=req.postDataJSON();
    calls.push(body.action);
    if(body.action==="state")return route.fulfill({json:{ok:true,state:{stage:"CHOICES",view}}});
    if(body.action==="submit"&&body.requestKey===payload.requestKey)return route.fulfill({json:{ok:true,receipt}});
   }
   calls.push("unexpected");
   return route.abort();
  });
  await page.goto(origin+"/");
  await page.addStyleTag({content:style});
  await page.addScriptTag({type:"module",content:script});
  await page.getByRole("radio",{name:"Ja, ich stimme zu.",exact:true}).check();
  await page.getByRole("button",{name:"Auswahl prüfen",exact:true}).click();
  await page.getByRole("button",{name:"Entscheidungen speichern",exact:true}).click();
  const button=page.getByRole("button",{name:"Bestätigung herunterladen",exact:true});
  await button.waitFor();
  // Both the browser and test runner use the same machine clock. Include
  // Playwright actionability waits in the total, outside the actual pointer latency.
  await button.evaluate(el=>{
   const pending=new Set<string>();
   const revoke=URL.revokeObjectURL.bind(URL);
   URL.revokeObjectURL=url=>{
    revoke(url);
    if(pending.delete(url))performance.mark("receipt-url-released");
   };
   el.addEventListener("pointerdown",()=>performance.mark("receipt-pointer"),true);
   el.addEventListener("click",()=>performance.mark("receipt-click"),true);
   document.addEventListener("click",event=>{
    if(event.target instanceof HTMLAnchorElement&&event.target.download){
     pending.add(event.target.href);
     performance.mark("receipt-link");
    }
   },true);
  });
  const sizes=[[390,844],[1440,844],[320,568],[480,640],[481,640],[768,1024],[1180,720],
   [1600,900],[2560,1080],[3440,1440],[5120,1440],[390,844],[1440,844],
   // Repeat the widest resize, then download again without changing the viewport.
   [5120,1440],[5120,1440]] as const;
  // Chromium can suppress a burst after ten files. Verify URL cleanup between
  // batches, before resizing and starting the next independent action timer.
  const released=(count:number)=>page.waitForFunction(expected=>
   performance.getEntriesByName("receipt-url-released","mark").length===expected,count);
  for(const [index,[width,height]] of sizes.entries()){
   if(index===8)await released(index);
   const resized=page.viewportSize()?.width!==width||page.viewportSize()?.height!==height;
   if(resized)await page.setViewportSize({width,height});
   const start=Date.now();
   // The file can be ready while Playwright is still completing the action.
   // Start reading on the event, independent of the tap/click promise.
   const [{file,bytes,eventAt,pathAt,readAt},actionAt]=await Promise.all([
    page.waitForEvent("download").then(async file=>{
     const eventAt=Date.now();
     const path=await file.path();
     const pathAt=Date.now();
     const bytes=await readFile(path);
     return {file,bytes,eventAt,pathAt,readAt:Date.now()};
    }),
    (width<=480?button.tap():button.click()).then(()=>Date.now()),
   ]);
   expect(file.suggestedFilename()).toBe("consent-receipt.json");
   const end=Math.max(actionAt,readAt);
   const {marks,clipped,targetHeight}=await button.evaluate(el=>{
    const marks=["receipt-pointer","receipt-click","receipt-link"].map(name=>{
     const entries=performance.getEntriesByName(name,"mark");
     performance.clearMarks(name);
     if(entries.length!==1)throw Error("Missing or repeated "+name);
     return Math.round(performance.timeOrigin+entries[0].startTime);
    });
    const target=el.getBoundingClientRect();
    const area=document.querySelector("main")!.getBoundingClientRect();
    const clipped=target.left<area.left-1||target.right>area.right+1||
     el.scrollWidth>el.clientWidth+1||document.documentElement.scrollWidth>innerWidth+1;
    return {marks,clipped,targetHeight:target.height};
   });
   const [pointer,click,link]=marks;
   console.info("Receipt timing ms",JSON.stringify({width,resized,bytes:bytes.length,total:end-start,
    beforeInput:pointer-start,pointerToClick:click-pointer,clickToLink:link-click,linkToFile:readAt-link,
    linkToEvent:eventAt-link,eventToPath:pathAt-eventAt,pathToRead:readAt-pathAt,afterFile:end-readAt}));
   expect.soft(clipped,"clipped download at "+width).toBe(false);
   if(width<=480)expect.soft(targetHeight,"download height at "+width).toBeGreaterThanOrEqual(44);
   const saved=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
   expect(saved).toEqual(receipt);
   expect(verifyConsentReceiptWithRegistry(saved,registry,payload.tenantId)).toBe(true);
   expect(await page.locator("a[download]").count()).toBe(0);
   await file.delete();
  }
  await released(sizes.length);
  // Check the actual pressed hit area after the shared button transition settles.
  await page.setViewportSize({width:390,height:844});
  await button.hover();
  await page.mouse.down();
  try{
   const pressed=await button.evaluate(async el=>{
    await Promise.all(el.getAnimations().map(animation=>animation.finished));
    return {active:el.matches(":active"),height:el.getBoundingClientRect().height};
   });
   expect(pressed.active).toBe(true);
   expect(pressed.height).toBeGreaterThanOrEqual(44);
  }finally{
   await page.mouse.move(0,0);
   await page.mouse.up();
  }
  expect(calls).toEqual(["state","submit"]);
 }finally{await browser.close();}
},90000);
