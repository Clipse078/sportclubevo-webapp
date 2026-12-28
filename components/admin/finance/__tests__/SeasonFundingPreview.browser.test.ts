// @vitest-environment node
import { build } from "esbuild";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { expect, it } from "vitest";

const executablePath = process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest = it.skipIf(process.env.GITHUB_WORKFLOW !== "SCE Design System governance" && !existsSync(executablePath));
function fixture() {
  return build({ bundle:true, write:false, platform:"browser", jsx:"automatic", outdir:"funding-synthetic", entryNames:"funding",
    loader:{".module.css":"local-css"},alias:{"@":resolve(".")},define:{"process.env.NODE_ENV":'"production"'},
    stdin:{loader:"tsx",resolveDir:resolve("."),sourcefile:"funding.tsx",contents:`
      import {createRoot} from "react-dom/client";
      import {SeasonFundingPreview} from "@/components/admin/finance/SeasonFundingPreview";
      const base={teamId:"same",name:"Synthetic football team with long display name",seasonId:"s1",seasonName:"2026/27",from:"2027-01-01",through:"2027-06-30",primaryOrgUnit:{id:"org",name:"Synthetic Organisation"},annualShareMinor:40000};
      const load=async()=>({kind:"ready",baselineId:"base",financeYearName:"2027",currency:"CHF",lines:[{id:"line",name:"Aufwand Material – very long account name",amountMinor:60000}],teams:[{...base,id:"first",state:"ELIGIBLE"},{...base,id:"second",seasonId:"s2",seasonName:"2027/28",from:"2027-07-01",through:"2027-12-31",state:"ELIGIBLE"},...Array.from({length:26},(_,i)=>({...base,id:"inactive-"+i,name:"Inactive synthetic team "+i,state:"SEASON_INACTIVE"}))]});
      createRoot(document.getElementById("root")).render(<SeasonFundingPreview yearId="year" baselineId="base" locale="de-CH" load={load}/>);
    `}});
}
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
    await region.getByRole("button",{name:"Vorschau öffnen"}).focus();
    await page.keyboard.press("Enter");
    await region.getByRole("combobox",{name:"Saison",exact:true}).waitFor();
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
