// @vitest-environment node
import { build } from "esbuild";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { expect, it } from "vitest";

const executablePath = process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest = it.skipIf(process.env.GITHUB_WORKFLOW !== "SCE Design System governance" && !existsSync(executablePath));
function fixture(persistence=false) {
  return build({ bundle:true, write:false, platform:"browser", jsx:"automatic", outdir:"funding-synthetic", entryNames:"funding",
    loader:{".module.css":"local-css"},alias:{"@":resolve(".")},define:{"process.env.NODE_ENV":'"production"'},
    stdin:{loader:"tsx",resolveDir:resolve("."),sourcefile:"funding.tsx",contents:`
      import {createRoot} from "react-dom/client";
      import {SeasonFundingPreview} from "@/components/admin/finance/SeasonFundingPreview";
      const base={teamId:"same",name:"Synthetic football team with long display name",seasonId:"s1",seasonName:"2026/27",from:"2027-01-01",through:"2027-06-30",primaryOrgUnit:{id:"org",name:"Synthetic Organisation"},annualShareMinor:40000};
      const baseline={kind:"ready",baselineId:"base",financeYearName:"2027",currency:"CHF",lines:[{id:"line",name:"Aufwand Material – very long account name",amountMinor:60000}],teams:[{...base,id:"first",state:"ELIGIBLE"},{...base,id:"second",seasonId:"s2",seasonName:"2027/28",from:"2027-07-01",through:"2027-12-31",state:"ELIGIBLE"},...Array.from({length:26},(_,i)=>({...base,id:"inactive-"+i,name:"Inactive synthetic team "+i,state:"SEASON_INACTIVE"}))]};
      let saved=null;
      const load=async()=>({...baseline,...(${persistence} ? {contextRevision:"fixture-revision",canReviewFunding:true,saved} : {})});
      const persist=async(input)=>{
        if(input.baselineId!=="base"||input.contextRevision!=="fixture-revision"||input.expectedRevision!==(saved?.revision??0)) throw Error("stale");
        saved={revision:input.expectedRevision+1,reviewedAt:"2026-12-31T01:00:00Z",current:true,drafts:input.drafts};
        return {ok:true,context:await load()};
      };
      createRoot(document.getElementById("root")).render(<SeasonFundingPreview yearId="year" baselineId="base" locale="de-CH" load={load} persist={${persistence} ? persist : undefined}/>);
    `}});
}
it("keeps the initial planner shell independent of editor-only styling",()=>{
  for(const file of ["DepartmentPlan.tsx","SeasonFundingPreview.tsx","CrossYearSeasonFundingPreview.tsx"]){
    const source=readFileSync(resolve("components/admin/finance",file),"utf8");
    expect(source).toContain('from "./budgetPlannerShell.module.css"');
    expect(source).not.toContain('from "./budgetReview.module.css"');
    expect(source).toContain("data-finance-budget-planner");
  }
  // Rules live in the one lazy editor graph, not a second root import chain.
  for(const file of ["SeasonFundingPreview.tsx","CrossYearSeasonFundingPreview.tsx"]){
    const source=readFileSync(resolve("components/admin/finance",file),"utf8");
    expect(source).toContain("loadFields()");
    expect(source).not.toMatch(/const loadRules|setRules|rules=\{rules\}/);
  }
  for(const file of ["SeasonFundingFields.tsx","CrossYearSeasonFundingFields.tsx"]){
    const source=readFileSync(resolve("components/admin/finance",file),"utf8");
    expect(source).toMatch(/import \{ (previewSeasonFunding|commonFundingTeamSeasons)/);
  }
  const shell=readFileSync(resolve("components/admin/finance/budgetPlannerShell.module.css"),"utf8");
  expect(shell).toContain("container-type:inline-size");
  expect(shell).not.toMatch(/\.fundingFields|\.attributionGrid|\.distribution/);
  const editor=readFileSync(resolve("components/admin/finance/budgetReview.module.css"),"utf8");
  expect(editor).toContain(":global([data-finance-budget-planner]) .commit");
  expect(editor).toContain(":global([data-finance-season-funding]) .commit");
});
it("bundles the actual planning preview and responsive CSS without external assets",async()=>{
  const bundle=await fixture();
  expect(bundle.outputFiles.some(file=>file.path.endsWith(".js"))).toBe(true);
  expect(bundle.outputFiles.find(file=>file.path.endsWith(".css"))?.text).toContain("@container");
});
browserTest("supports keyboard and touch-sized, responsive local-only planning across two seasons",async()=>{
  const bundle=await fixture();
  const js=bundle.outputFiles.find(file=>file.path.endsWith(".js"))!;
  const css=bundle.outputFiles.find(file=>file.path.endsWith(".css"))!;
  const browser=await chromium.launch({executablePath,headless:true});
  try {
    const page=await browser.newPage({viewport:{width:320,height:850},locale:"de-CH",reducedMotion:"reduce"});
    const errors:string[]=[];
    page.on("pageerror",error=>errors.push(error.message));
    await page.route("**/*",route=>route.abort());
    await page.setContent('<!doctype html><html lang="de"><body><main id="root"></main></body></html>');
    await page.addStyleTag({content:css.text+'\n*{box-sizing:border-box}body{margin:0;padding:12px;font:16px system-ui}button,input,select{font:inherit}button{background:none;border:0;cursor:pointer}:root{--sce-primary:#925024;--foreground:#18304a;--muted:#52606f;--surface:#fff;--surface-2:#f8f6f3;--surface-3:#eef0f2;--border:#c8d1dc;--border-strong:#aebbc9}'});
    await page.addScriptTag({content:js.text});
    const region=page.getByRole("region",{name:"Saisonbudgets planen"});
    const previewTrigger=region.getByRole("button",{name:"Vorschau öffnen"});
    await previewTrigger.waitFor();
    expect(await region.evaluate(el=>({container:getComputedStyle(el).containerType,border:getComputedStyle(el).borderTopWidth}))).toEqual({container:"inline-size",border:"1px"});
    expect(await previewTrigger.evaluate(el=>el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
    expect(await region.getByRole("combobox").count()).toBe(0);
    const originalTrigger=await previewTrigger.elementHandle();
    await previewTrigger.focus();
    await page.keyboard.press("Enter");
    await region.getByRole("combobox",{name:"Saison",exact:true}).waitFor();
    expect(await originalTrigger?.evaluate(el=>el.isConnected&&el.textContent==="Neu laden")).toBe(true);
    await region.getByRole("combobox",{name:"Team",exact:true}).selectOption("first");
    await region.getByRole("combobox",{name:"Aufwandskonto",exact:true}).selectOption("line");
    await region.getByLabel("Betrag (CHF)").fill("250");
    await region.getByRole("button",{name:"In Vorschau aufnehmen"}).click();
    expect(await region.getByText(/250.*CHF vorgeschlagen/).count()).toBe(1);
    await region.getByRole("button",{name:"Teamzuordnungen prüfen · 26"}).click();
    expect(await region.getByText("Seite 1 von 2").count()).toBe(1);
    await region.getByRole("button",{name:"Weiter"}).click();
    expect(await region.getByText("Seite 2 von 2").count()).toBe(1);
    for(const width of [320,390,768,1180,1600,2560,5120]){
      await page.setViewportSize({width,height:850});
      expect(await region.evaluate(el=>el.scrollWidth)).toBeLessThanOrEqual(Math.ceil((await region.boundingBox())!.width)+1);
      expect(await region.getByRole("combobox",{name:"Team",exact:true}).evaluate(el=>el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
      expect(await region.getByRole("button",{name:"In Vorschau aufnehmen"}).evaluate(el=>el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
    }
    await region.getByRole("combobox",{name:"Saison",exact:true}).selectOption("s2");
    await region.getByRole("combobox",{name:"Team",exact:true}).selectOption("second");
    await region.getByLabel("Betrag (CHF)").fill("200");
    expect(await region.getByText(/übersteigen den gespeicherten Jahresanteil/).count()).toBe(1);
    expect(await region.getByRole("button",{name:"In Vorschau aufnehmen"}).isDisabled()).toBe(true);
    expect(await region.getByRole("button",{name:/speichern|freigeben|bestellen/i}).count()).toBe(0);
    expect(errors).toEqual([]);
  } finally {await browser.close();}
},30000);

browserTest("requires explicit review, persists a complete set, reloads the current revision, and never implies spend authority",async()=>{
  const bundle=await fixture(true), js=bundle.outputFiles.find(file=>file.path.endsWith(".js"))!, css=bundle.outputFiles.find(file=>file.path.endsWith(".css"))!;
  const browser=await chromium.launch({executablePath,headless:true});
  try {
    const page=await browser.newPage({viewport:{width:390,height:850},locale:"de-CH"});
    const errors:string[]=[]; page.on("pageerror",error=>errors.push(error.message));
    await page.route("**/*",route=>route.abort());
    await page.setContent('<!doctype html><html lang="de"><body><main id="root"></main></body></html>');
    await page.addStyleTag({content:css.text});
    await page.addScriptTag({content:js.text});
    const region=page.getByRole("region",{name:"Saisonbudgets planen"});
    await region.getByRole("button",{name:"Vorschau öffnen"}).click();
    await region.getByRole("combobox",{name:"Team",exact:true}).selectOption("first");
    await region.getByRole("combobox",{name:"Aufwandskonto",exact:true}).selectOption("line");
    await region.getByLabel("Betrag (CHF)").fill("250");
    await region.getByRole("button",{name:"In Vorschau aufnehmen"}).click();
    expect(await region.getByText(/Nicht gespeichert, nicht reserviert/).count()).toBe(1);
    const confirm=region.getByRole("switch",{name:"Ich habe die Zuteilungen geprüft"});
    const save=region.getByRole("button",{name:"Zuteilungen speichern"});
    expect(await save.evaluate(el=>({display:getComputedStyle(el).display,background:getComputedStyle(el).backgroundColor,minHeight:getComputedStyle(el).minHeight}))).toEqual({display:"flex",background:"rgb(163, 80, 26)",minHeight:"44px"});
    expect(await confirm.getAttribute("aria-checked")).toBe("false");
    expect(await save.isDisabled()).toBe(true);
    await confirm.focus(); await page.keyboard.press("Space");
    expect(await confirm.getAttribute("aria-checked")).toBe("true");
    expect(await save.isEnabled()).toBe(true);
    await confirm.click();
    expect(await save.isDisabled()).toBe(true);
    expect(await region.getByText(/Nicht gespeichert, nicht reserviert/).count()).toBe(1);
    await confirm.click();
    await save.click();
    await region.getByText(/Geprüfte Zuteilungen · Version 1/).waitFor();
    expect(await region.getByText(/Keine Aussage zum verfügbaren Bestellbudget/).count()).toBe(1);
    expect(await region.getByText(/Gespeichert, nicht reserviert/).count()).toBe(1);
    await region.getByRole("button",{name:"Neu laden"}).click();
    await region.getByText(/Geprüfte Zuteilungen · Version 1/).waitFor();
    expect(await region.getByText(/250.*CHF vorgeschlagen/).count()).toBe(1);
    expect(await region.getByRole("switch",{name:"Ich habe die Zuteilungen geprüft"}).count()).toBe(0);
    expect(await region.getByRole("checkbox").count()).toBe(0);
    expect(errors).toEqual([]);
  }finally{await browser.close();}
},30000);

browserTest("attributes an existing source only after exact split and keyboard switch, with mobile cards and desktop table",async()=>{
  const bundle=await build({bundle:true,write:false,platform:"browser",jsx:"automatic",outdir:"funding-synthetic",entryNames:"attribution",loader:{".module.css":"local-css"},alias:{"@":resolve(".")},define:{"process.env.NODE_ENV":'"production"'},
    stdin:{loader:"tsx",resolveDir:resolve("."),sourcefile:"attribution.tsx",contents:`
      import {createRoot} from "react-dom/client";
      import {SeasonFundingAttribution} from "@/components/admin/finance/SeasonFundingAttribution";
      const row={id:"slice",teamSeasonId:"ts",teamName:"Synthetic long team display name",seasonName:"2027/28",accountName:"Material account",amountMinor:50000,approvedMinor:50000,bookedMinor:0,committedMinor:0,attributedRemainderMinor:50000};
      let snapshot={kind:"ready",currency:"CHF",revision:1,canAssign:true,rows:[row],commitments:[{id:"commit",title:"Existing material commitment",amountMinor:10000,targets:["slice"]}],actuals:[],unmatchedActualCount:0};
      const assign=async(kind,input)=>{
        if(kind!=="commitment"||input.expectedRevision!==1||input.sourceId!=="commit"||input.allocations.length!==1||input.allocations[0].targetId!=="slice"||input.allocations[0].amountMinor!==10000)throw Error("unexpected assignment");
        snapshot={...snapshot,revision:2,rows:[{...row,committedMinor:10000,attributedRemainderMinor:40000}],commitments:[]};
        return {ok:true,snapshot};
      };
      createRoot(document.getElementById("root")).render(<SeasonFundingAttribution yearId="year" baselineId="base" locale="de-CH" load={async()=>snapshot} assign={assign} onRevision={()=>{}}/>);
    `}});
  const js=bundle.outputFiles.find(f=>f.path.endsWith(".js"))!,css=bundle.outputFiles.find(f=>f.path.endsWith(".css"))!;
  const browser=await chromium.launch({executablePath,headless:true});
  try{
    const page=await browser.newPage({viewport:{width:390,height:850},locale:"de-CH"});
    const errors:string[]=[];page.on("pageerror",error=>errors.push(error.message));
    await page.route("**/*",route=>route.abort());
    await page.setContent('<html lang="de"><body><main id="root"></main></body></html>');
    await page.addStyleTag({content:css.text+'\n*{box-sizing:border-box}body{margin:0;padding:12px;font:16px system-ui}button,input,select{font:inherit}:root{--sce-primary:#925024;--foreground:#18304a;--muted:#52606f;--surface:#fff;--surface-2:#f8f6f3;--border:#c8d1dc;--border-strong:#aebbc9}'});
    await page.addScriptTag({content:js.text});
    const region=page.getByRole("region",{name:"Verpflichtungen und gebuchte Beträge"});
    await region.getByRole("button",{name:"Abstimmung öffnen"}).click();
    await region.getByRole("combobox",{name:"Position"}).selectOption("commit");
    const input=region.getByLabel(/Synthetic long team display name.*max/);
    const confirm=region.getByRole("switch",{name:"Zuordnung geprüft"});
    const save=region.getByRole("button",{name:"Zuordnung speichern"});
    await input.fill("99");expect(await confirm.isDisabled()).toBe(true);expect(await save.isDisabled()).toBe(true);
    await input.fill("100");expect(await save.isDisabled()).toBe(true);
    await confirm.focus();await page.keyboard.press("Space");expect(await confirm.getAttribute("aria-checked")).toBe("true");
    await input.fill("98");expect(await confirm.getAttribute("aria-checked")).toBe("false");
    await input.fill("100");await confirm.focus();await page.keyboard.press("Space");
    expect(await region.getByRole("checkbox").count()).toBe(0);
    for(const width of [320,390,768,1180,1600,2560]){
      await page.setViewportSize({width,height:850});
      expect(await region.evaluate(el=>el.scrollWidth)).toBeLessThanOrEqual(Math.ceil((await region.boundingBox())!.width)+1);
      expect(await input.evaluate(el=>el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
      expect(await region.getByRole("table").count()).toBe(width>=768?1:0);
      expect(await region.getByRole("article").count()).toBe(width<768?1:0);
    }
    await save.click();
    await region.getByText("Zuordnung gespeichert. Keine neue Buchung oder Zahlung erstellt.").waitFor();
    await region.getByRole("button",{name:"Neu laden"}).click();
    await region.getByRole("combobox",{name:"Position"}).waitFor();
    expect(await region.getByRole("combobox",{name:"Position"}).isDisabled()).toBe(true);
    expect(errors).toEqual([]);
  }finally{await browser.close();}
},30000);
