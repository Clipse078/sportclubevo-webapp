// @vitest-environment node
import {existsSync,readFileSync} from "node:fs";
import {resolve} from "node:path";
import {compile} from "tailwindcss";
import {build} from "esbuild";
import {chromium} from "playwright";
import {expect,it} from "vitest";

type FixtureWindow=Window & typeof globalThis & {switchReader:(reader:string)=>void;retireLead:()=>void};

const executablePath=process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest=it.skipIf(process.env.GITHUB_WORKFLOW!=="SCE Design System governance"&&!existsSync(executablePath));

// Real client and reducer with ephemeral synthetic records. Server permissions
// are exercised separately in access.test.mts.
browserTest("private case workflow, follow-ups and explicit access preview across viewports",async()=>{
  const compiler=await compile(["theme","preflight","utilities"].map(part=>
    readFileSync(resolve("node_modules/tailwindcss",part+".css"),"utf8")).join("\n"));
  const css=compiler.build((readFileSync("lib/discipline/Desk.tsx","utf8")+" "+readFileSync("components/ui/SwitchToggle.tsx","utf8")).split(/[\s"'<>\x60]+/));
  const result=await build({bundle:true,write:false,jsx:"automatic",platform:"browser",
    define:{"process.env.NODE_ENV":'"production"'},
    stdin:{loader:"tsx",resolveDir:process.cwd(),contents:`
      import {createRoot} from "react-dom/client";
      import {Desk} from "./lib/discipline/Desk";
      import {revise} from "./lib/discipline/workflow";
      const root=createRoot(document.getElementById("root"));
      const today="2026-12-25";
      const reviewers=["A","B","C","D","E","F","G","H"].map(id=>({id,name:"Test "+id}));
      const rows=Array.from({length:40},(_,i)=>({
        id:String(i),title:"Testfall "+i,owner:i===16?"inactive":"A",category:i===13?"Material":"Fairplay",urgent:i===13,nextDue:i===13?today:undefined,pending:i===13?1:0,mine:i===13?1:0,awaiting:i===14?1:0,
        mineDue:i===13?"2026-12-29":"",reviewDue:i===14?"2026-12-23":"",
        due:i%2?"2026-12-24":"2026-12-26",state:"active",occurred:"2026-12-20",sample:true
      }));
      let actor="A",inactive="";
      window.retireLead=()=>{inactive="B";show(latest)};
      let latest=null;
      function show(selected=null){
        latest=selected;
        window.switchReader=id=>{actor=id;show(selected)};
        root.render(<Desk key={actor+(selected?.revision??0)} rows={rows} selected={selected}
          today={today} zone="Europe/Zurich" actor={actor} reviewers={reviewers.filter(r=>inactive!==r.id)}
          compare={async revision=>revision===2?[{label:"Sachverhalt",before:"Vorheriger Text",after:"Ä".repeat(420)}]:null}
          save={async(_,form)=>{
            const {body,label,detail}=revise(selected?.body??null,form,actor,["A","B","C"],today);
            const revision=(selected?.revision??0)+1;
            show({id:"synthetic",body,revision,history:[
              {actor,revision,action:label,detail,changed:revision===1?"2026-12-24T23:05:00Z":"2026-12-25T23:10:00Z"},
              ...(selected?.history??[])
            ]});
            return "";
          }}/>);
      }
      show();
    `}});
  const browser=await chromium.launch({executablePath,headless:true});
  try{
    const page=await browser.newPage({locale:"de-CH",viewport:{width:390,height:840}});
    const errors:string[]=[];
    page.on("pageerror",e=>errors.push(e.message));
    await page.route("**/*",r=>r.abort());
    await page.setContent('<!doctype html><html lang="de"><body style="padding:16px"><div id="root"></div></body></html>');
    await page.addStyleTag({content:css});
    await page.addScriptTag({content:result.outputFiles[0]!.text});
    page.setDefaultTimeout(4500);
    const click=(text:string)=>page.getByText(text,{exact:true}).first().click();
    const fill=(name:string,value:string)=>page.locator('[name="'+name+'"]:visible').first().fill(value);
    async function widths(){
      for(const width of [320,390,768,1180,1600,2560,3440,5120]){
        await page.setViewportSize({width,height:900});
        expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
      }
      await page.setViewportSize({width:390,height:840});
    }
    await page.getByRole("searchbox").waitFor();
    await widths();
    await page.selectOption('[aria-label="Status"]',"unassigned");
    expect(await page.getByText("Fallleitung fehlt",{exact:true}).count()).toBe(1);
    expect(await page.locator('a[href*="?fall="]').count()).toBe(1);
    await page.getByText("Testfall 16",{exact:true}).waitFor();
    expect(await page.getByText("inactive",{exact:true}).count()).toBe(0);
    await page.getByRole("button",{name:"Heute fällig · 1"}).click();
    await page.getByText("Heute · 25.12.2026",{exact:true}).waitFor();
    expect(await page.getByRole("button",{name:"Heute fällig · 1"}).getAttribute("aria-pressed")).toBe("true");
    const urgent=page.getByRole("switch",{name:"Nur dringende Fälle"});
    await urgent.focus();
    await page.keyboard.press("Space");
    expect(await urgent.isChecked()).toBe(true);
    const extras=page.getByRole("button",{name:/^Filter( · \d)?$/});
    expect(await page.getByLabel("Fallkategorie").isVisible()).toBe(false);
    await extras.focus();
    await page.keyboard.press("Enter");
    expect(await page.getByLabel("Status",{exact:true}).inputValue()).toBe("today");
    await page.getByLabel("Fallkategorie").selectOption("Fairplay");
    await page.getByText(/Keine passenden Fälle/).waitFor();
    await page.getByLabel("Fallkategorie").selectOption("Material");
    await page.getByText("Testfall 13",{exact:true}).waitFor();
    await page.getByText("Filter · 1",{exact:true}).click();
    expect(await page.getByLabel("Fallkategorie").isVisible()).toBe(false);
    await page.getByText("Testfall 13",{exact:true}).waitFor();
    await page.setViewportSize({width:1180,height:900});
    expect(await page.getByLabel("Fallkategorie").isVisible()).toBe(true);
    expect(await page.getByLabel("Fallkategorie").inputValue()).toBe("Material");
    await widths();
    await click("Filter löschen");
    await page.selectOption('[aria-label="Status"]',"mine");
    expect(await page.getByText("1 Massnahme offen",{exact:true}).count()).toBe(1);
    expect(await page.getByRole("link",{name:"Meine Massnahmen · Testfall 13"}).getAttribute("href"))
      .toContain("?fall=13&massnahmen=mine#massnahmen");
    await page.getByText("Meine Frist · 29.12.2026",{exact:true}).waitFor();
    expect(await page.locator('a[href$="#massnahmen"]').innerText()).not.toContain("Überfällig");
    await page.selectOption('[aria-label="Status"]',"results");
    await page.getByText("Frist der Massnahme · Überfällig · 23.12.2026",{exact:true}).waitFor();
    expect(await page.getByRole("link",{name:"Ergebnisse prüfen · Testfall 14"}).getAttribute("href"))
      .toContain("?fall=14&massnahmen=review#massnahmen");
    expect(await page.getByText("Testfall 14",{exact:true}).count()).toBe(1);
    expect(await page.locator('a[href$="#massnahmen"]').count()).toBe(1);
    await page.selectOption('[aria-label="Status"]',"open");
    await page.getByRole("searchbox").fill("Testfall 13");
    expect(await page.getByText("Testfall 13",{exact:true}).count()).toBe(1);
    expect(page.url()).not.toContain("Testfall");
    await click("Vorfall erfassen");
    await widths();
    await fill("title","Test");
    await fill("category","Fairplay");
    await fill("facts","Fiktiver Fall");
    await fill("due","2026-12-25");
    await click("Vertraulich erfassen");
    await click("Falldaten bearbeiten");
    await fill("facts","Korrigierte Beobachtung");
    await click("Änderungen speichern");
    expect(await page.getByText("Vorheriger Text").count()).toBe(0);
    await click("Änderung vergleichen");
    await page.getByText("Vorheriger Text").waitFor();
    await widths();
    await click("Vergleich schliessen");
    expect(await page.getByText("Vorheriger Text").count()).toBe(0);
    await click("Bearbeitung beginnen");
    await click("Heute · Wiedervorlage bearbeiten");
    await page.getByLabel("Ergebnis").fill("Fiktives Ergebnis");
    await fill("next","2026-12-30");
    await click("Wiedervorlage erledigen");
    await page.getByText("Wiedervorlage erledigt",{exact:true}).waitFor();
    await fill("measure","Testmassnahme");
    await fill("deadline","2026-12-30");
    await click("Massnahme hinzufügen");
    await page.getByText("Massnahme vereinbart",{exact:true}).first().waitFor();
    expect(await page.getByText("Fall abschliessen",{exact:true}).count()).toBe(0);
    await fill("result","Synthetisch erledigt");
    await click("Abschliessen");
    await page.getByText("Testmassnahme · Synthetisch erledigt",{exact:true}).waitFor();
    await click("Zugriff und Zuständigkeit ändern");
    await page.selectOption('[name="owner"]',"B");
    const search=page.getByLabel("Weitere Personen suchen");
    await search.fill("test c");
    expect(await page.locator('[name="committee"]').count()).toBe(1);
    await page.getByLabel("Test C zusätzlich einbeziehen").check();
    await search.fill("niemand");
    await search.press("Enter");
    await page.getByText("Keine weiteren Treffer",{exact:false}).waitFor();
    expect(await page.getByLabel("Test C zusätzlich einbeziehen").isChecked()).toBe(true);
    await page.getByText("Neu mit Zugriff · Test B · Test C").waitFor();
    await widths();
    await click("Fallteam speichern");
    await fill("measure","Testauftrag");
    await fill("deadline","2026-12-31");
    await page.selectOption('[name="responsible"]:visible',"C");
    await click("Massnahme hinzufügen");
    await page.getByText("Testauftrag",{exact:true}).waitFor();
    await page.evaluate(()=>(window as FixtureWindow).switchReader("C"));
    const agenda=page.getByLabel("Massnahmen anzeigen");
    await agenda.selectOption("mine");
    await fill("result","Erster Bericht");
    await agenda.selectOption("done");
    await page.getByText("Testmassnahme",{exact:true}).waitFor();
    expect(await page.locator('[name="result"]:visible').count()).toBe(0);
    await agenda.selectOption("open");
    expect(await page.locator('[name="result"]:visible').inputValue()).toBe("Erster Bericht");
    expect(await page.getByText("Abschliessen",{exact:true}).count()).toBe(0);
    await click("Ergebnis melden");
    await page.getByText("Bestätigung durch die Fallleitung ausstehend").waitFor();
    await widths();
    await page.evaluate(()=>(window as FixtureWindow).switchReader("A"));
    await agenda.selectOption("review");
    await widths();
    await click("Ergänzung anfordern");
    await page.getByLabel("Was fehlt?").fill("Bitte genauer");
    await click("Zur Ergänzung zurückgeben");
    await page.getByText("Bitte ergänzen ·",{exact:true}).waitFor();
    await page.evaluate(()=>(window as FixtureWindow).switchReader("C"));
    await fill("result","Zweiter Bericht");
    await click("Ergebnis melden");
    await page.getByText("Bestätigung durch die Fallleitung ausstehend").waitFor();
    await page.evaluate(()=>(window as FixtureWindow).switchReader("A"));
    await page.getByText("Bestätigen und abschliessen",{exact:true}).waitFor();
    await click("Zugriff und Zuständigkeit ändern");
    await page.getByLabel("Test C zusätzlich einbeziehen").uncheck();
    await page.getByText("Ohne Zugriff · Test C").waitFor();
    await page.getByText("Zurück an die Fallleitung · Testauftrag").waitFor();
    await widths();
    await click("Fallteam speichern");
    await click("Abschliessen");
    await click("Fall abschliessen");
    await fill("reason","Geklärt");
    await click("Abschluss bestätigen");
    await click("Archivieren");
    await click("Zugriff einschränken");
    expect(await page.getByRole("button",{name:"Zugriff entziehen",exact:true}).isDisabled()).toBe(true);
    await page.getByLabel("Zugriff entziehen für").selectOption("one:B");
    await page.getByText(/Du übernimmst die Fallleitung/).waitFor();
    await widths();
    await fill("reason","Ende Testauftrag");
    await click("Zugriff entziehen");
    await page.getByText("Fallzugriff entzogen",{exact:true}).waitFor();
    expect(await page.getByText("Zugriff einschränken").count()).toBe(0);
    await click("Fall wiedereröffnen");
    await fill("reason","Neue Prüfung");
    await click("Wiedereröffnen");
    await page.getByText("Wiedereröffnet",{exact:true}).waitFor();
    expect(await page.locator("form").evaluateAll(forms=>forms.every(f=>f.getAttribute("method")==="post"))).toBe(true);
    const lookup=page.getByRole("searchbox",{name:"Fallverlauf durchsuchen"});
    await lookup.fill("25.12.2026");
    expect(await page.locator("aside li").count()).toBe(1);
    expect(page.url()).not.toContain("25.12.2026");
    await lookup.fill("Fiktives Ergebnis");
    expect(await page.locator("aside li").count()).toBe(1);
    expect(page.url()).not.toContain("Fiktiv");
    await lookup.fill("unbekannt");
    expect(await page.locator("aside li").count()).toBe(0);
    await lookup.clear();
    await click("Zugriff und Zuständigkeit ändern");
    await page.selectOption('[name="owner"]',"B");
    await page.getByLabel("Test C zusätzlich einbeziehen").check();
    await click("Fallteam speichern");
    await page.getByText("Fallteam und Zuständigkeit aktualisiert",{exact:true}).first().waitFor();
    await page.evaluate(()=>(window as FixtureWindow).retireLead());
    await page.getByText("Fallleitung fehlt",{exact:true}).waitFor();
    await click("Fallleitung wählen");
    expect(await page.locator('select[name="owner"]').inputValue()).toBe("");
    expect(await page.getByRole("button",{name:"Fallteam speichern"}).isDisabled()).toBe(true);
    await widths();
    await page.evaluate(()=>(window as FixtureWindow).switchReader("C"));
    await page.getByText(/Nur die erfassende Person kann/).waitFor();
    expect(await page.getByText("Fallleitung wählen",{exact:true}).count()).toBe(0);
    await page.evaluate(()=>(window as FixtureWindow).switchReader("A"));
    await click("Fallleitung wählen");
    expect(await page.locator('select[name="owner"]:focus').count()).toBe(1);
    expect(await page.getByRole("button",{name:"Fallteam speichern"}).isDisabled()).toBe(true);
    await page.selectOption('[name="owner"]',"A");
    await click("Fallteam speichern");
    await page.getByText("Fallleitung fehlt",{exact:true}).waitFor({state:"detached"});
    expect(await page.locator("aside li").count()).toBeGreaterThan(5);
    await widths();
    expect(errors).toEqual([]);
  }finally{await browser.close()}
},45000);

it("server rendering leaves all private case forms locked and avoids native URL submission",async()=>{
  const {renderToStaticMarkup}=await import("react-dom/server");
  const {createElement}=await import("react");
  const {Desk}=await import("./Desk");
  const html=renderToStaticMarkup(createElement(Desk,{
    actor:"a",reviewers:[{id:"a",name:"Test"}],rows:[],categories:["Demo"],
    today:"2026-12-26",zone:"Europe/Zurich",save:async()=>"",configure:async()=>"",
    selected:{id:"demo",revision:1,history:[],body:{
      creator:"a",owner:"a",readers:["a"],title:"Test",category:"Demo",facts:"Test",
      occurred:"2026-12-26",due:"",measures:[],state:"active"
    }}
  }));
  const forms=html.match(/<form[^>]*>/g)??[];
  expect(forms.length).toBeGreaterThan(3);
  expect(forms.every(tag=>tag.includes('method="post"')&&tag.includes('autoComplete="off"'))).toBe(true);
  expect(html).toMatch(/<fieldset disabled=""/);
  expect(html.indexOf("<fieldset")).toBeLessThan(html.indexOf("<form"));
  expect(html.lastIndexOf("</fieldset>")).toBeGreaterThan(html.lastIndexOf("</form>"));
});
