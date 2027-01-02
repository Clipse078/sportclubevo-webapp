// @vitest-environment node
import {compile} from 'tailwindcss';
import {existsSync,readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {build} from 'esbuild';
import {chromium} from 'playwright';
import {it,expect} from 'vitest';
const executablePath = process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest = it.skipIf(process.env.GITHUB_WORKFLOW !== "SCE Design System governance" && !existsSync(executablePath));

browserTest('Sponsoring limits batch requests to visible eligible rows and resets stale selections',async()=>{
 const css=await compile(["theme","preflight","utilities"].map(k=>readFileSync("node_modules/tailwindcss/"+k+".css","utf8")).join("\n"));
 const bundle=await build({bundle:true,write:false,platform:"browser",jsx:"automatic",metafile:true,alias:{"@":resolve(".")},
 define:{"process.env.NODE_ENV":'"production"'},
 stdin:{resolveDir:resolve("."),loader:"tsx",contents:`
 import {createRoot} from "react-dom/client";
 import {EngagementDesk} from "@/components/admin/sponsoring/EngagementDesk";
 const deal={sponsor:{name:"Club",status:"ACTIVE"},sponsorId:"s",amountMinor:75035,
   annual:false,automatic:false,firstOn:"2026-01-01",endOn:"2026-01-01",eventId:"cup",event:{title:"Cup"},
   costCenter:"A",benefit:"",display:false,requests:[]};
 const deals=Array.from({length:121},(_,i)=>({...deal,id:"id-"+i,title:"Position "+i}));
 deals[0]={...deals[0],annual:true,contractId:"paused",contract:{status:"PAUSED",startDate:deal.firstOn,endDate:deal.endOn}};
 deals[1]={...deals[1],title:"Saison".repeat(28)};
 window.calls=[];
 const root=createRoot(document.getElementById("root"));
 window.renderDesk=(manage=true,amountMinor=75035)=>root.render(<EngagementDesk sponsorId="s"
   deals={deals.map((d,i)=>i===1?{...d,amountMinor}:d)} day="2026-12-24" manage={manage}
   simulate={data=>new Promise(resolve=>{window.calls.push(data);window.finish=(error="Testfehler")=>resolve({error})})}/>);
 window.renderDesk();
 `},
 plugins:[{name:"synthetic",setup(b){
 b.onResolve({filter:/^next\/(link|navigation)$|sponsoring\/engagements\/actions$/},a=>({path:a.path,namespace:"stub"}));
 b.onLoad({filter:/.*/,namespace:"stub"},()=>({loader:"jsx",resolveDir:resolve("."),contents:'export default function Link({children}){return <span>{children}</span>} export const useRouter=()=>({refresh(){throw Error()}}); export const changeDeal=()=>{throw Error()};export const previewDealInvoice=changeDeal;'}));
 }}]});
 const src=Object.keys(bundle.metafile.inputs).filter(x=>/^(lib|components)\//.test(x)).map(x=>readFileSync(x,'utf8')).join(" ");
 const style=css.build(src.split(/[\s"'<>\x60]+/));
 const buttons=readFileSync("app/globals.css","utf8").match(/\.fca-button-(?:primary|secondary) \{[^}]*\}/g);
 expect(buttons).toHaveLength(2);
 const browser=await chromium.launch({executablePath});
 try{
 const page=await browser.newPage({viewport:{width:320,height:900},reducedMotion:"reduce"});
 page.setDefaultTimeout(6000);
 const errors:string[]=[];
 page.on('pageerror',err=>{errors.push(err.message);});
 await page.route("**/*",r=>{errors.push(r.request().url());return r.abort()});
 await page.setContent('<!doctype html><html lang="de"><body><main id="root"></main></body></html>');
 await page.addStyleTag({content:style+buttons!.join("\n")+'\n:root{--foreground:#18304a;--text-2:#52606f;--muted:#52606f;--border:#d3d8df;--surface:#fff;--surface-2:#f5f7fa;--sce-color-accent-primary:#925024;--sce-primary:#925024;}body{padding:8px 24px;color:var(--foreground)}.fca-input,.fca-select{padding:6px 8px;min-width:0;max-width:100%;border:1px solid #bbcbd4;border-radius:8px;}.fca-button-primary{background:#925024;color:white}'});
 await page.addScriptTag({content:bundle.outputFiles[0].text});

 const select=page.getByRole("button",{name:/^Fällige auswählen/});
 const clear=page.getByRole("button",{name:"Auswahl aufheben"});
 const submit=page.getByRole("button",{name:/^\d+ anfordern/});
 const more=page.getByRole("button",{name:"Weitere anzeigen",exact:true});
 const first=page.getByRole("switch",{name:/SaisonSaison/});
 const scope=page.getByLabel("Verein oder Anlass",{exact:true});
 await select.waitFor();
 expect(await page.getByRole("checkbox").count()).toBe(0);
 expect(await page.getByText("Vertrag prüfen",{exact:true}).count()).toBeGreaterThan(0);
 await page.emulateMedia({forcedColors:"active"});
 await first.press("Space");
 expect(await first.isChecked()).toBe(true);
 expect(await first.evaluate(el=>getComputedStyle(el.parentElement!).outlineStyle)).not.toBe("none");
 expect(await first.evaluate(el=>el.parentElement!.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
 await page.emulateMedia({forcedColors:"none"});
 await select.press("Enter");
 await page.getByText("30 von 121 sichtbar · davon 29 fällig · 29 ausgewählt").waitFor();
 for(const width of [320,390,768,1180,1600,2560,3440,5120]){
   await page.setViewportSize({width,height:900});
   expect(await page.evaluate(()=>document.documentElement.scrollWidth),"width "+width).toBeLessThanOrEqual(width+1);
   for(const button of [select,submit,clear]){
     expect(await button.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.scrollHeight<=el.clientHeight+1),"button at "+width).toBe(true);
   }
   expect((await submit.boundingBox())!.height).toBeGreaterThanOrEqual(44);
 }
 await page.setViewportSize({width:320,height:900});
 await submit.press("Enter");
 await page.getByText("Wird gespeichert …").waitFor();
 expect(await first.isDisabled()).toBe(true);
 expect(await scope.isDisabled()).toBe(true);
 expect(await more.isDisabled()).toBe(true);
 expect(await page.evaluate("window.calls")).toEqual([{
   action:"request",sponsorId:"s",note:"",
   items:Array.from({length:29},(_,i)=>({id:"id-"+(i+1),period:"2026-01-01",sponsorId:"s",amountMinor:75035,eventId:"cup",contractId:null,questionId:null,questionVersion:null}))
 }]);
 await page.evaluate("window.finish()");
 await page.getByText("Testfehler").waitFor();
 expect(await first.isChecked()).toBe(true);
 await more.press("Enter");
 expect(await page.locator('input[role=switch]:checked').count()).toBe(29);
 await page.evaluate("window.renderDesk(true,80000)");
 await submit.waitFor({state:"detached"});
 await page.evaluate("window.renderDesk()");
 await select.press("Enter");
 await scope.selectOption("cup");
 expect(await submit.count()).toBe(0);
 await page.getByText("30 von 121 sichtbar · davon 29 fällig · 0 ausgewählt").waitFor();
 for(let step=0;step<3;step++)await more.press("Enter");
 const capped=page.getByRole("button",{name:/Erste 100/});
 expect(await capped.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.scrollHeight<=el.clientHeight+1),"cap button").toBe(true);
 await capped.press("Enter");
 expect(await page.locator('input[role=switch]:checked').count()).toBe(100);
 const extra=page.getByRole("switch",{name:/Position 101 ·/});
 expect(await extra.isDisabled()).toBe(true);
 await first.press("Space");
 expect(await extra.isEnabled()).toBe(true);
 await clear.press("Enter");
 expect(await submit.count()).toBe(0);
 await extra.press("Space");
 await page.getByLabel("Engagement suchen").fill("Position 42");
 await submit.waitFor({state:"detached"});
 expect(await page.getByRole("switch").count()).toBe(1);
 // A different successful request must not reset the unsaved engagement.
 await page.getByText("+ Engagement hinzufügen").press("Enter");
 const draft=page.locator('input[name="title"]');
 await draft.fill("Entwurf für die nächste Saison");
 await page.getByRole("button",{name:"Rechnung anfordern",exact:true}).press("Enter");
 await page.getByText("Wird gespeichert …").waitFor();
 expect(await draft.isDisabled()).toBe(true);
 await page.evaluate('window.finish("")');
 await page.getByText(/^Gespeichert\./).waitFor();
 expect(await draft.isVisible()).toBe(true);
 expect(await draft.inputValue()).toBe("Entwurf für die nächste Saison");
 expect(await draft.isEnabled()).toBe(true);
 await page.evaluate("window.renderDesk(false)");
 await draft.waitFor({state:"detached"});
 await page.getByRole("switch").waitFor({state:"detached"});
 expect(await page.getByRole("button",{name:/anfordern|auswählen/}).count()).toBe(0);
 expect(await page.evaluate("window.calls.length")).toBe(2);
 expect(errors).toEqual([]);
 }finally{await browser.close()}
},60000);
