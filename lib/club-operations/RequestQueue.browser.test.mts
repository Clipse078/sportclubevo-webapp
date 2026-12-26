// @vitest-environment node
import {existsSync,readFileSync} from "node:fs";
import {resolve} from "node:path";
import {compile} from "tailwindcss";
import {build} from "esbuild";
import {chromium} from "playwright";
import {expect,it} from "vitest";

const executablePath=process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest=it.skipIf(process.env.GITHUB_WORKFLOW!=="SCE Design System governance"&&!existsSync(executablePath));

browserTest("inbox filters keep archived drafts separate and show only actions for the current actor",async()=>{
  const compiler=await compile(["theme","preflight","utilities"].map(part=>
    readFileSync(resolve("node_modules/tailwindcss",part+".css"),"utf8")).join("\n"));
  const css=compiler.build(readFileSync("lib/club-operations/RequestQueue.tsx","utf8").split(/[\s"'<>]+/));
  const result=await build({bundle:true,write:false,jsx:"automatic",platform:"browser",
    define:{"process.env.NODE_ENV":'"production"'},
    stdin:{loader:"tsx",resolveDir:process.cwd(),contents:`
      import {createRoot} from "react-dom/client";
      import {RequestQueue} from "./lib/club-operations/RequestQueue";
      const rows=Array.from({length:60},(_,i)=>({
        title:"Fiktiv "+i,category:"T".repeat(65),id:"item"+i,changed:"26.12.2026",
        material:i===1||i===4,archived:i===0,mine:i!==4&&i!==5,
        state:["draft","draft","returned","submitted","submitted","returned"][i]||"approved"
      }));
      const root=createRoot(document.getElementById("root"));
      rows[3].counterpart="Person Z";
      root.render(<RequestQueue rows={rows} inbox={false} initial=""/>);
      window.showInbox=()=>root.render(<RequestQueue key="review" inbox initial="" rows={rows.map((row,i)=>({
        ...row,material:i%2===0,category:"",mine:false,archived:false,state:"submitted",
        returnBy:i===26?{iso:"2026-12-24",label:"24.12.2026",expired:true,today:false}:
          i===2?{iso:"2026-12-26",label:"26.12.2026",expired:false,today:true}:undefined,
        counterpart:i===2?"Testmitglied":"Person "+i
      }))}/>);
    `}});
  const browser=await chromium.launch({executablePath,headless:true});
  try{
    const page=await browser.newPage({locale:"de-CH",viewport:{width:320,height:780}});
    await page.route("**/*",r=>r.abort());
    await page.setContent('<!doctype html><html lang="de"><body><div id="root" style="padding:16px"></div></body></html>');
    await page.addStyleTag({content:css});
    await page.addScriptTag({content:result.outputFiles[0]!.text});
    page.setDefaultTimeout(4000);
    const status=page.getByLabel("Antragsstatus");
    const rows=page.locator("a strong");
    await page.getByText("59 Anträge").waitFor();
    await page.getByText("Weiter",{exact:true}).click();
    await status.selectOption("todo");
    expect(await rows.allTextContents()).toEqual(["Fiktiv 1","Fiktiv 2","Fiktiv 4"]);
    await page.getByLabel("Nur Material").check();
    expect(await rows.allTextContents()).toEqual(["Fiktiv 1","Fiktiv 4"]);
    for(const width of [320,390,768,1180,1600,2560,3440,5120]){
      await page.setViewportSize({width,height:850});
      expect(await page.locator("section").evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
    }
    await status.selectOption("archive");
    expect(await rows.count()).toBe(0);
    await page.getByLabel("Nur Material").uncheck();
    expect(await rows.allTextContents()).toEqual(["Fiktiv 0"]);
    await page.getByRole("searchbox").fill("Anderes");
    await page.getByText("Filter löschen").click();
    expect(await rows.count()).toBe(25);
    await page.getByText("Freigabe durch Person Z").waitFor();
    await page.setViewportSize({width:320,height:780});
    await page.evaluate("window.showInbox()");
    await page.getByText("60 Anträge").waitFor();
    await page.getByText("1 Rückgabefrist verstrichen").waitFor();
    await page.getByLabel("Reihenfolge").selectOption("due");
    expect((await rows.allTextContents()).slice(0,3)).toEqual(["Fiktiv 26","Fiktiv 2","Fiktiv 0"]);
    await page.getByText("Rückgabe heute").waitFor();
    await page.getByText(/Neues Datum anfordern/).waitFor();
    expect(await page.locator("section").evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
    await page.getByText("Weiter",{exact:true}).click();
    await page.getByLabel("Reihenfolge").selectOption("old");
    expect(await rows.first().textContent()).toBe("Fiktiv 59");
    expect(await page.locator("a").first().innerText()).not.toContain("· item");
    await page.getByLabel("Nur Material").check();
    expect(await rows.first().textContent()).toBe("Fiktiv 58");
    await page.getByRole("searchbox").fill("testMITGLIED");
    await page.getByText("Von Testmitglied").waitFor();
    expect(await rows.allTextContents()).toEqual(["Fiktiv 2"]);
    await page.getByText("Filter löschen").click();
    expect(await rows.first().textContent()).toBe("Fiktiv 59");
    expect(await page.locator("section").evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
    expect(page.url()).toBe("about:blank");
  }finally{await browser.close()}
},45000);
