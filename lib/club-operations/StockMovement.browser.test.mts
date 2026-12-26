// @vitest-environment node
import {existsSync,readFileSync} from "node:fs";
import {resolve} from "node:path";
import {compile} from "tailwindcss";
import {build} from "esbuild";
import {chromium} from "playwright";
import {expect,it} from "vitest";

const executablePath=process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest=it.skipIf(process.env.GITHUB_WORKFLOW!=="SCE Design System governance"&&!existsSync(executablePath));

browserTest("later-date returns use the correct limit and preserve the chosen loan on a failed save",async()=>{
  const compiler=await compile(["theme","preflight","utilities"].map(part=>
    readFileSync(resolve("node_modules/tailwindcss",part+".css"),"utf8")).join("\n"));
  const css=compiler.build(["OperationForm","StockControls"].map(name=>
    readFileSync("lib/club-operations/"+name+".tsx","utf8")).join(" ").split(/[\s"'<>]+/));
  const result=await build({bundle:true,write:false,jsx:"automatic",platform:"browser",
    define:{"process.env.NODE_ENV":'"production"'},
    stdin:{loader:"tsx",resolveDir:process.cwd(),contents:`
      import {createRoot} from "react-dom/client";
      import {StockMovement} from "./lib/club-operations/StockControls";
      window.writes=[];
      async function save(data){
        window.writes.push(Object.fromEntries(data));
        return {message:"Test",stale:false};
      }
      createRoot(document.getElementById("root")).render(
        <StockMovement action={save} free={10} repairs={0}
          loan={{holder:"team:a",quantity:9,dates:[["",2],["2027-01-01",5],["2027-02-01",2]]}}/>);
    `}});
  const browser=await chromium.launch({executablePath,headless:true});
  try{
    const page=await browser.newPage({locale:"de-CH",viewport:{width:320,height:780}});
    await page.route("**/*",r=>r.abort());
    await page.setContent('<!doctype html><html lang="de"><body><div id="root" style="padding:16px"></div></body></html>');
    await page.addStyleTag({content:css});
    await page.addScriptTag({content:result.outputFiles[0]!.text});
    page.setDefaultTimeout(4000);
    const target=page.locator('[name="returnDue"]'),qty=page.getByRole("spinbutton");
    await target.waitFor();
    expect(await qty.getAttribute("max")).toBe("9");
    await qty.fill("3");
    await target.selectOption("2027-02-01");
    expect(await qty.getAttribute("max")).toBe("2");
    await page.getByRole("button",{name:"Zurücknehmen"}).click();
    expect(await page.evaluate(()=>(window as any).writes)).toEqual([]);
    await qty.fill("2");
    await page.locator('[name="action"]').selectOption("broken");
    await page.locator('[name="movementNote"]').fill("Fiktiver Defekt");
    await page.getByRole("button",{name:"In Reparatur übernehmen"}).click();
    await page.getByRole("alert").waitFor();
    expect(await target.inputValue()).toBe("2027-02-01");
    expect(await page.evaluate(()=>(window as any).writes)).toEqual([{
      action:"broken",holder:"team:a",returnDue:"2027-02-01",quantity:"2",movementNote:"Fiktiver Defekt",_inline:"yes"
    }]);
    for(const width of [320,390,768,1180,1600,2560,3440,5120]){
      await page.setViewportSize({width,height:850});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
    }
    expect(page.url()).toBe("about:blank");
  }finally{await browser.close()}
},45000);
