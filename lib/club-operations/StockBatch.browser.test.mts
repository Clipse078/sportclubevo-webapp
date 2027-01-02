// @vitest-environment node
import {existsSync,readFileSync} from "node:fs";
import {resolve} from "node:path";
import {compile} from "tailwindcss";
import {build} from "esbuild";
import {chromium} from "playwright";
import {expect,it} from "vitest";

const executablePath=process.env.SCE_TEST_CHROMIUM_EXECUTABLE||chromium.executablePath();
const browserTest=it.skipIf(!process.env.SCE_TEST_CHROMIUM_EXECUTABLE&&!existsSync(executablePath));
type FixtureWindow=Window & typeof globalThis & {writes:Record<string,string>[];release:()=>void;openReturn:()=>void};
browserTest("atomic issue and mixed-condition return work at phone, desktop and ultrawide with no overflow",async()=>{
  const compiler=await compile(["theme","preflight","utilities"].map(part=>readFileSync(resolve("node_modules/tailwindcss",part+".css"),"utf8")).join("\n"));
  const css=compiler.build(["StockBatch","StockBatchSelectionForm","OperationForm","PersonPicker"].map(name=>readFileSync("lib/club-operations/"+name+".tsx","utf8")).join(" ").split(/[\s"'<>]+/));
  const result=await build({bundle:true,write:false,jsx:"automatic",platform:"browser",define:{"process.env.NODE_ENV":'"production"'},
    stdin:{loader:"tsx",resolveDir:process.cwd(),contents:`
      import {createRoot} from "react-dom/client";
      import {StockBatch} from "./lib/club-operations/StockBatch";
      window.writes=[];
      const articles=[{id:"ball",revision:3,name:"Ball",quantity:4,dates:[["2026-12-28",1],["2027-01-05",3]]},
        {id:"shirt",revision:5,name:"Trikot "+"A".repeat(95),quantity:5,dates:[["",5]]}];
      const load=async (holder,issue,query)=>({ok:true,more:false,seasons:[{id:"example-season",name:"Saison 2026/27"}],articles:articles.filter(a=>a.name.includes(query)).map(a=>({...a,dates:issue?[]:a.dates}))});
      const lookup=async()=>[{id:"person:example",name:"Testperson"}];
      const save=async data=>{
        window.writes.push(Object.fromEntries(data));
        await new Promise(resolve=>window.release=resolve);
        return {message:"Test · nicht gespeichert",stale:false};
      };
      const teams=[{id:"example",name:"Testteam",isActive:true},{id:"retired",name:"Inaktiv",isActive:false}];
      const root=createRoot(document.getElementById("root"));
      window.openReturn=()=>root.render(<StockBatch key="return" teams={teams} people today="2026-12-29" initialTeam="retired" initialMode="return" load={load} lookup={lookup} save={save}/>);
      root.render(<StockBatch key="issue" teams={teams} people today="2026-12-29"
        initialTeam="example" load={load} lookup={lookup} save={save}/>);
    `}});
  const browser=await chromium.launch({executablePath,headless:true});
  try{
    const page=await browser.newPage({locale:"de-CH",viewport:{width:320,height:780}});
    await page.route("**/*",route=>route.abort());
    await page.setContent('<!doctype html><html lang="de"><body><div id="root" style="padding:12px;max-width:1200px;margin:auto"></div></body></html>');
    await page.addStyleTag({content:css});await page.addScriptTag({content:result.outputFiles[0]!.text});
    page.setDefaultTimeout(5000);
    const noOverflow=async()=>expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
    const confirmed=page.getByRole("button",{name:"Ausgabe bestätigen"});
    await page.getByRole("button",{name:"Verfügbaren Bestand laden"}).waitFor();
    expect(await confirmed.count()).toBe(0);
    expect(await page.getByRole("spinbutton",{name:/Menge/}).count()).toBe(0);
    expect(await page.getByRole("combobox",{name:"Verantwortung ändern"}).count()).toBe(0);
    await page.getByRole("button",{name:"Verfügbaren Bestand laden"}).click();
    await page.getByRole("button",{name:/Ball.*Hinzufügen/}).waitFor();
    expect(await page.getByRole("spinbutton",{name:/Menge/}).count()).toBe(0);
    await page.getByRole("combobox",{name:"Saison",exact:true}).selectOption("example-season");
    await page.getByRole("combobox",{name:"Verantwortung ändern"}).fill("Te");
    await page.getByRole("option",{name:"Testperson"}).click();
    await page.getByRole("button",{name:/Ball.*Hinzufügen/}).click();
    await page.getByRole("button",{name:/Trikot.*Hinzufügen/}).click();
    await page.getByRole("button",{name:/Zur Buchung/}).click();
    await confirmed.waitFor();
    expect(await page.evaluate(()=>document.activeElement?.tagName)).toBe("H3");
    await page.getByRole("spinbutton",{name:/Menge/}).first().fill("5");
    expect(await confirmed.isDisabled()).toBe(true);
    await page.getByRole("spinbutton",{name:/Menge/}).first().fill("2");
    const dueField=page.getByRole("textbox",{name:"Rückgabe bis (TT.MM.JJJJ)",exact:true});
    await dueField.fill("31.02.2027");
    expect(await confirmed.isDisabled()).toBe(true);
    await dueField.fill("28.12.2026");
    expect(await confirmed.isDisabled()).toBe(true);
    await dueField.fill("05.01.2027");
    for(const width of [320,390,1440,1920]){await page.setViewportSize({width,height:780});await noOverflow()}
    await confirmed.click();
    await page.waitForFunction(()=>(window as FixtureWindow).writes.length===1);
    expect(await page.getByRole("button",{name:"Rücknahme / Abgleich"}).isDisabled()).toBe(true);
    expect(await page.getByRole("combobox",{name:"Team",exact:true}).isDisabled()).toBe(true);
    const first=await page.evaluate(()=>(window as FixtureWindow).writes[0]);
    expect(first.holder).toBe("team:example");
    expect(first.due).toBe("2027-01-05");
    expect(first.teamSeasonId).toBe("example-season");expect(first.custodian).toBe("person:example");
    expect(JSON.parse(first.rows)).toEqual([{id:"ball",revision:3,quantity:2,action:"issue",returnDue:""},{id:"shirt",revision:5,quantity:1,action:"issue",returnDue:""}]);
    await page.evaluate(()=>(window as FixtureWindow).release());
    await page.getByRole("alert").waitFor();
    expect(await page.getByRole("spinbutton",{name:/Menge/}).first().inputValue()).toBe("2");
    await page.getByRole("button",{name:"Rücknahme / Abgleich"}).click();
    await page.getByRole("button",{name:"Ausleihen laden"}).click();
    await page.getByRole("button",{name:/Ball.*Hinzufügen/}).click();
    await page.getByRole("button",{name:"Weitere Teilrücknahme"}).click();
    const returns=page.getByRole("button",{name:"Rücknahme bestätigen"});
    await page.getByRole("combobox",{name:"Ausleihe"}).nth(1).selectOption("2027-01-05");
    await page.getByRole("spinbutton",{name:/Menge/}).first().fill("4");
    expect(await returns.isDisabled()).toBe(true);
    await page.getByRole("spinbutton",{name:/Menge/}).first().fill("2");
    const breakdown=page.locator('dl[aria-label="Rücknahmeübersicht"]');
    expect(await breakdown.innerText()).toMatch(/Intakt\s+2 Stk\./);
    expect(await breakdown.innerText()).toMatch(/Defekt\s+1 Stk\./);
    expect(await breakdown.innerText()).toMatch(/Fehlt\s+0 Stk\./);
    await page.getByRole("textbox",{name:"Grund (Pflicht)"}).fill("Testschaden");
    await page.setViewportSize({width:320,height:780});await noOverflow();
    await returns.click();
    await page.waitForFunction(()=>(window as FixtureWindow).writes.length===2);
    const second=await page.evaluate(()=>(window as FixtureWindow).writes[1]);
    expect(JSON.parse(second.rows)).toEqual([{id:"ball",revision:3,quantity:2,action:"return",returnDue:""},{id:"ball",revision:3,quantity:1,action:"broken",returnDue:"2027-01-05"}]);
    expect(second.movementNote).toBe("Testschaden");
    await page.evaluate(()=>(window as FixtureWindow).release());
    await page.getByRole("alert").waitFor();
    await page.getByRole("combobox",{name:"Empfängerart"}).selectOption("person");
    await page.getByRole("combobox",{name:"Person suchen"}).fill("Te");
    await page.getByRole("option",{name:"Testperson"}).click();
    await page.getByRole("button",{name:"Ausleihen laden"}).click();
    await page.getByRole("button",{name:/Ball.*Hinzufügen/}).waitFor();
    expect(await page.getByRole("button",{name:"Rücknahme bestätigen"}).count()).toBe(0);
    await page.evaluate(()=>(window as FixtureWindow).openReturn());
    await page.getByRole("button",{name:"Ausleihen laden"}).waitFor();
    expect(await page.getByRole("button",{name:"Rücknahme / Abgleich"}).getAttribute("aria-pressed")).toBe("true");
    expect(await page.getByRole("combobox",{name:"Team",exact:true}).inputValue()).toBe("team:retired");
  }finally{await browser.close()}
},30000);
