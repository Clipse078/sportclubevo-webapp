// @vitest-environment node
import {existsSync,readFileSync} from "node:fs";
import {resolve} from "node:path";
import {compile} from "tailwindcss";
import {build} from "esbuild";
import {chromium} from "playwright";
import {expect,it} from "vitest";

type FixtureWindow=Window & typeof globalThis & {ops:[string,string,string][]};

const executablePath=process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest=it.skipIf(process.env.GITHUB_WORKFLOW!=="SCE Design System governance"&&!existsSync(executablePath));

browserTest("private search, archive and download states stay scoped to the selected sponsor",async()=>{
  const compiler=await compile(["theme","preflight","utilities"].map(part=>
    readFileSync(resolve("node_modules/tailwindcss",part+".css"),"utf8")).join("\n"));
  const css=compiler.build(["DocumentList","DocumentForm"].map(name=>
    readFileSync("lib/sponsoring/"+name+".tsx","utf8")).join(" ").split(/[\s"'<>]+/));
  const result=await build({bundle:true,write:false,jsx:"automatic",platform:"browser",
    plugins:[{name:"local-router",setup(b){
      b.onResolve({filter:/^next\/navigation$/},()=>({path:"router",namespace:"test"}));
      b.onLoad({filter:/.*/,namespace:"test"},()=>({contents:"export const useRouter=()=>({refresh(){}})"}));
    }}],
    define:{"process.env.NODE_ENV":'"production"'},
    stdin:{loader:"tsx",resolveDir:process.cwd(),contents:`
      import {createRoot} from "react-dom/client";
      import {DocumentList} from "./lib/sponsoring/DocumentList";
      const rows=Array.from({length:24},(_,i)=>({id:"doc"+i,title:"Beispiel "+i+" "+"x".repeat(80),
        category:i%2?"Nachtrag":"Unterzeichneter Vertrag",sizeKb:32,date:"25.12.2026",state:["ready","pending","blocked"][i%3]}));
      const base="/dashboard/sponsoring/fixture/documents";
      window.ops=[];
      window.fetch=async (url,{body})=>{window.ops.push([url,body.get("action"),body.get("file")]);return {status:204}};
      const root=createRoot(document.getElementById("root"));
      window.noScanner=()=>root.render(<DocumentList rows={rows} base={base} active/>);
      root.render(<>
        <DocumentList rows={rows} base={base} active scannerConfigured/>
        <DocumentList rows={rows.map(r=>({...r,state:"archived"}))} base={base} archived active/>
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
    const current=page.getByRole("group",{name:"Aktive Dokumente"});
    const archive=page.getByRole("group",{name:"Archiv"});
    await current.getByText("8 Dokumente warten auf Prüfung").waitFor();
    const refresh=page.getByRole("button",{name:"Prüfstatus aktualisieren"});
    expect(await refresh.count()).toBe(1);
    await refresh.focus();
    await page.keyboard.press("Enter");
    await current.getByText("Noch keine Freigabe für diese Dateien.").waitFor();
    expect(await page.evaluate(()=>(window as FixtureWindow).ops)).toEqual([]);
    await current.getByText(/Weitere anzeigen/).click();
    expect(await current.getByRole("button",{name:/Dokument archivieren/}).count()).toBe(20);
    expect(await archive.getByRole("link").count()).toBe(0);
    const status=page.getByLabel("Nach Downloadstatus filtern");
    for(const state of ["pending","blocked","ready"]){
      await status.selectOption(state);
      expect(await current.getByRole("link").count()).toBe(state==="ready"?8:0);
    }
    await current.getByRole("searchbox").fill("Beispiel 21 ");
    await current.getByLabel(/Kategorie/).selectOption("Unterzeichneter Vertrag");
    await current.getByText("Keine Treffer").waitFor();
    await current.getByLabel(/Kategorie/).selectOption("Nachtrag");
    const base="/dashboard/sponsoring/fixture/documents";
    expect(await current.getByRole("link").getAttribute("href")).toBe(base+"?file=doc21");
    await current.getByRole("button",{name:/Dokument archivieren/}).click();
    await archive.getByRole("searchbox").fill("Beispiel 23");
    await archive.getByRole("button",{name:/Dokument wiederherstellen/}).click();
    expect(await page.evaluate(()=>(window as FixtureWindow).ops)).toEqual([[base,"archive","doc21"],[base,"restore","doc23"]]);
    await current.getByText("Filter zurücksetzen").click();
    expect(await current.getByRole("button",{name:/Dokument archivieren/}).count()).toBe(10);
    await page.evaluate("window.noScanner()");
    await current.getByText("8 Dokumente ungeprüft").waitFor();
    expect(await refresh.count()).toBe(0);
    await current.getByLabel("Nach Downloadstatus filtern").selectOption("pending");
    expect(await current.getByRole("link").count()).toBe(0);
    expect(await current.getByText("Download gesperrt").count()).toBe(8);
    await current.getByLabel("Nach Downloadstatus filtern").selectOption("ready");
    expect(await current.getByRole("link").count()).toBe(8);
    for(const width of [320,390,768,1180,1600,2560,3440,5120]){
      await page.setViewportSize({width,height:850});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
    }
    expect(page.url()).toBe("about:blank");
  }finally{await browser.close()}
},45000);
