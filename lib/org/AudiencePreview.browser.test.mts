// @vitest-environment node
import {existsSync,readFileSync} from "node:fs";
import {resolve} from "node:path";
import {compile} from "tailwindcss";
import {build} from "esbuild";
import {chromium} from "playwright";
import {expect,it} from "vitest";

type FixtureWindow=Window & typeof globalThis & {calls:[string,FormDataEntryValue][][]};

const executablePath=process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest=it.skipIf(process.env.GITHUB_WORKFLOW!=="SCE Design System governance"&&!existsSync(executablePath));

browserTest("branch preview expands only on request and every selected unit can be inspected or excluded",async()=>{
  const compiler=await compile(["theme","preflight","utilities"].map(part=>
    readFileSync(resolve("node_modules/tailwindcss",part+".css"),"utf8")).join("\n"));
  const css=compiler.build((readFileSync("lib/org/AudiencePreview.tsx","utf8")+" "+readFileSync("components/ui/SwitchToggle.tsx","utf8")).split(/[\s"'<>]+/));
  const result=await build({bundle:true,write:false,jsx:"automatic",platform:"browser",
    define:{"process.env.NODE_ENV":'"production"'},
    stdin:{loader:"tsx",resolveDir:process.cwd(),contents:`
      import {createRoot} from "react-dom/client";
      import {AudiencePreview,UnitAudienceButton} from "./lib/org/AudiencePreview";
      window.calls=[];
      const units=Array.from({length:108},(_,i)=>({id:"u"+i,name:"Einheit "+i,
        parentId:i>4?"u4":i===1||i===2?"u0":i===3?"u1":null}));
      async function preview(_,data){
        window.calls.push(Array.from(data.entries()));
        return {total:3,viaGuardian:1,units:data.getAll("units").length};
      }
      createRoot(document.getElementById("root")).render(
        <>
          <UnitAudienceButton unit="u0"/>
          <AudiencePreview units={units} seasonName="Testjahr" preview={preview}>
            <UnitAudienceButton unit="u1"/><UnitAudienceButton unit="outside"/>
          </AudiencePreview>
        </>);
    `}});
  const browser=await chromium.launch({executablePath,headless:true});
  try{
    const page=await browser.newPage({locale:"de-CH",viewport:{width:320,height:780}});
    await page.route("**/*",r=>r.abort());
    await page.setContent('<!doctype html><html lang="de"><body><div id="root" style="padding:16px"></div></body></html>');
    await page.addStyleTag({content:css});
    await page.addScriptTag({content:result.outputFiles[0]!.text});
    page.setDefaultTimeout(4000);
    await page.locator("summary").click();
    const inputs=page.locator('[name="units"]');
    await inputs.first().check();
    await page.getByText("Vorschau berechnen · 1").click();
    await page.getByText("3 erreichbare Konten").waitFor();
    await page.getByRole("searchbox").fill("Einheit 107");
    await page.getByText("1 ausserhalb der Suche ausgewählt").waitFor();
    await page.getByText("Untereinheiten hinzufügen · 3").click();
    expect(await page.getByRole("status").count()).toBe(0);
    expect(await inputs.count()).toBe(4);
    await page.locator('[value="u1"]').click();
    expect(await inputs.count()).toBe(3);
    await page.getByLabel(/Kader und Trainerteams/).check();
    await page.getByText("Vorschau berechnen · 3").click();
    await page.getByText("3 erreichbare Konten").waitFor();
    expect(await page.evaluate(()=>(window as FixtureWindow).calls)).toEqual([
      [["units","u0"]],[["units","u0"],["units","u2"],["units","u3"],["roster","yes"]]
    ]);
    const add=page.getByRole("button",{name:"Zur Zielgruppe hinzufügen"});
    expect(await add.count()).toBe(1);
    await page.locator("summary").click();
    await add.click();
    await page.getByText("Vorschau berechnen · 4").waitFor();
    expect(await page.getByRole("status").count()).toBe(0);
    expect(await page.getByLabel(/Kader und Trainerteams/).isChecked()).toBe(false);
    expect(await page.evaluate(()=>document.activeElement?.tagName)).toBe("SUMMARY");
    await page.getByText("Zur Zielgruppenauswahl").click();
    expect(await inputs.count()).toBe(4);
    expect(await page.evaluate(()=>(window as FixtureWindow).calls.length)).toBe(2);
    await page.getByText("Auswahl löschen").click();
    await page.locator('[value="u4"]').check();
    await page.getByText(/Zu viele Untereinheiten/).waitFor();
    expect(await page.locator("input:checked").count()).toBe(1);
    for(const width of [320,390,768,1180,1600,2560,3440,5120]){
      await page.setViewportSize({width,height:850});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
    }
    expect(page.url()).toBe("about:blank");
  }finally{await browser.close()}
},45000);
