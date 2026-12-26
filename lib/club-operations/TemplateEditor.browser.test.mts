// @vitest-environment node
import {existsSync,readFileSync} from "node:fs";
import {resolve} from "node:path";
import {compile} from "tailwindcss";
import {build} from "esbuild";
import {chromium} from "playwright";
import {expect,it} from "vitest";

type FixtureWindow=Window & typeof globalThis & {writes:[import("./templates").Definition,boolean][]};

const executablePath=process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest=it.skipIf(process.env.GITHUB_WORKFLOW!=="SCE Design System governance"&&!existsSync(executablePath));

browserTest("version editor validates, moves required choices and isolates preview answers",async()=>{
  const compiler=await compile(["theme","preflight","utilities"].map(part=>
    readFileSync(resolve("node_modules/tailwindcss",part+".css"),"utf8")).join("\n"));
  const css=compiler.build(["OperationForm","TemplateEditor"].map(name=>
    readFileSync("lib/club-operations/"+name+".tsx","utf8")).join(" ").split(/[\s"'<>]+/));
  const result=await build({bundle:true,write:false,jsx:"automatic",platform:"browser",
    define:{"process.env.NODE_ENV":'"production"'},
    stdin:{loader:"tsx",resolveDir:process.cwd(),contents:`
      import {createRoot} from "react-dom/client";
      import {TemplateEditor} from "./lib/club-operations/TemplateEditor";
      import {definition} from "./lib/club-operations/templates";
      window.writes=[];
      async function save(data){
        window.writes.push([definition(data),data.has("answer0")]);
        return {message:"Veraltet",stale:true};
      }
      createRoot(document.getElementById("root")).render(<TemplateEditor save={save}/>);
    `}});
  const browser=await chromium.launch({executablePath,headless:true});
  try{
    const page=await browser.newPage({locale:"de-CH",viewport:{width:320,height:780}});
    await page.route("**/*",r=>r.abort());
    await page.setContent('<!doctype html><html lang="de"><body><div id="root" style="padding:16px"></div></body></html>');
    await page.addStyleTag({content:css});
    await page.addScriptTag({content:result.outputFiles[0]!.text});
    page.setDefaultTimeout(4000);
    const action=(name:string)=>page.getByRole("button",{name,exact:true});
    const field=(name:string)=>page.locator('[name="'+name+'"]');
    await field("title").fill("T".repeat(100));
    await field("instructions").fill("I".repeat(200));
    await field("label0").fill("Datum");
    await field("type0").selectOption("date");
    await action("+ Feld").click();
    await field("label1").fill("Ort");
    await field("type1").selectOption("choice");
    await field("required1").check();
    await field("options1").fill(" Halle | Halle ");
    await action("Version speichern").click();
    await page.getByRole("alert").waitFor();
    expect(await page.evaluate(()=>(window as FixtureWindow).writes)).toEqual([]);
    await field("options1").fill(" Halle | Platz ");
    await action("Feld 2 nach oben").click();
    await page.waitForFunction(()=>document.activeElement?.getAttribute("name")==="label0");
    expect(await field("required0").isChecked()).toBe(true);
    for(const preview of [false,true]){
      if(preview)await action("Vorschau").click();
      for(const width of [320,390,768,1180,1600,2560,3440,5120]){
        await page.setViewportSize({width,height:850});
        expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
      }
    }
    await field("answer0").selectOption("Platz");
    await action("Weiter bearbeiten").click();
    await action("Version speichern").click();
    await page.getByRole("alert").waitFor();
    expect(await action("Vorschau").isDisabled()).toBe(true);
    expect(await page.evaluate(()=>(window as FixtureWindow).writes)).toEqual([
      [{title:"T".repeat(100),instructions:"I".repeat(200),archived:false,fields:[
        {label:"Ort",type:"choice",options:["Halle","Platz"],required:true},
        {label:"Datum",type:"date",options:[],required:false}
      ]},false]
    ]);
  }finally{await browser.close()}
},45000);

browserTest("template history is lazy, paged, and clears the old snapshot on version change",async()=>{
  const result=await build({bundle:true,write:false,jsx:"automatic",platform:"browser",
    define:{"process.env.NODE_ENV":'"production"'},
    stdin:{loader:"tsx",resolveDir:process.cwd(),contents:`
      import {createRoot} from "react-dom/client";
      import {TemplateHistory} from "./lib/club-operations/TemplateEditor";
      const root=createRoot(document.getElementById("root"));
      const calls=[];
      function mount(version){
        root.render(<>
          <button onClick={()=>mount(24)}>Neu laden</button>
          <TemplateHistory key={version} version={version} load={async through=>{
            calls.push(through);
            document.body.dataset.calls=calls.join(",");
            if(through===24)throw Error("internal");
            return Array.from({length:Math.min(10,through)},(_,i)=>({
              version:through-i,author:"Test",changes:["Hinweise"],iso:"2026-12-26T00:00:00Z",when:"26.12.2026"
            }));
          }}/>
        </>);
      }
      mount(23);
    `}});
  const browser=await chromium.launch({executablePath,headless:true});
  try{
    const page=await browser.newPage({locale:"de-CH",viewport:{width:320,height:800}});
    await page.route("**/*",r=>r.abort());
    await page.setContent('<!doctype html><html lang="de"><body><div id="root"></div></body></html>');
    await page.addScriptTag({content:result.outputFiles[0]!.text});
    page.setDefaultTimeout(4000);
    const open=page.getByRole("button",{name:"Versionsverlauf anzeigen"});
    const more=page.getByRole("button",{name:"Ältere Versionen anzeigen"});
    await open.waitFor();
    expect(await page.locator("body").getAttribute("data-calls")).toBeNull();
    await open.click();
    for(const count of [10,20,23]){
      if(count>10)await more.click();
      await page.locator("time").nth(count-1).waitFor();
      expect(await page.locator("time").count()).toBe(count);
    }
    expect(await more.count()).toBe(0);
    expect(await page.locator("strong").allTextContents()).toEqual(Array.from({length:23},(_,i)=>"Version "+(23-i)));
    await page.getByText("Versionsverlauf ausblenden").click();
    await open.click();
    expect(await page.locator("body").getAttribute("data-calls")).toBe("23,13,3");
    await page.getByRole("button",{name:"Neu laden"}).click();
    await open.click();
    await page.getByRole("alert").waitFor();
    expect(await page.locator("time").count()).toBe(0);
    expect(await page.locator("body").innerText()).not.toContain("internal");
  }finally{await browser.close()}
},45000);
