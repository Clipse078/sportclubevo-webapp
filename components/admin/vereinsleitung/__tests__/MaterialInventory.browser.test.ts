// @vitest-environment node
import { compile } from "tailwindcss";
import { build } from "esbuild";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { expect, it } from "vitest";

const executablePath = process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest = it.skipIf(process.env.GITHUB_WORKFLOW !== "SCE Design System governance" && !existsSync(executablePath));

browserTest("inventory keeps responsive metadata, keyboard navigation, local filters and movement validation",async()=>{
  const folder=resolve("app/(admin)/vereinsleitung/material");
  const compiler=await compile(["theme","preflight","utilities"].map(part=>
    readFileSync(resolve("node_modules/tailwindcss",part+".css"),"utf8")).join("\n"));
  const bundle=await build({
    bundle:true,write:false,metafile:true,platform:"browser",jsx:"automatic",alias:{"@":resolve(".")},
    define:{"process.env.NODE_ENV":'"production"'},
    stdin:{loader:"tsx",resolveDir:folder,contents:`
      import {createRoot} from "react-dom/client";
      import {StockList,StockMovement} from "@/lib/club-operations/StockControls";
      const items=Array.from({length:500},(_,i)=>({
        id:"i"+i,title:"Test "+i,category:i===1?"":i===2?"T".repeat(70):"Sport",location:i%2?"Süd":"Nord",
        responsible:"Testteam",sample:true,free:2,total:10,repair:2,late:i%2===0?2:0,firstLate:i===4?"2026-12-17":i%2===0?"2026-12-24":"",
        soon:i%5===0?3:0,firstSoon:i===5?"2026-12-26":i%5===0?"2027-01-01":"",borrowed:6,low:false,archive:i>=400
      }));
      createRoot(document.getElementById("root")).render(<>
        <StockList items={items}/>
        <StockMovement action={async data=>{document.querySelector("output").textContent=data.get("action")}}
          loan={{holder:"team:a",quantity:3}} free={2} repairs={2}/>
        <output/>
      </>);
    `},
  });
  const source=Object.keys(bundle.metafile.inputs).filter(p=>/^lib\/club-operations\//.test(p))
    .map(p=>readFileSync(resolve(p),"utf8")).join(" ");
  const css=compiler.build(source.split(/[\s"'<>\x60]+/));
  const browser=await chromium.launch({executablePath,headless:true});
  try{
    const page=await browser.newPage({reducedMotion:"reduce",locale:"de-CH",viewport:{width:320,height:800}});
    const errors:string[]=[];
    page.on("pageerror",error=>errors.push(error.message));
    await page.route("**/*",r=>r.abort());
    await page.setContent('<!doctype html><html lang="de"><body><div id="root"></div></body></html>');
    await page.addStyleTag({content:css+"\n:root{--sce-primary:#925024;--foreground:#18304a;--text-2:#52606f;--muted:#52606f;--surface:#fff;--surface-2:#f8f6f3;--border:#c8d1dc}body{padding:16px;color:var(--foreground)}"});
    await page.addScriptTag({content:bundle.outputFiles[0]!.text});
    const region=page.getByRole("region",{name:"Materialbestand"});
    await region.waitFor();
    // Each item has one detail link and may have a contextual action alongside it.
    const rows=region.locator('a[href$="#inventory"]');
    const loans=region.getByRole("link",{name:/^Ausleihen · /});
    expect(await loans.count()).toBe(15);
    expect(await loans.first().getAttribute("href")).toBe("/vereinsleitung/material?item=i0#ausleihen");
    expect(await region.getByRole("link",{name:/^Ausgeben · /}).count()).toBe(0);
    expect(await rows.count()).toBe(25);
    expect((await rows.first().boundingBox())!.y).toBeLessThan(260);
    const status=page.getByLabel("Bestandsansicht");
    await page.getByRole("button",{name:"Überfällig · 200"}).click();
    expect(await status.inputValue()).toBe("late");
    expect(await loans.count()).toBe(25);
    expect(await loans.first().getAttribute("href")).toBe("/vereinsleitung/material?item=i4&bestand=late#ausleihen");
    expect(await rows.first().innerText()).toContain("Test 4");
    await status.selectOption("archive");
    expect(await rows.first().innerText()).toContain("Test 400");
    expect(await loans.count()).toBe(0);
    await status.selectOption("repair");
    expect(await region.getByRole("link",{name:"Reparaturen · Test 0"}).getAttribute("href"))
      .toBe("/vereinsleitung/material?item=i0&bestand=repair#bestand-aendern");
    await status.selectOption("soon");
    expect(await rows.first().innerText()).toContain("Test 5");
    await page.getByRole("button",{name:"Zurücksetzen"}).click();
    expect(await status.inputValue()).toBe("all");
    for(const width of [320,390,768,1180,1600,2560,3440,5120]){
      await page.setViewportSize({width,height:850});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
      const first=await rows.first().innerText();
      for(const text of ["Nord","Sport","Testteam","Überfällig","2 / 10 verfügbar","6 ausgeliehen","2 in Reparatur"])
        expect(first).toContain(text);
      expect(await rows.first().getAttribute("href")).toBe("/vereinsleitung/material?item=i0#inventory");
    }
    await page.setViewportSize({width:768,height:850});
    await page.evaluate(()=>document.body.style.zoom="2");
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(769);
    await page.evaluate(()=>document.body.style.zoom="1");
    await page.emulateMedia({forcedColors:"active"});
    await page.getByRole("button",{name:"Archiv 100"}).focus();
    await page.keyboard.press("Tab");
    expect(await rows.first().evaluate(e=>document.activeElement===e && getComputedStyle(e).outlineStyle!=="none")).toBe(true);
    await page.getByRole("button",{name:"Weiter"}).click();
    await page.getByText("Test 25",{exact:true}).waitFor();
    await page.getByRole("button",{name:"Überfällig 200"}).click();
    await page.getByRole("searchbox").fill("Nord Test 358");
    await page.getByText("Test 358",{exact:true}).waitFor();
    expect(await rows.count()).toBe(1);
    expect(page.url()).not.toContain("Nord");
    await page.getByRole("button",{name:"Zurücksetzen"}).click();
    await page.getByRole("button",{name:"Nächste 7 Tage 80"}).click();
    expect(await rows.first().innerText()).toContain("Test 5");
    expect(await rows.first().innerText()).toContain("26.12.2026");
    const category=page.getByLabel("Nach Kategorie filtern");
    const location=page.getByLabel("Nach Standort filtern");
    await location.selectOption({label:"Nord"});
    expect(await rows.first().innerText()).toContain("Test 0");
    await page.getByRole("button",{name:"Aktiv 200"}).click();
    await page.getByRole("button",{name:"Weiter"}).click();
    await category.selectOption({label:"T".repeat(70)});
    await page.getByText("Test 2",{exact:true}).waitFor();
    expect(await rows.count()).toBe(1);
    await category.selectOption({label:"Ohne Kategorie"});
    expect(await rows.count()).toBe(0);
    await location.selectOption({label:"Süd"});
    expect(await rows.count()).toBe(1);
    expect(await rows.first().innerText()).not.toContain("Testartikel ·");
    await page.getByRole("button",{name:"Zurücksetzen"}).click();
    expect(await location.inputValue()).toBe("");
    expect(await category.inputValue()).toBe("");
    expect(await rows.count()).toBe(25);
    await page.selectOption("form select","broken");
    await page.locator("form button").click();
    expect(await page.locator("output").textContent()).toBe("");
    await page.fill("[name=movementNote]","Test");
    await page.locator("form button").click();
    await page.waitForFunction(()=>document.querySelector("output")?.textContent==="broken");
    expect(errors).toEqual([]);
  }finally{await browser.close()}
},45000);
