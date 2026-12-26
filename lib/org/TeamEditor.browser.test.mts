// @vitest-environment node
import {existsSync,readFileSync} from "node:fs";
import {resolve} from "node:path";
import {compile} from "tailwindcss";
import {build} from "esbuild";
import {chromium} from "playwright";
import {expect,it} from "vitest";

const executablePath=process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest=it.skipIf(process.env.GITHUB_WORKFLOW!=="SCE Design System governance"&&!existsSync(executablePath));

browserTest("seasonal team assignment renders one responsive editor and handles conflicts, order and stale writes",async()=>{
  const compiler=await compile(["theme","preflight","utilities"].map(part=>
    readFileSync(resolve("node_modules/tailwindcss",part+".css"),"utf8")).join("\n"));
  const css=compiler.build((readFileSync("lib/org/TeamEditor.tsx","utf8")+" "+readFileSync("components/ui/SwitchToggle.tsx","utf8")).split(/[\s"'<>`]+/));
  const result=await build({bundle:true,write:false,jsx:"automatic",platform:"browser",
    define:{"process.env.NODE_ENV":'"production"'},
    stdin:{loader:"tsx",resolveDir:process.cwd(),contents:`
      import {createRoot} from "react-dom/client";
      import {TeamEditor} from "./lib/org/TeamEditor";
      import {addLink,changeOrder,linkVersion} from "./lib/org/season-links";
      const root=createRoot(document.getElementById("root"));
      const units=Array.from({length:80},(_,i)=>({id:"u"+i,name:"Einheit "+i}));
      units.push({id:"a",name:"Leitung",parentId:"u4"},{id:"b",name:"Leitung",parentId:"u5"});
      const link=(id)=>({orgUnitId:id,isPrimary:true,displayOrder:0});
      const teams=Array.from({length:250},(_,i)=>({id:"s"+i,displayName:"Testteam "+i,
        orgUnits:i===0?[link("u1"),link("u2")]:i===2?[]:[link("u3")]}));
      async function save(_,data){
        const row=teams.find(t=>t.id===data.get("team"));
        const mode=data.get("mode"),unit=data.get("unit");
        if(unit==="u77")return {ok:false};
        if(linkVersion(row.orgUnits)!==data.get("version"))throw Error("missing version");
        row.orgUnits=mode==="order"?changeOrder(row.orgUnits,unit,data.get("order"),data.get("version")):
          addLink(row.orgUnits,unit,mode==="primary",data.get("version"));
        show();
        return {ok:true};
      }
      const history=async id=>{
        window.calls=(window.calls||0)+1;
        if(id!=="s0")return null;
        return Array.from({length:20},(_,i)=>({
          at:"2026-12-25T09:15:00Z",when:"25.12.2026, 10:15:00 MEZ",author:"Ich",event:"Haupteinheit · "+i+" → "+("Lang".repeat(30))
        }));
      };
      function show(){root.render(<TeamEditor historyAction={history} teams={structuredClone(teams)} units={units} saveAction={save}/>);}
      show();
    `}});
  const browser=await chromium.launch({executablePath,headless:true});
  try{
    const page=await browser.newPage({locale:"de-CH"});
    await page.route("**/*",r=>r.abort());
    await page.setContent('<!doctype html><html lang="de"><body><div id="root" style="padding:16px"></div></body></html>');
    await page.addStyleTag({content:css});
    await page.addScriptTag({content:result.outputFiles[0]!.text});
    page.setDefaultTimeout(4000);
    await page.locator("summary").first().focus();
    await page.keyboard.press("Enter");
    await page.getByText(/Mehrere Haupteinheiten · Einheit 1/).waitFor();
    expect(await page.locator("form").count()).toBe(1);
    expect(await page.locator("option").count()).toBeLessThan(350);
    expect(await page.evaluate(()=>Reflect.get(window,"calls"))).toBeUndefined();
    await page.getByRole("button",{name:"Zuordnungsverlauf anzeigen"}).focus();
    await page.keyboard.press("Enter");
    await page.getByRole("list",{name:"Zuordnungsverlauf"}).waitFor();
    expect(await page.getByRole("listitem").count()).toBe(20);
    for(const width of [320,390,768,1180,1600,2560,3440,5120]){
      await page.setViewportSize({width,height:850});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
    }
    await page.setViewportSize({width:320,height:850});
    await page.getByRole("switch").check();
    await page.selectOption("select[name=unit]","u1");
    await page.getByText(/Künftig zusätzlich · Einheit 2/).waitFor();
    await page.getByRole("button",{name:"Zuweisen"}).click();
    await page.getByText("Testteam 0 · Gespeichert").waitFor();
    expect(await page.getByRole("list",{name:"Zuordnungsverlauf"}).count()).toBe(0);
    await page.getByText("Haupteinheit fehlt",{exact:true}).waitFor();
    await page.getByRole("button",{name:"Zuordnungsverlauf anzeigen"}).click();
    await page.getByText(/Verlauf nicht verfügbar/).waitFor();
    await page.getByRole("switch").uncheck();
    await page.getByRole("searchbox").fill("Testteam 0");
    await page.getByText("Zusätzlich · Einheit 2").waitFor();
    await page.getByText(/Reihenfolge in der Hauptgruppe/).click();
    await page.getByRole("spinbutton").fill("9");
    await page.getByText("Reihenfolge speichern").click();
    await page.getByText(/Hauptgruppe · 9/).waitFor({state:"attached"});
    expect(await page.locator('option[value="b"]').textContent()).toBe("Leitung · Einheit 5");
    await page.selectOption("select[name=unit]","u2");
    await page.selectOption("select[name=mode]","secondary");
    expect(await page.getByText("Zuweisen",{exact:true}).isDisabled()).toBe(true);
    await page.selectOption("select[name=unit]","u77");
    await page.selectOption("select[name=mode]","secondary");
    await page.getByText("Zuweisen",{exact:true}).click();
    await page.getByText(/Nicht gespeichert/).waitFor();
    await page.selectOption("select[name=unit]","u4");
    await page.selectOption("select[name=mode]","secondary");
    await page.getByText("Zuweisen",{exact:true}).click();
    await page.getByText(/Zusätzlich · Einheit 2, Einheit 4/).waitFor();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(321);
    expect(page.url()).not.toContain("Testteam");
  }finally{await browser.close()}
},45000);
