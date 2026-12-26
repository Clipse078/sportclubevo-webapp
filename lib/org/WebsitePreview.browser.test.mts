// @vitest-environment node
import {existsSync,readFileSync} from "node:fs";
import {resolve} from "node:path";
import {compile} from "tailwindcss";
import {build} from "esbuild";
import {chromium} from "playwright";
import {expect,it} from "vitest";

type FixtureWindow=Window & typeof globalThis & {writes:[string,FormDataEntryValue][][]; trySeason:()=>void; ambiguous:()=>void; approved:()=>void};

const executablePath=process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest=it.skipIf(process.env.GITHUB_WORKFLOW!=="SCE Design System governance"&&!existsSync(executablePath));

browserTest("filters preserve the full opt-in set and only an unchanged version can be approved",async()=>{
  const compiler=await compile(["theme","preflight","utilities"].map(part=>
    readFileSync(resolve("node_modules/tailwindcss",part+".css"),"utf8")).join("\n"));
  const css=compiler.build((readFileSync("lib/org/WebsitePreview.tsx","utf8")+" "+readFileSync("components/ui/SwitchToggle.tsx","utf8")).split(/[\s"'<>]+/));
  const result=await build({bundle:true,write:false,jsx:"automatic",platform:"browser",
    define:{"process.env.NODE_ENV":'"production"'},
    stdin:{loader:"tsx",resolveDir:process.cwd(),contents:`
      import {createRoot} from "react-dom/client";
      import {WebsitePreview} from "./lib/org/WebsitePreview";
      const units=Array.from({length:80},(_,i)=>({id:"u"+i,name:"Bereich "+i,parentId:i?"u0":null}));
      const teams=Array.from({length:250},(_,i)=>({id:"t"+i,displayName:"Team "+i,websiteVisible:i!==1,
        orgUnits:i===2?[]:[{orgUnitId:"u"+i%80,isPrimary:true,displayOrder:i}]}));
      window.writes=[];
      window.ambiguous=()=>root.render(<WebsitePreview key="duplicates" units={units}
        teams={[teams[79],{...teams[79],id:"extra",displayName:"TEAM   79"}]}
        initial={{units:["u0","u79"],teams:["t79"]}} approve={submit} save={submit}/>);
      const submit=async data=>{window.writes.push(Array.from(data.entries()))};
      const root=createRoot(document.getElementById("root"));
      window.compareTree=structureChanged=>root.render(
        <WebsitePreview key="compare" units={units} teams={teams}
          initial={{units:["u79","u0"],teams:["t79"]}}
          comparison={{revision:3,structureChanged,units:{added:0,removed:0},teams:{added:0,removed:0}}}
          approve={submit} save={submit}/>);
      window.approved=()=>root.render(<WebsitePreview key="approved" units={units} teams={teams}
        initial={{units:["u0","u79"],teams:["t79"]}} withdraw={submit} save={submit}/>);
      window.trySeason=()=>root.render(<WebsitePreview key="fresh" units={units} teams={teams}
        initial={{units:[],teams:[]}} priorName="Testsaison" save={submit}
        suggest={async()=>({units:["u0","u79"],teams:["t79"],skipped:2})}/>);
      root.render(
        <WebsitePreview units={units} teams={teams} initial={{units:["u79","u0"],teams:["t79"]}} comparison={{revision:3,structureChanged:true,units:{added:1,removed:0},teams:{added:1,removed:2}}} approve={submit} save={submit}/>);
    `}});
  const browser=await chromium.launch({executablePath,headless:true});
  try{
    const page=await browser.newPage({locale:"de-CH",viewport:{width:320,height:780}});
    await page.route("**/*",r=>r.abort());
    await page.setContent('<!doctype html><html lang="de"><body><div id="root" style="padding:16px"></div></body></html>');
    await page.addStyleTag({content:css});
    await page.addScriptTag({content:result.outputFiles[0]!.text});
    page.setDefaultTimeout(4000);
    const save=page.getByText("Entwurf speichern"),approval=page.locator('[name="checkedLabels"]');
    const search=page.getByRole("searchbox");
    await approval.check();
    expect(await save.isDisabled()).toBe(true);
    await page.getByText(/Weitere anzeigen/).click();
    expect(await page.getByRole("switch",{name:/^Bereich /}).count()).toBe(40);
    await page.getByRole("switch",{name:"Bereich 0",exact:true}).uncheck();
    expect(await save.isDisabled()).toBe(true);
    expect(await approval.count()).toBe(0);
    await page.getByText("Fehlende Einheiten · Bereich 0",{exact:true}).waitFor();
    await page.getByText("Fehlende Einheiten auswählen").click();
    expect(await page.getByRole("switch",{name:"Bereich 0",exact:true}).isChecked()).toBe(true);
    await page.getByText("Auswahl seit Freigabe · Version 3").waitFor();
    await page.getByText("Teams · 1 neu · 2 entfernt").waitFor();
    await page.getByText("Gesamte Auswahl leeren").click();
    await page.getByText("Einheiten · 0 neu · 2 entfernt").waitFor();
    expect(await page.getByText("Auswahl seit Freigabe · Version 3").count()).toBe(0);
    expect(await page.getByText("Leere Auswahl speichern").isEnabled()).toBe(true);
    expect(await approval.count()).toBe(0);
    expect(await page.evaluate(()=>(window as FixtureWindow).writes.length)).toBe(0);
    await page.getByText("Zurücksetzen").click();
    expect(await approval.isChecked()).toBe(false);
    expect(await save.isDisabled()).toBe(true);
    await approval.check();
    await page.getByText("Diese Version intern freigeben").click();
    await page.getByRole("button",{name:/^Teams ·/}).click();
    expect(await page.getByRole("switch",{name:/^Team 1 · privat/}).isDisabled()).toBe(true);
    expect(await page.getByRole("switch",{name:/^Team 2 · Zuordnung/}).isDisabled()).toBe(true);
    await search.fill("Team 239");
    await page.getByRole("switch",{name:/^Team 239/}).check();
    await page.getByText("Teams · 1 neu · 0 entfernt").waitFor();
    await search.fill("Bereich 79");
    await page.getByText("Nur Auswahl").click();
    expect(await page.getByRole("switch",{name:/^Team /}).count()).toBe(2);
    await search.fill("Kein Treffer");
    await search.press("Enter");
    await page.getByText("Keine Treffer für diesen Filter.").waitFor();
    expect(await approval.count()).toBe(0);
    await save.click();
    await page.waitForFunction(()=>(window as FixtureWindow).writes.length===2);
    expect(await page.evaluate(()=>(window as FixtureWindow).writes)).toEqual([
      [["checkedLabels","yes"]],
      [["units","u79"],["units","u0"],["teams","t79"],["teams","t239"]]
    ]);
    await page.getByText("Teammenü").click();
    await page.getByText("Team 239",{exact:true}).waitFor();
    for(const width of [320,390,768,1180,1600,2560,3440,5120]){
      await page.setViewportSize({width,height:850});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
    }
    await page.evaluate(()=>(window as FixtureWindow).trySeason());
    await page.getByText("Auswahl aus Testsaison vorschlagen").click();
    await page.getByText(/Nicht übernommen · 2 Teams/).waitFor();
    await page.getByText("Teammenü").click();
    await page.getByText("Team 79",{exact:true}).waitFor();
    expect(await approval.count()).toBe(0);
    expect(await page.evaluate(()=>(window as FixtureWindow).writes.length)).toBe(2);
    await page.getByText("Zurücksetzen").click();
    expect(await save.isDisabled()).toBe(true);
    await page.getByText("Auswahl aus Testsaison vorschlagen").click();
    await page.getByText(/Nicht übernommen · 2 Teams/).waitFor();
    await save.click();
    await page.waitForFunction(()=>(window as FixtureWindow).writes.length===3);
    expect(await page.evaluate(()=>(window as FixtureWindow).writes[2])).toEqual([["units","u0"],["units","u79"],["teams","t79"]]);
    await page.setViewportSize({width:320,height:800});
    await page.evaluate(()=>(window as FixtureWindow).ambiguous());
    await page.getByRole("button",{name:/^Teams/}).click();
    const extra=page.getByRole("switch",{name:/^TEAM 79/});
    await extra.check();
    await page.getByText("Doppelte Bezeichnungen").waitFor();
    expect(await approval.count()).toBe(0);
    expect(await save.isDisabled()).toBe(true);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(321);
    await extra.uncheck();
    await approval.waitFor();
    expect(await page.evaluate(()=>(window as FixtureWindow).writes.length)).toBe(3);
    await page.evaluate(()=>(window as FixtureWindow).approved());
    await page.getByText("Interne Freigabe zurückziehen",{exact:true}).click();
    expect(await page.evaluate(()=>(window as FixtureWindow).writes.length)).toBe(3);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(321);
    await page.getByRole("button",{name:"Freigabe zurückziehen",exact:true}).click();
    await page.waitForFunction(()=>(window as FixtureWindow).writes.length===4);
    expect(await page.evaluate(()=>(window as FixtureWindow).writes[3])).toEqual([["withdraw","yes"]]);
    expect(page.url()).toBe("about:blank");
    await page.evaluate("window.compareTree(true)");
    await page.getByText(/Gleiche Auswahl, andere Darstellung/).waitFor();
    expect(await approval.isChecked()).toBe(false);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(321);
    await page.evaluate("window.compareTree(false)");
    await page.getByText("Auswahl und Darstellung unverändert.").waitFor();
    expect(await page.getByText(/Gleiche Auswahl, andere Darstellung/).count()).toBe(0);
  }finally{await browser.close()}
},45000);
