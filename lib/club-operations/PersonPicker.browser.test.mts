// @vitest-environment node
import {existsSync,readFileSync} from "node:fs";
import {resolve} from "node:path";
import {compile} from "tailwindcss";
import {build} from "esbuild";
import {chromium} from "playwright";
import {expect,it} from "vitest";

type FixtureWindow=Window & typeof globalThis & {release:()=>void; later:()=>void; reads:[string,string,number][]};

const executablePath=process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest=it.skipIf(process.env.GITHUB_WORKFLOW!=="SCE Design System governance"&&!existsSync(executablePath));

browserTest("name searches require an explicit person and a closed consent panel drops history",async()=>{
  const compiler=await compile(["theme","preflight","utilities"].map(part=>
    readFileSync(resolve("node_modules/tailwindcss",part+".css"),"utf8")).join("\n"));
  const css=compiler.build(["ConsentHistory","PersonPicker"].map(name=>
    readFileSync("lib/club-operations/"+name+".tsx","utf8")).join(" ").split(/[\s"'<>]+/));
  const result=await build({bundle:true,write:false,jsx:"automatic",platform:"browser",
    define:{"process.env.NODE_ENV":'"production"'},
    stdin:{loader:"tsx",resolveDir:process.cwd(),contents:`
      import {createRoot} from "react-dom/client";
      import {PersonPicker} from "./lib/club-operations/PersonPicker";
      import {ConsentHistory} from "./lib/club-operations/ConsentHistory";
      window.reads=[];
      const lookup=async q=>q==="alt"?new Promise(resolve=>window.release=()=>resolve([{id:"person:11111",name:"Alt"}])):
        [1,2].map(i=>({id:"person:sample"+i+"123456",name:"Beispiel "+"A".repeat(85)}));
      const review=async (id,purpose,before)=>{
        window.reads.push([id,purpose,before]);
        const value={name:"Testnachweis",limited:false,hold:false,entries:[
          {category:"Fotos",decision:"Widerrufen",time:"11.11.2026",source:"Test",sequence:2}]};
        if(purpose==="VIDEO_PUBLICATION")return before?{...value,latest:{sequence:52,decision:"Widerrufen"},
          entries:[{...value.entries[0],decision:"Erteilt",sequence:1}]}:{...value,nextBefore:2};
        if(purpose)return new Promise(resolve=>window.later=()=>resolve(value));
        return {...value,byPurpose:[{purpose:"VIDEO_PUBLICATION",sequence:52,decision:"Widerrufen"},
          {purpose:"WEBSITE_GROUP_PHOTOS",sequence:18,decision:"Abgelehnt"}]};
      };
      createRoot(document.getElementById("root")).render(<>
        <form id="stock"><PersonPicker staff lookup={lookup}/></form>
        <ConsentHistory lookup={lookup} review={review}/>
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
    const staff=page.getByRole("combobox",{name:"Verantwortung ändern"});
    const valid=()=>page.locator("#stock").evaluate(el=>(el as HTMLFormElement).checkValidity());
    await staff.waitFor();
    expect(await valid()).toBe(true);
    await staff.fill("alt");
    await page.waitForFunction(()=>!!(window as FixtureWindow).release);
    expect(await valid()).toBe(false);
    await staff.fill("neu");
    await page.getByRole("option",{name:/Person 2$/}).waitFor();
    await page.evaluate(()=>(window as FixtureWindow).release());
    await staff.press("ArrowUp");
    await staff.press("Enter");
    expect(await page.locator('[name="responsible"]').inputValue()).toBe("person:sample2123456");
    expect(await page.locator("#stock").innerText()).toContain("Person 2");
    expect(await page.locator("#stock").innerText()).not.toContain("123456");
    await page.getByText("Ändern",{exact:true}).click();
    expect(await staff.evaluate(el=>el===document.activeElement)).toBe(true);
    await staff.fill("Test");
    await staff.press("Escape");
    expect(await valid()).toBe(true);
    expect(await page.locator('[name="responsible"]').count()).toBe(0);
    await page.getByText("Zuweisung entfernen").click();
    expect(await page.locator('[name="responsible"]').inputValue()).toBe("");
    const panel=page.locator("summary");
    await panel.click();
    const person=page.getByRole("combobox",{name:"Person suchen"});
    await person.fill("neu");
    await person.press("Enter");
    expect(await page.evaluate(()=>(window as FixtureWindow).reads)).toEqual([]);
    await page.getByRole("option",{name:/Person 1$/}).click();
    await page.getByText("Verlauf prüfen").click();
    await page.getByText("Letzte Entscheidung je Zweck").waitFor();
    for(const width of [320,390,768,1180,1600,2560,3440,5120]){
      await page.setViewportSize({width,height:850});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
    }
    const video=page.getByRole("button",{name:/Videoveröffentlichungen.*Widerrufen.*52/});
    await video.press("Enter");
    expect(await page.locator("select").inputValue()).toBe("VIDEO_PUBLICATION");
    expect(await page.getByText("Letzte Entscheidung je Zweck").count()).toBe(0);
    await page.getByText("Ältere Einträge anzeigen").click();
    await page.getByText("Neueste Entscheidung · Widerrufen · Nr. 52").waitFor();
    await page.getByText("Erteilt",{exact:true}).waitFor();
    await page.waitForFunction(()=>document.activeElement?.textContent?.includes("Ältere Einträge"));
    for(const width of [320,390,768,1440]){
      await page.setViewportSize({width,height:820});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
    }
    await page.getByText("Zurück zu den neuesten Einträgen").click();
    await page.getByText("Ältere Einträge anzeigen").waitFor();
    expect(await page.getByText("Erteilt",{exact:true}).count()).toBe(0);
    await page.locator("select").selectOption("NAME_PUBLICATION");
    expect(await page.getByText("Widerrufen").count()).toBe(0);
    await page.getByText("Verlauf prüfen").click();
    await page.waitForFunction(()=>!!(window as FixtureWindow).later);
    await panel.click();
    await page.locator('[name="holder"]').waitFor({state:"detached"});
    await panel.click();
    await person.waitFor();
    await page.evaluate(()=>(window as FixtureWindow).later());
    expect(await person.inputValue()).toBe("");
    expect(await page.getByText("Widerrufen").count()).toBe(0);
    expect(await page.evaluate(()=>(window as FixtureWindow).reads)).toEqual([
      ["person:sample1123456","",0],["person:sample1123456","VIDEO_PUBLICATION",0],["person:sample1123456","VIDEO_PUBLICATION",2],
      ["person:sample1123456","VIDEO_PUBLICATION",0],["person:sample1123456","NAME_PUBLICATION",0]
    ]);
    expect(page.url()).toBe("about:blank");
  }finally{await browser.close()}
},45000);
