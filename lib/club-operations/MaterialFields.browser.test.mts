// @vitest-environment node
import {existsSync,readFileSync} from "node:fs";
import {resolve} from "node:path";
import {compile} from "tailwindcss";
import {build} from "esbuild";
import {chromium} from "playwright";
import {expect,it} from "vitest";

const executablePath=process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest=it.skipIf(process.env.GITHUB_WORKFLOW!=="SCE Design System governance"&&!existsSync(executablePath));

browserTest("requester can correct stock shortages and omit material without sending stale hidden fields",async()=>{
  const compiler=await compile(["theme","preflight","utilities"].map(part=>
    readFileSync(resolve("node_modules/tailwindcss",part+".css"),"utf8")).join("\n"));
  const css=compiler.build(["lib/club-operations/MaterialFields.tsx","components/ui/SwitchToggle.tsx"].flatMap(path=>readFileSync(path,"utf8").split(/[\s"'<>`]+/)));
  const result=await build({bundle:true,write:false,jsx:"automatic",platform:"browser",
    define:{"process.env.NODE_ENV":'"production"'},
    stdin:{loader:"tsx",resolveDir:process.cwd(),contents:`
      import {createRoot} from "react-dom/client";
      import {MaterialFields} from "./lib/club-operations/MaterialFields";
      const root=createRoot(document.getElementById("root"));
      window.attempts=0;
      const loadSeasons=async(team)=>[{id:team+"-season",name:"2026/27"}];
      const lookupCustodians=async()=>[{id:"person:custodian",name:"Synthetic Custodian"}];
      window.startEmpty=()=>root.render(<form key="lazy"><MaterialFields loadSeasons={loadSeasons} lookupCustodians={lookupCustodians} today="2026-12-26" articles={[]} teams={[]}
        loadAction={async()=>++window.attempts===1?null:{
          articles:[{id:"ball",name:"Ball",free:5}],teams:[{id:"green",name:"Team Grün"}]
        }}/></form>);
      root.render(<form>
        <MaterialFields loadSeasons={loadSeasons} lookupCustodians={lookupCustodians} initial={{team:"blue",article:"box",quantity:5,due:"2027-01-01",teamSeasonId:"blue-season",custodian:{id:"person:custodian",name:"Synthetic Custodian"}}}
          teams={[{id:"blue",name:"Team Blau"},{id:"blue2",name:"Team Blau"}]} today="2026-12-26"
          articles={[{id:"box",name:"Testbox".repeat(20),free:3},{id:"bag",name:"Tasche",free:0},{id:"bag2",name:"Tasche",free:0},{id:"serial",name:"Synthetic serial",free:0,trackingMode:"serialized"}]}/>
      </form>);
    `}});
  const browser=await chromium.launch({executablePath,headless:true});
  try{
    const page=await browser.newPage({locale:"de-CH"});
    await page.route("**/*",r=>r.abort());
    await page.setContent('<!doctype html><html lang="de"><body><div id="root" style="padding:16px"></div></body></html>');
    await page.addStyleTag({content:css});
    await page.addScriptTag({content:result.outputFiles[0]!.text});
    await page.getByText(/Es fehlen 2 Stück/).waitFor();
    expect(await page.getByRole("option",{name:"Team Blau · Team 1"}).count()).toBe(1);
    expect(await page.getByRole("option",{name:"Tasche · Artikel 2 (0 verfügbar)"}).count()).toBe(1);
    expect(await page.locator('[name="team"]').inputValue()).toBe("blue");
    const valid=()=>page.locator("form").evaluate(f=>(f as HTMLFormElement).checkValidity());
    expect(await valid()).toBe(false);
    await page.locator('[name="teamSeasonId"] option[value="blue-season"]').waitFor({state:"attached"});
    const shortage=page.getByRole("switch",{name:/Fehlmenge von 2 Stück/});
    await shortage.waitFor({state:"visible"});
    expect(await shortage.getAttribute("aria-checked")).toBe("false");
    await shortage.focus();
    await page.keyboard.press("Space");
    expect(await shortage.getAttribute("aria-checked")).toBe("true");
    expect(await page.locator('[name="shortageReview"]').inputValue()).toBe("yes");
    expect(await valid()).toBe(true);
    expect(await page.locator('[name="shortageExpected"]').inputValue()).toBe("2");
    await page.getByRole("spinbutton").fill("6");
    expect(await valid()).toBe(false);
    expect(await page.locator('[name="shortageExpected"]').count()).toBe(0);
    expect(await page.locator('[name="shortageReview"]').count()).toBe(0);
    expect(await page.getByRole("switch",{name:/Fehlmenge von 3 Stück/}).getAttribute("aria-checked")).toBe("false");
    await page.getByRole("spinbutton").fill("5");
    for(const width of [320,390,768,1180,1600,2560,3440,5120]){
      await page.setViewportSize({width,height:850});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
    }
    await page.getByRole("spinbutton").fill("3");
    await page.locator('[name="teamSeasonId"] option[value="blue-season"]').waitFor({state:"attached"});
    expect(await valid()).toBe(true);
    await page.locator('[name="due"]').fill("2026-12-25");
    expect(await valid()).toBe(false);
    await page.locator('[name="article"]').selectOption("bag");
    await page.getByText(/Kein Bestand frei/).waitFor();
    expect(await page.getByRole("spinbutton").inputValue()).toBe("1");
    const zero=page.getByRole("switch",{name:/Fehlmenge von 1 Stück/});
    await zero.waitFor({state:"visible"});
    expect(await zero.getAttribute("aria-checked")).toBe("false");
    await zero.click();
    expect(await page.locator('[name="shortageExpected"]').inputValue()).toBe("1");
    await zero.click();
    expect(await page.locator('[name="shortageExpected"]').count()).toBe(0);
    await page.locator('[name="article"]').selectOption("serial");
    await page.getByRole("spinbutton").fill("2");
    await page.getByText("Für einen Serienartikel genau ein Stück anfordern.").waitFor();
    expect(await page.getByRole("switch",{name:/Fehlmenge/}).count()).toBe(0);
    expect(await page.locator('[name="shortageExpected"]').count()).toBe(0);
    expect(await page.getByRole("spinbutton").evaluate(el=>(el as HTMLInputElement).checkValidity())).toBe(false);
    await page.getByRole("spinbutton").fill("1");
    const single=page.getByRole("switch",{name:/Fehlmenge von 1 Stück/});
    await single.click();
    expect(await page.getByRole("spinbutton").getAttribute("max")).toBe("1");
    expect(await page.locator('[name="shortageExpected"]').inputValue()).toBe("1");
    await page.locator('[name="article"]').selectOption("");
    expect(await valid()).toBe(true);
    expect(await page.locator("form").evaluate(f=>Object.fromEntries(new FormData(f as HTMLFormElement)))).toEqual({article:""});
    await page.evaluate(()=>Reflect.get(window,"startEmpty")());
    const toggle=page.locator("summary");
    await page.locator("details:not([open])").waitFor();
    expect(await page.evaluate(()=>Reflect.get(window,"attempts"))).toBe(0);
    await toggle.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("alert").waitFor();
    await page.getByText("Erneut versuchen").click();
    await page.locator('[name="article"]').selectOption("ball");
    await page.locator('[name="team"]').selectOption("green");
    await page.locator('[name="teamSeasonId"]').selectOption("green-season");
    await page.getByRole("combobox",{name:"Verantwortliche Person suchen"}).fill("Custodian");
    await page.getByRole("option",{name:"Synthetic Custodian"}).click();
    expect(await page.locator('[name="custodian"]').inputValue()).toBe("person:custodian");
    await page.getByRole("spinbutton").fill("3");
    await toggle.click();
    await page.getByText("3 × Ball").waitFor();
    await toggle.click();
    expect(await page.locator('[name="team"]').inputValue()).toBe("green");
    expect(await page.evaluate(()=>Reflect.get(window,"attempts"))).toBe(2);
  }finally{await browser.close()}
},45000);

