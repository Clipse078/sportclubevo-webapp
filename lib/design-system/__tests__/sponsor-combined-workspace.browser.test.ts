// @vitest-environment node
import {compile} from 'tailwindcss';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {existsSync,readFileSync,mkdirSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {resolve} from 'node:path';
import {build} from 'esbuild';
import {chromium} from 'playwright';
import {it,expect} from 'vitest';
const executablePath = process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest = it.skipIf(process.env.GITHUB_WORKFLOW !== "SCE Design System governance" && !existsSync(executablePath));


// Real record, engagement and conversation controls with in-memory actions.
// Host shell, contracts subpanel, fields, internal comments and identity are fixtures.
browserTest("keeps sponsor billing, private comments and external review independent at narrow widths",async()=>{
  const css=await compile(["theme","preflight","utilities"].map(k=>readFileSync("node_modules/tailwindcss/"+k+".css","utf8")).join("\n"));
  const bundle=await build({metafile:true,bundle:true,write:false,platform:"browser",jsx:"automatic",alias:{"@":resolve(".")},
    define:{"process.env.NODE_ENV":'"production"'},
    stdin:{resolveDir:resolve("."),loader:"tsx",contents:`
      import {createRoot} from "react-dom/client";
      import {SponsorOrganisationWorkspace as Workspace} from "@/components/admin/sponsoring/SponsorOrganisationWorkspace";
      const contacts=["Ada","Bea"].map((firstName,i)=>({firstName,lastName:"Test",id:"c"+i,
        email:"contact"+i+"@example.invalid",phone:null,isPrimary:i===0,isActive:true}));
      const organisation={id:"synthetic",name:"Test",status:"ACTIVE",notes:"",categoryId:null,category:null,contacts};
      window.calls=[];window.refreshes=0;
      window.fetch=(path,init)=>new Promise((resolve,reject)=>{
        window.calls.push({path,method:init.method});
        window.reply=(status,json)=>status===0?reject(new Error("offline")):resolve(new Response(JSON.stringify(json),{status}));
      });
      const root=createRoot(document.getElementById("root"));
 import {EngagementDesk} from "@/components/admin/sponsoring/EngagementDesk";
 const deal={id:"a",title:"Business Club Saison 26/27",sponsor:{name:"A",status:"ACTIVE"},sponsorId:"s",amountMinor:75035,
 annual:true,automatic:true,contractId:"old",firstOn:"2025-01-01",endOn:"2026-01-01",eventId:"old-event",event:null,
 costCenter:"ABC",benefit:"Bandenwerbung",display:false,requests:[]};
 const deals=[deal,{...deal,id:"duplicate",contractId:"unlimited",contract:{status:"ACTIVE",startDate:"2025-01-01",endDate:null}},{...deal,id:"b",title:"Long".repeat(16),benefit:"Long".repeat(42),costCenter:"x".repeat(46),event:{title:"Sommerturnier".repeat(12)}}];
 const contract={id:"current",status:"ACTIVE",startDate:"2026-01-01",endDate:"2030-12-31"};


 import {RecordMessageComposer} from "@/components/admin/communication/shared/RecordMessageComposer";
 import {ContextEmailHistoryPanel} from "@/components/admin/communication/shared/ContextEmailHistoryPanel";
 const message={id:"record-inbound-"+"a".repeat(64),direction:"INBOUND",status:"RECEIVED",fromAddress:"contact0@example.invalid",toAddresses:[],subject:"Vertrag",bodyText:"Dokument erhalten. "+"LANG".repeat(66),bodyHtmlSanitized:null,receivedAt:"2026-12-23T12:00:00Z",sentAt:null,deliveryError:null,attachments:[]};
 const makeCandidate=(email,label)=>({email,labels:[label]});
 const candidates=[makeCandidate("main@example.invalid","Firma"),makeCandidate("pay@example.invalid","Rechnungen"),makeCandidate(message.fromAddress,"Ada Test")];
 window.reviews=[];
 window.renderRole=(manage,active=true)=>root.render(<div className="sce-premium-workspace min-w-0 space-y-4">
 <Workspace organisation={{...organisation,id:"s",status:active?"ACTIVE":"ARCHIVED",companyEmail:candidates[0].email,invoiceEmail:candidates[1].email,notes:"Nur Profilnotiz"}} canManage={manage} categories={[]} contracts={[]}/>
 {manage&&<EngagementDesk deals={deals} contracts={[contract]} day="2026-12-24" sponsorId="s" manage={active} simulate={async data=>{window.calls.push(data);throw Error("unexpected change")}} />}
 <section id="sponsor-comments">Interne Kommentare · NUR-INTERN-070</section>
 <ContextEmailHistoryPanel baseHref="/dashboard/sponsoring/s" state="ready" items={[]}
  composer={manage&&active?timeline=><RecordMessageComposer maxRecipients={25}
   loadRecipients={async source=>({ok:true,candidates:source?[candidates[2]]:candidates,excludedCount:0})}
   reviewDraft={async draft=>{window.reviews.push(draft);return {ok:true,...draft,recipients:draft.selectedEmails}}}>{timeline}</RecordMessageComposer>:undefined}
  recordHistory={{messages:[message],beforeMessageId:null,invalidCursor:false}}/>
 </div>);
 window.renderRole(true);
    `},
    plugins:[{name:"synthetic",setup(b){
      b.onResolve({filter:/^(next\/(navigation|image|link)|@\/lib\/sponsoring\/engagements\/actions|@\/components\/(ui\/page|shared\/PersonAvatar|admin\/sponsoring\/(SponsorContractsSection|SponsorLogoUpload))|@\/lib\/sponsoring\/sponsor-(billing-details|labels)|\.\/Sponsor(BillingFields|CompanyFields|LabelsField))$/},()=>({path:"stub",namespace:"fixture"}));
      b.onLoad({filter:/.*/,namespace:"fixture"},()=>({loader:"jsx",resolveDir:resolve("."),contents:`
        export const changeDeal=()=>{throw Error()},previewDealInvoice=changeDeal;
        export default function Link({children,...props}){return <a {...props}>{children}</a>}
        export const useRouter=()=>({refresh(){window.refreshes++}});
        export function SectionCard({children}){return <section>{children}</section>}
        export const PersonAvatar=()=>null,SponsorLogoUpload=PersonAvatar,SponsorContractsSection=PersonAvatar,
          SponsorLabelPills=PersonAvatar,SponsorLabelsField=PersonAvatar,SponsorBillingFields=PersonAvatar,SponsorCompanyFields=PersonAvatar;
        export const EMPTY_SPONSOR_BILLING_ADDRESS={},formatSponsorBillingAddress=()=>"",readSponsorCompanyFields=()=>({}),
          SPONSOR_COMPANY_FORM_KEYS=[],getSponsorLabelColor=()=>"",sponsorLabelKey=x=>x;
      `}));
    }}]});
 const src=Object.keys(bundle.metafile.inputs).filter(x=>/^(lib|components)\//.test(x)).map(x=>readFileSync(x,'utf8')).join(" ");
 const style=css.build(src.split(/[\s"'<>\x60]+/));
  const browser=await chromium.launch({executablePath});
  try{
    const page=await browser.newPage({viewport:{width:320,height:900},reducedMotion:"reduce"});
    page.setDefaultTimeout(5000);
    const errors:string[]=[];
    page.on("pageerror",error=>errors.push(error.message));
    await page.route("**/*",route=>{errors.push(route.request().url());return route.abort()});
    const html='<!doctype html><html lang="de"><body data-sce-theme="white" class="sce-warm-layout"><main id="root"></main></body></html>';
    await page.setContent(html);
    const globals=readFileSync("app/globals.css","utf8");
    const base=globals.match(/\.fca-button-(?:primary|secondary) \{[^}]*\}|\.fca-input,\s*\.fca-select,\s*\.fca-textarea\s*\{[^}]*\}|\.sce-toolbar-select\s*\{[^}]*\}/g);
    expect(base?.length).toBeGreaterThanOrEqual(4);
    const styles=style+base!.join("\n")+"\n"+readFileSync("app/warm-layout.css","utf8")+"\n:root{--foreground:#18304a;--text-2:#52606f;--muted:#52606f;--sce-primary:#925024;--surface:#fff;--surface-2:#f5f7fa;--border:#d3d8df;--sce-surface-standard:#fff;--sce-surface-border:#d3d8df}body{padding:12px;color:var(--foreground)}#root{max-width:1200px;margin:auto}";
    await page.addStyleTag({content:styles});
    await page.addScriptTag({content:bundle.outputFiles[0]!.text});

    const panel=page.locator("#context-email-history");
    const compose=panel.getByRole("button",{name:"Nachricht verfassen"});
    const periods=page.getByText("+ Engagement hinzufügen");
    await compose.waitFor();
    expect(await page.evaluate(()=>Array.from(document.querySelectorAll("#sponsor-overview,#sponsor-contacts,#sponsor-invoice-requests,#sponsor-comments,#context-email-history"),el=>el.id))).toEqual(["sponsor-overview","sponsor-contacts","sponsor-invoice-requests","sponsor-comments","context-email-history"]);
    expect(await page.locator('a[href="#sponsor-contract-unlimited"]').first().textContent()).toBe("Unbefristet");
    expect(await page.locator('a[href="#sponsor-contract-old"]').count()).toBe(0);
    expect(await page.getByText(/Vertrag nicht verfügbar/).count()).toBeGreaterThan(0);
    await periods.press("Enter");
    await page.locator('input[name="firstOn"]').fill("2026-01-01");
    await page.locator('select[name="interval"]').selectOption("auto");
    await page.locator('input[name="amount"]').fill("840.75");
    await compose.press("Enter");
    const editor=panel.getByRole("textbox",{name:"Nachricht",exact:true});
    await editor.fill("Danke für die Unterlagen.");
    await panel.getByRole("checkbox").first().press("Space");
    await panel.getByRole("checkbox").last().press("Space");
    await panel.getByRole("button",{name:"Nachricht prüfen"}).press("Enter");
    await panel.getByRole("region",{name:"Geprüfte Nachricht"}).waitFor();
    expect(await page.evaluate("window.reviews")).toEqual([expect.objectContaining({selectedEmails:["main@example.invalid","contact0@example.invalid"],bodyText:"Danke für die Unterlagen."})]);
    expect(await panel.textContent()).not.toMatch(/NUR-INTERN|Nur Profilnotiz/);
    expect(await page.locator('select[name="interval"]').inputValue()).toBe("auto");
    for(const width of [320,390,768,1180,1600,2560,3440,5120]){
     await page.setViewportSize({width,height:900});
     const overflow=await page.evaluate(()=>[document.documentElement,...document.querySelectorAll("#sponsor-overview,#sponsor-contacts,#sponsor-invoice-requests,#context-email-history")].filter(el=>el.scrollWidth-el.clientWidth>1).map(el=>el.id));
     expect(overflow,"width "+width).toEqual([]);
     const benefit=page.getByText("Long".repeat(42),{exact:true}).first();
     expect(await benefit.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
     for (const name of ["Verein oder Anlass","Abrechnungsjahr","Rechnungsstatus"]) {
       const box=await page.getByRole("combobox",{name,exact:true}).boundingBox();
       expect(box?.height).toBeGreaterThanOrEqual(44);
     }

    }
    await page.setViewportSize({width:768,height:900});
    await page.evaluate(()=>document.body.style.zoom="2");
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(769);
    await page.emulateMedia({forcedColors:"active"});
    expect(await editor.inputValue()).toBe("Danke für die Unterlagen.");
    expect(await page.locator('input[name="amount"]').inputValue()).toBe("840.75");
    expect(await page.evaluate("JSON.stringify(window.reviews)")).not.toMatch(/NUR-INTERN|Nur Profilnotiz|840.75|Business Club/);
    for(const role of ["archived","reader"]){
      await page.evaluate(role==="archived"?"window.renderRole(true,false)":"window.renderRole(false,true)");
      await editor.waitFor({state:"detached"});
      expect(await panel.getByRole("checkbox").count()).toBe(0);
      expect(await compose.count()).toBe(0);
      expect(await periods.count()).toBe(0);
      await panel.getByRole("article").waitFor();
      await page.waitForFunction(archived=>!!document.querySelector("#sponsor-invoice-requests")===archived,role==="archived");
    }
    expect(await page.evaluate("window.calls")).toEqual([]);
    expect(errors).toEqual([]);
    if(process.env.GITHUB_WORKFLOW==="SCE Design System governance" || process.env.SCE_TEST_FULL_CHROMIUM==="1"){
      await checkNativeZoom(html,styles,bundle.outputFiles[0]!.text);
    }
  }finally{await browser.close()}
},60000);

// A headless shell cannot load extensions. Governance CI installs full
// Chromium. Exercise its real tab zoom in a disposable, network-isolated
// profile with a permission-free worker. Both viewport and DPR must change.
async function checkNativeZoom(html:string,styles:string,script:string) {
  const dir=mkdtempSync(join(tmpdir(),"sce-sponsor-zoom-"));
  try {
    writeFileSync(join(dir,"manifest.json"),JSON.stringify({
      name:"Synthetic sponsor zoom",version:"1.0",manifest_version:3,
      background:{service_worker:"zoom.js"},
    }));
    writeFileSync(join(dir,"zoom.js"),"chrome.runtime.onInstalled.addListener(()=>{});");
    const context=await chromium.launchPersistentContext("",{
      channel:"chromium",headless:true,viewport:null,reducedMotion:"reduce",
      ignoreDefaultArgs:["--disable-extensions"],
      args:["--window-size=1280,960","--disable-extensions-except="+dir,"--load-extension="+dir],
    });
    try{
      const origin="https://sponsor-fixture.invalid/";
      const errors:string[]=[];
      await context.route("**/*",route=>{
        if(route.request().url()===origin&&route.request().isNavigationRequest()){
          return route.fulfill({contentType:"text/html",body:html});
        }
        return route.abort();
      });
      const worker=context.serviceWorkers()[0]??await context.waitForEvent("serviceworker",{timeout:8000});
      expect(worker.url()).toMatch(/^chrome-extension:\/\/[a-p]{32}\/zoom\.js$/);
      const page=context.pages()[0]??await context.newPage();
      page.setDefaultTimeout(6000);
      page.on("pageerror",err=>errors.push(err.message));
      await page.goto(origin);
      await page.addStyleTag({content:styles});
      await page.addScriptTag({content:script});
      await page.getByText("+ Engagement hinzufügen").press("Enter");
      await page.locator("input[name=amount]").fill("840.75");
      const panel=page.locator("#context-email-history");
      await panel.getByRole("button",{name:"Nachricht verfassen"}).press("Enter");
      const editor=panel.getByRole("textbox",{name:"Nachricht",exact:true});
      await editor.fill("Rückmeldung zum Vertrag");
      await panel.getByRole("checkbox").first().press("Space");
      await page.bringToFront();
      const before=await page.evaluate(()=>({width:innerWidth,dpr:devicePixelRatio}));
      const zoom=await worker.evaluate(`(async()=>{
        const [tab]=await chrome.tabs.query({active:true});
        await chrome.tabs.setZoom(tab.id,2);
        return chrome.tabs.getZoom(tab.id);
      })()`);
      expect(zoom).toBeCloseTo(2,2);
      await page.waitForFunction(({width,dpr})=>Math.abs(innerWidth*2-width)<=2&&
        Math.abs(devicePixelRatio-2*dpr)<0.03,before,{timeout:5000});
      await panel.getByRole("button",{name:"Nachricht prüfen"}).press("Enter");
      const preview=panel.getByRole("region",{name:"Geprüfte Nachricht"});
      await preview.waitFor();
      expect(await preview.evaluate(el=>el===document.activeElement)).toBe(true);
      expect(await editor.inputValue()).toBe("Rückmeldung zum Vertrag");
      expect(await page.locator("input[name=amount]").inputValue()).toBe("840.75");
      expect(await page.evaluate(()=>[document.documentElement,...document.querySelectorAll("#sponsor-overview,#sponsor-contacts,#sponsor-invoice-requests,#context-email-history")].filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.id||el.tagName))).toEqual([]);
      expect(await page.evaluate("window.calls")).toEqual([]);
      expect(errors).toEqual([]);
      // Playwright applies a CSS-pixel clip even to a viewport screenshot.
      // Capture the unscaled browser surface at the native tab zoom instead.
      await preview.evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
      await page.evaluate(()=>document.fonts.ready.then(()=>true));
      await page.evaluate(() => new Promise<void>(resolve =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
      const session=await context.newCDPSession(page);
      const {data}=await session.send("Page.captureScreenshot",{
        format:"png",fromSurface:true,captureBeyondViewport:false,
      });
      await session.detach();
      mkdirSync("test-results/sce-list-selection",{recursive:true});
      writeFileSync("test-results/sce-list-selection/sponsor-native-zoom.png",Buffer.from(data,"base64"));
      const ink=await preview.evaluate(async (el,source)=>{
        const rect=el.getBoundingClientRect();
        if(rect.top<0||rect.bottom>innerHeight||rect.left<0||rect.right>innerWidth)return 0;
        const image=new Image();
        image.src="data:image/png;base64,"+source;
        await image.decode();
        const canvas=document.createElement("canvas");
        canvas.width=innerWidth;canvas.height=innerHeight;
        const ctx=canvas.getContext("2d")!;
        ctx.drawImage(image,0,0,innerWidth,innerHeight);
        const pixels=ctx.getImageData(rect.left+5,rect.top+5,rect.width-10,rect.height-10).data;
        let dark=0;
        for(let i=0;i<pixels.length;i+=4) if(pixels[i]!<160&&pixels[i+1]!<160&&pixels[i+2]!<160)dark++;
        return dark;
      },data);
      expect(ink,"Visible text in the native zoom preview").toBeGreaterThan(100);
    } finally {await context.close()}
  } finally {rmSync(dir,{recursive:true,force:true})}
}
