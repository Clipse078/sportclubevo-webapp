// @vitest-environment node
import {existsSync,readFileSync} from "node:fs";
import {resolve} from "node:path";
import {compile} from "tailwindcss";
import {build} from "esbuild";
import {chromium} from "playwright";
import {expect,it} from "vitest";

type FixtureWindow=Window & typeof globalThis & {writes:[string,FormDataEntryValue][][]};

const executablePath=process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest=it.skipIf(process.env.GITHUB_WORKFLOW!=="SCE Design System governance"&&!existsSync(executablePath));

browserTest("template recipients stay explicit through search, retry and returning to a solo assignment",async()=>{
  const compiler=await compile(["theme","preflight","utilities"].map(part=>
    readFileSync(resolve("node_modules/tailwindcss",part+".css"),"utf8")).join("\n"));
  const css=compiler.build([readFileSync("components/ui/SwitchToggle.tsx","utf8"), ...["OperationForm","TemplateTargets"].map(name=>
    readFileSync("lib/club-operations/"+name+".tsx","utf8"))].join(" ").split(/[\s"'<>]+/));
  const result=await build({bundle:true,write:false,jsx:"automatic",platform:"browser",
    define:{"process.env.NODE_ENV":'"production"'},
    stdin:{loader:"tsx",resolveDir:process.cwd(),contents:`
      import {createRoot} from "react-dom/client";
      import {OperationForm} from "./lib/club-operations/OperationForm";
      import {TemplateTargets} from "./lib/club-operations/TemplateTargets";
      window.writes=[];
      const people=Array.from({length:32},(_,i)=>({id:"test"+i,firstName:"Beispiel "+i,lastName:"x".repeat(80)}));
      people[9].firstName=people[10].firstName="Gleich";
      people[9].lastName=people[10].lastName="Test";
      async function save(data){
        window.writes.push(Array.from(data.entries()));
        return {message:"Test",stale:false};
      }
      createRoot(document.getElementById("root")).render(
        <OperationForm action={save}><TemplateTargets user="test0" people={people}/></OperationForm>);
    `}});
  const browser=await chromium.launch({executablePath,headless:true});
  try{
    const page=await browser.newPage({locale:"de-CH",viewport:{width:320,height:780}});
    await page.route("**/*",r=>r.abort());
    await page.setContent('<!doctype html><html lang="de"><body><div id="root" style="padding:16px"></div></body></html>');
    await page.addStyleTag({content:css});
    await page.addScriptTag({content:result.outputFiles[0]!.text});
    page.setDefaultTimeout(4000);
    const toggle=page.getByLabel("Mehrere Personen auswählen");
    const submit=page.getByRole("button",{name:/Formular zuweisen/});
    expect(await page.getByRole("combobox").inputValue()).toBe("test0");
    expect(await page.getByRole("option",{name:"Gleich Test · Konto 1",exact:true}).count()).toBe(1);
    expect(await page.getByRole("option",{name:"Gleich Test · Konto 2",exact:true}).count()).toBe(1);
    await toggle.check();
    expect(await submit.isDisabled()).toBe(true);
    expect(await page.getByRole("switch",{name:/Beispiel 0 /}).count()).toBe(0);
    const search=page.getByRole("searchbox");
    await page.getByRole("switch",{name:/Beispiel 1 /}).check();
    await search.fill("Beispiel 29");
    await search.press("Enter");
    await page.getByText(/1 ausserhalb der Suche/).waitFor();
    await page.getByRole("switch",{name:/Beispiel 29/}).check();
    await submit.click();
    await page.getByRole("alert").waitFor();
    expect(await page.locator('[name="owner"]').count()).toBe(2);
    await page.getByText("Alle anzeigen").click();
    for(const width of [320,390,768,1180,1600,2560,3440,5120]){
      await page.setViewportSize({width,height:850});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
    }
    await toggle.uncheck();
    await submit.click();
    await page.waitForFunction(()=>(window as FixtureWindow).writes.length===2);
    expect(await page.evaluate(()=>(window as FixtureWindow).writes)).toEqual([
      [["batch","yes"],["owner","test1"],["owner","test29"],["_inline","yes"]],
      [["owner","test0"],["_inline","yes"]]
    ]);
    expect(page.url()).toBe("about:blank");
  }finally{await browser.close()}
},45000);
