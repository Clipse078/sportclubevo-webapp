// @vitest-environment node
import {compile} from 'tailwindcss';
import {existsSync,readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {build} from 'esbuild';
import {chromium} from 'playwright';
import {it,expect} from 'vitest';
type FixtureWindow = typeof window & { lookups: Array<(result: {kind: "ready"; products: {name: string; amountMinor: number}[]})=>void>; };

const executablePath = process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest = it.skipIf(process.env.GITHUB_WORKFLOW !== "SCE Design System governance" && !existsSync(executablePath));

browserTest('sponsor prices apply only after explicit selection and retain editable amounts',async()=>{
 const css=await compile(["theme","preflight","utilities"].map(k=>readFileSync("node_modules/tailwindcss/"+k+".css","utf8")).join("\n"));
 const bundle=await build({bundle:true,write:false,platform:"browser",jsx:"automatic",metafile:true,alias:{"@":resolve(".")},
 define:{"process.env.NODE_ENV":'"production"'},
 stdin:{resolveDir:resolve("."),loader:"tsx",contents:`
 import {createRoot} from "react-dom/client";
 import {EngagementDesk} from "@/components/admin/sponsoring/EngagementDesk";
 const deal={id:"a",title:"Business Club Saison 26/27",sponsor:{name:"A",status:"ACTIVE"},sponsorId:"s",amountMinor:75035,
 annual:true,automatic:true,contractId:"old",firstOn:"2025-01-01",endOn:"2026-01-01",eventId:"old-event",event:null,
 costCenter:"ABC",benefit:"Bandenwerbung",display:false,requests:[]};
 const deals=[deal,{...deal,id:"duplicate"},{...deal,id:"b",title:"Long".repeat(16),benefit:"Long".repeat(42),costCenter:"x".repeat(46)}];
 const contract={id:"current",status:"ACTIVE",startDate:"2026-01-01",endDate:"2030-12-31"};

 const root=createRoot(document.getElementById("root"));
 window.calls=[];window.lookups=[];
 const prices=()=>new Promise(resolve=>{window.lookups.push(resolve)});
 window.openFixture=(sponsorId,manage=true,endDate=contract.endDate,hasEvent=true)=>root.render(<EngagementDesk sponsorId={sponsorId}
   profile={{tenantId:"club",actorUserId:"editor",sponsorId}}
   deals={sponsorId==="s"?deals:[]} day="2026-12-24" manage={manage} loadPricesAction={prices}
   events={hasEvent?[{id:"new-event",title:"New event"}]:[]} contracts={[{...contract,endDate},{...contract,id:"paused",status:"PAUSED"}]}
   simulate={async data=>{window.attempt=(window.attempt||0)+1;window.calls.push(data);return {error:window.success?"":"Synthetic "+window.attempt}}}/>);
 window.openFixture("s");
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

 await page.evaluate(`(()=>{
   const real=window.setTimeout.bind(window);
   window.setTimeout=(fn,delay,...args)=>{
     if(delay===15000)window.expirePrices=fn;
     return real(fn,delay,...args);
   };
 })()`);
 await page.addScriptTag({content:bundle.outputFiles[0]!.text});
 const summary=page.getByText("+ Engagement hinzufügen");
 const toggle=()=>summary.press("Enter");
 const form=page.locator("form").first();
 const pick=page.getByRole("combobox",{name:/Produkt oder bisherige/});
 const values=Array.from({length:200},(_,index)=>({name:index?"W".repeat(40)+index:"Trikotsponsor 26/27",amountMinor:75035+index}));
 const offer=async (index:number)=>{
   await page.waitForFunction(i=>(window as FixtureWindow).lookups.length>i,index);
   await page.evaluate(({index,values})=>(window as FixtureWindow).lookups[index]({kind:"ready",products:values}),{index,values});
 };
 await summary.waitFor();
 expect(await page.evaluate("window.lookups.length")).toBe(0);
 await toggle();
 await page.waitForFunction("window.lookups.length===1");
 await toggle();
 await toggle();
 await page.waitForFunction("window.lookups.length===2");
 await page.getByText(/Produktpreise werden geladen/).waitFor();
 await page.evaluate('window.expirePrices()');
 await page.getByText(/Produktpreise nicht verfügbar/).waitFor();
 await offer(0);
 await offer(1);
 expect(await pick.count()).toBe(0);
 await page.getByRole("button",{name:"Erneut laden"}).press("Enter");
 await offer(2);
 await pick.waitFor();
 expect(await pick.locator("option").count()).toBe(28);
 await page.getByRole("button",{name:"Mehr anzeigen"}).press("Enter");
 expect(await pick.locator("option").count()).toBe(53);
 expect(await pick.evaluate(el=>el===document.activeElement)).toBe(true);
 const search=page.getByRole("searchbox",{name:"Produkte und Positionen filtern"});
 await search.fill("ohne-treffer");
 expect(await pick.isDisabled()).toBe(true);
 await search.press("Enter");
 expect(await page.evaluate("window.calls")).toEqual([]);
 await search.fill("trikotsponsor");
 expect(await pick.locator("option").count()).toBe(2);
 await page.getByText("Filter löschen").click();
 await search.fill("199");
 await pick.selectOption("price:"+values[199]!.name);
 expect(await search.isDisabled()).toBe(true);
 const apply=page.getByRole("button",{name:"Produkt übernehmen"});
 for(const width of [320,390,768,1180,1600,2560,3440,5120]){
   await page.setViewportSize({width,height:950});
   expect(await form.evaluate(el=>el.scrollWidth-el.clientWidth),"form "+width).toBeLessThanOrEqual(1);
   expect((await apply.boundingBox())!.height).toBeGreaterThanOrEqual(44);
   if(width===320||width===1180)await form.screenshot({path:"test-results/sce-list-selection/price-"+width+".png"});
 }
 await page.setViewportSize({width:768,height:900});
 await page.evaluate(()=>{document.documentElement.style.fontSize="200%"});
 expect(await form.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
 await page.evaluate(()=>{document.documentElement.style.fontSize=""});
 await page.getByRole("button",{name:"Auswahl aufheben"}).press("Enter");
 await page.getByText("Filter löschen").click();
 await pick.selectOption("a");
 await page.getByText("Position übernehmen",{exact:true}).press("Enter");
 const amount=form.locator('input[name=amount]');
 const interval=form.locator('select[name=interval]');
 const save=page.getByRole("button",{name:"Engagement speichern"});
 await form.locator('select[name=contractId]').selectOption("current");
 await form.locator('input[name=firstOn]').fill("2027-01-01");
 await interval.selectOption("auto");
 await amount.fill("835.25");
 const plan=form.getByRole("region",{name:"Vorschau der Rechnungsanforderungen"});
 await plan.getByText("4 jährliche Anforderungen").waitFor();
 const summaryAmount=await plan.getByRole("status").innerText();
 expect(summaryAmount.replace(/[\s’']/g,"")).toContain("CHF835.25×4=CHF3341.00");
 await form.locator('input[name=firstOn]').fill("2026-01-01");
 await interval.selectOption("auto");
 await plan.getByText(/alle bereits fälligen Anforderungen/).waitFor();
 await plan.getByText(/Termine · 1 bereits fällig/).press("Enter");
 expect(await plan.locator("time").allTextContents()).toEqual(["01.01.2026","01.01.2027","01.01.2028","01.01.2029","01.01.2030"]);
 for (const width of [320,390,768,1180,1600,2560,3440,5120]){
   await page.setViewportSize({width,height:950});
   expect(await form.evaluate(el=>el.scrollWidth-el.clientWidth),"schedule "+width).toBeLessThanOrEqual(1);
   if(width===320||width===1180)await plan.screenshot({path:"test-results/sce-list-selection/annual-plan-"+width+".png"});
 }
 await page.setViewportSize({width:768,height:900});
 await page.evaluate(()=>{document.documentElement.style.fontSize="200%"});
 expect(await form.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
 await page.evaluate(()=>{document.documentElement.style.fontSize=""});
 await page.evaluate('window.openFixture("s",true,"2031-12-31")');
 await form.getByText(/Abrechnung neu wählen/).last().waitFor({state:"attached"});
 expect(await save.isDisabled()).toBe(true);
 expect(await plan.count()).toBe(0);
 expect(await interval.inputValue()).toBe("");
 await page.evaluate('window.openFixture("s",true,"2030-12-31")');
 await page.waitForFunction('document.querySelector("form input[readonly]").value.includes("2030")');
 expect(await interval.inputValue()).toBe("");
 expect(await save.isDisabled()).toBe(true);
 await page.evaluate('window.openFixture("s",true,"2031-12-31")');
 await page.waitForFunction('document.querySelector("form input[readonly]").value.includes("2031")');
 await interval.selectOption("year");
 await plan.getByText("6 jährliche Anforderungen").waitFor();
 expect(await plan.getByText(/alle bereits fälligen Anforderungen/).count()).toBe(0);
 await form.locator('input[name=firstOn]').fill("2028-02-29");
 await interval.selectOption("auto");
 await plan.getByText(/^Termine · 0 bereits fällig/).press("Enter");
 expect(await plan.locator("time").allTextContents()).toEqual(["29.02.2028","28.02.2029","28.02.2030","28.02.2031"]);
 expect(await page.evaluate("window.lookups.length")).toBe(3);
 await amount.fill("0");
 expect(await save.isDisabled()).toBe(true);
 await amount.fill("835.25");
 await save.press("Enter");
 await page.getByText("Synthetic 1",{exact:true}).waitFor();
 expect(await save.isEnabled()).toBe(true);
 expect(await page.evaluate("window.calls.shift()")).toMatchObject({
   amount:"835.25",annual:true,automatic:true,contractId:"current",eventId:null,
   reviewedPeriods:["2028-02-29","2029-02-28","2030-02-28","2031-02-28"],reviewedDueCount:0,
 });
 const choose=async()=>{
   await pick.selectOption("price:"+values[0]!.name);
   expect(await save.isDisabled()).toBe(true);
   await page.getByRole("button",{name:"Titel und Preis ersetzen"}).press("Enter");
   expect(await amount.inputValue()).toBe("750.35");
   expect(await amount.evaluate(el=>document.activeElement===el)).toBe(true);
   expect(await interval.inputValue()).toBe("once");
 };
 await choose();
 await page.getByText("Felder wiederherstellen").press("Enter");
 expect(await amount.inputValue()).toBe("835.25");
 await choose();
 await amount.fill("811.25");
 await page.getByText("Katalogpreis einsetzen").press("Enter");
 expect(await amount.inputValue()).toBe("750.35");
 expect(await amount.evaluate(el=>el===document.activeElement)).toBe(true);
 for(const wrong of ["0","-1","123.456","1 000.00","1000000"]){
   await amount.fill(wrong);
   await amount.press("Tab");
   expect(await amount.getAttribute("aria-invalid")).toBe("true");
   expect(await save.isDisabled()).toBe(true);
   expect(await amount.ariaSnapshot()).toContain("Betrag pro Rechnung");
   expect(await amount.evaluate(el=>el.getAttribute("aria-describedby")?.split(" ").some(id=>document.getElementById(id)?.textContent?.includes("CHF 0.01")))).toBe(true);
 }
 await amount.fill("811,25");
 expect(await amount.getAttribute("aria-invalid")).not.toBe("true");
 await form.locator('select[name=contractId]').selectOption("");
 await form.locator('select[name=eventId]').selectOption("new-event");
 expect(await interval.locator('[value=auto]').isDisabled()).toBe(true);
 expect(await page.evaluate("window.calls")).toEqual([]);
 await page.evaluate('window.openFixture("s",true,"2031-12-31",false)');
 await form.getByText(/Die Zuordnung ist nicht mehr verfügbar/).waitFor();
 expect(await save.isDisabled()).toBe(true);
 await page.evaluate('window.openFixture("s",true,"2031-12-31",true)');
 await form.getByText(/Die Zuordnung ist nicht mehr verfügbar/).waitFor({state:"detached"});
 await save.press("Enter");
 await page.getByText("Synthetic 2",{exact:true}).waitFor();
 expect(await save.isEnabled()).toBe(true);
 expect(await page.evaluate("window.calls[0]")).toMatchObject({
   title:values[0]!.name,amount:"811,25",costCenter:"ABC",benefit:"Bandenwerbung",
   annual:false,automatic:false,contractId:null,eventId:"new-event",
 });
 expect(await page.evaluate("window.calls[0].profile")).toEqual({tenantId:"club",actorUserId:"editor",sponsorId:"s"});
 await page.evaluate("window.success=true");
 await save.press("Enter");
 await page.getByText(/^Gespeichert\./).waitFor();
 expect(await page.evaluate("window.calls[1]")).toEqual(await page.evaluate("window.calls[0]"));
 expect(await amount.isVisible()).toBe(false);
 expect(await amount.inputValue()).toBe("");
 await page.evaluate('window.openFixture("new")');
 await form.locator('input[name=amount]').waitFor({state:"hidden"});
 await toggle();
 await offer(3);
 await pick.selectOption("price:"+values[0]!.name);
 await apply.press("Enter");
 expect(await amount.inputValue()).toBe("750.35");
 expect(await save.isDisabled()).toBe(true);
 await page.evaluate('window.openFixture("reader",false)');
 await summary.waitFor({state:"detached"});
 expect(await pick.count()).toBe(0);
 expect(await page.evaluate("window.lookups.length")).toBe(4);
 expect(errors).toEqual([]);
 }finally{await browser.close()}
},35000);
