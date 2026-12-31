// @vitest-environment node
import {existsSync,readFileSync} from "node:fs";
import {resolve} from "node:path";
import {compile} from "tailwindcss";
import {build} from "esbuild";
import {chromium} from "playwright";
import {expect,it} from "vitest";

type FixtureWindow=Window & typeof globalThis & {writes:Record<string,FormDataEntryValue>[]};

const executablePath=process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest=it.skipIf(process.env.GITHUB_WORKFLOW!=="SCE Design System governance"&&!existsSync(executablePath));

browserTest("loan selection survives a failed save and count corrections require fresh confirmation",async()=>{
  const compiler=await compile(["theme","preflight","utilities"].map(part=>
    readFileSync(resolve("node_modules/tailwindcss",part+".css"),"utf8")).join("\n"));
  const css=compiler.build(["lib/club-operations/OperationForm.tsx","lib/club-operations/StockControls.tsx","components/ui/SwitchToggle.tsx"]
    .map(path=>readFileSync(path,"utf8")).join(" ").split(/[\s"'<>]+/));
  const result=await build({bundle:true,write:false,jsx:"automatic",platform:"browser",
    define:{"process.env.NODE_ENV":'"production"'},
    stdin:{loader:"tsx",resolveDir:process.cwd(),contents:`
      import {createRoot} from "react-dom/client";
      import {StockHistory,StockList,StockMovement,Stocktake} from "./lib/club-operations/StockControls";
      window.writes=[];
      window.reads=[];
      async function load(cursor){
        window.reads.push(cursor);
        const result={entries:[{revision:cursor,action:"Buchung "+cursor,by:"Ich",total:9,
          borrowed:1,reserved:0,free:8,repair:0,changes:["Standort"],previousFree:cursor===1?null:7,
          note:"X".repeat(130),holder:"Testteam",when:"26.12.2026",instant:"2026-12-26T08:00:00Z"}],next:cursor===1?null:1};
        if(window.reads.length===1)return new Promise(resolve=>{window.finish=()=>resolve(result)});
        if(window.reads.length===4)return null;
        return result;
      }
      async function save(data){
        window.writes.push(Object.fromEntries(data));
        return {message:"Test",stale:false};
      }
      const base={category:"Ball",location:"Lager",responsible:"Testperson",sample:true,
        free:1,total:1,repair:0,late:0,soon:0,firstLate:"",firstSoon:"",borrowed:0,reserved:0,low:false,archive:false};
      const items=[
        {...base,id:"due",title:"Überfälliger Ball",free:0,total:2,repair:1,late:1,borrowed:1,firstLate:"2026-12-20"},
        {...base,id:"ready",title:"Freier Ball"},
        {...base,id:"retired",title:"Archivierter Ball",archive:true}
      ];
      const root=createRoot(document.getElementById("root"));
      window.inventory=canIssue=>root.render(<StockList items={items} canIssue={canIssue}/>);
      root.render(
        <><StockMovement action={save} free={10} repairs={0}
          loan={{holder:"team:a",quantity:9,dates:[["",2],["2027-01-01",5],["2027-02-01",2]]}}/><Stocktake action={save} physical={10}/><StockHistory load={load} revision={2}/></>);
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
    expect(await page.evaluate(()=>(window as FixtureWindow).writes)).toEqual([]);
    await qty.fill("2");
    await page.locator('select[name="action"]').selectOption("broken");
    await page.locator('form:has(select) [name="movementNote"]').fill("Fiktiver Defekt");
    await page.getByRole("button",{name:"In Reparatur übernehmen"}).click();
    await page.getByRole("alert").waitFor();
    expect(await target.inputValue()).toBe("2027-02-01");
    expect(await page.evaluate(()=>(window as FixtureWindow).writes)).toEqual([{
      action:"broken",holder:"team:a",returnDue:"2027-02-01",quantity:"2",movementNote:"Fiktiver Defekt",_inline:"yes"
    }]);
    const count=page.locator("details");
    await count.locator("summary").click();
    const input=count.locator('[name="quantity"]');
    await input.fill("10");
    await count.getByRole("switch").check();
    expect(await count.locator("output").textContent()).toContain("Bestand stimmt");
    await input.fill("0");
    expect(await count.getByRole("switch").isChecked()).toBe(false);
    expect(await count.locator("output").textContent()).toContain("Differenz -10");
    await count.getByRole("switch").check();
    const adjust=count.getByRole("button",{name:"Bestand korrigieren"});
    await adjust.click();
    expect(await page.evaluate(()=>(window as FixtureWindow).writes.length)).toBe(1);
    await count.locator('[name="movementNote"]').fill("Zähltest");
    await adjust.click();
    await count.getByRole("alert").waitFor();
    expect(await page.evaluate(()=>(window as FixtureWindow).writes[1])).toEqual({
      action:"count",quantity:"0",movementNote:"Zähltest",confirmCount:"yes",_inline:"yes"
    });
    const history=page.getByRole("button",{name:"Verlauf · 2"});
    expect(await page.evaluate("window.reads")).toEqual([]);
    await history.click();
    await page.getByText("Verlauf wird geladen …").waitFor();
    await history.click();
    await page.evaluate("window.finish()");
    expect(await page.getByText("Buchung 2").count()).toBe(0);
    await history.click();
    await page.getByText("Verfügbar 7 → 8 von 9").waitFor();
    await page.getByRole("button",{name:"Ältere anzeigen"}).click();
    await page.getByText("2 von 2").waitFor();
    expect(await page.evaluate("window.reads")).toEqual([2,2,1]);
    expect(await page.locator("ol li").count()).toBe(2);
    for(const width of [320,390,768,1180,1600,2560,3440,5120]){
      await page.setViewportSize({width,height:850});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
    }
    expect(page.url()).toBe("about:blank");
    await history.click();
    await history.click();
    await page.getByText(/Verlauf nicht verfügbar/).waitFor();
    expect(await page.locator("ol li").count()).toBe(0);
    await page.evaluate(()=>(window as typeof window & {inventory:(allowed:boolean)=>void}).inventory(false));
    const list=page.getByRole("region",{name:"Materialbestand"});
    await list.getByText("Artikel · 2").waitFor();
    expect(await list.getByRole("link",{name:/^Ausgeben/}).count()).toBe(0);
    await page.evaluate(()=>(window as typeof window & {inventory:(allowed:boolean)=>void}).inventory(true));
    const issue=list.getByRole("link",{name:"Ausgeben · Freier Ball"});
    expect(await issue.getAttribute("href")).toContain("?item=ready#ausgeben");
    await page.setViewportSize({width:320,height:850});
    await page.getByRole("button",{name:"Überfällig · 1"}).click();
    const loan=list.getByRole("link",{name:"Ausleihen · Überfälliger Ball"});
    expect(await loan.getAttribute("href")).toContain("?item=due&bestand=late#ausleihen");
    expect(await list.getByRole("link",{name:/Freier Ball/}).count()).toBe(0);
    await page.getByLabel("Bestandsansicht").selectOption("repair");
    expect(await list.getByRole("link",{name:"Reparaturen · Überfälliger Ball"}).getAttribute("href"))
      .toContain("?item=due&bestand=repair#bestand-aendern");
    await page.getByLabel("Bestandsansicht").selectOption("archive");
    expect(await list.getByRole("link").count()).toBe(1);
    await list.getByText("Archivierter Ball").waitFor();
  }finally{await browser.close()}
},45000);
