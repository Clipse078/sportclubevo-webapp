// @vitest-environment node
import {existsSync,readFileSync} from "node:fs";
import {resolve} from "node:path";
import {compile} from "tailwindcss";
import {build} from "esbuild";
import {chromium} from "playwright";
import {expect,it} from "vitest";

type FixtureWindow=Window & typeof globalThis & {finish:()=>void; writes:Record<string,FormDataEntryValue>[]};

const executablePath=process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest=it.skipIf(process.env.GITHUB_WORKFLOW!=="SCE Design System governance"&&!existsSync(executablePath));

browserTest("validation preserves private fields, submit intent and focus, stale revisions cannot be resubmitted",async()=>{
  const compiler=await compile(["theme","preflight","utilities"].map(part=>
    readFileSync(resolve("node_modules/tailwindcss",part+".css"),"utf8")).join("\n"));
  const css=compiler.build((readFileSync("lib/club-operations/OperationForm.tsx","utf8")+" "+readFileSync("components/ui/SwitchToggle.tsx","utf8")+" grid gap-3 sm:grid-cols-2").split(/[\s"'<>]+/));
  const result=await build({bundle:true,write:false,jsx:"automatic",platform:"browser",
    define:{"process.env.NODE_ENV":'"production"'},
    stdin:{loader:"tsx",resolveDir:process.cwd(),contents:`
      import {NativeSwitch} from "./components/ui/SwitchToggle";
      import {createRoot} from "react-dom/client";
      import {OperationForm} from "./lib/club-operations/OperationForm";
      window.writes=[];
      async function retry(data){
        window.writes.push(Object.fromEntries(data));
        await new Promise(resolve=>window.finish=resolve);
        return {message:window.writes.length===1?"Bitte Menge prüfen":"Zwischenzeitlich geändert", stale:window.writes.length>1};
      }
      createRoot(document.getElementById("root")).render(
        <OperationForm action={retry} className="grid gap-3 sm:grid-cols-2">
          <textarea required name="note"/>
          <NativeSwitch aria-label="Angaben bestätigen" value="yes" name="acknowledge" required/>
          <button name="action" value="edit" formNoValidate>Entwurf speichern</button>
          <button name="action" value="send">Einreichen</button>
        </OperationForm>);
    `}});
  const browser=await chromium.launch({executablePath,headless:true});
  try{
    const page=await browser.newPage({locale:"de-CH"});
    await page.route("**/*",r=>r.abort());
    await page.setContent('<!doctype html><html lang="de"><body><div id="root" style="padding:16px"></div></body></html>');
    await page.addStyleTag({content:css});
    await page.addScriptTag({content:result.outputFiles[0]!.text});
    page.setDefaultTimeout(4000);
    const note=page.getByRole("textbox"),ack=page.getByRole("switch",{name:"Angaben bestätigen"}),save=page.getByText("Entwurf speichern");
    await note.fill("Fiktive Ergänzung");
    await ack.press("Space");
    expect(await ack.isChecked()).toBe(true);
    await save.click();
    await page.getByRole("status").waitFor();
    expect(await save.isDisabled()).toBe(true);
    await page.evaluate(()=>(window as FixtureWindow).finish());
    await page.getByText(/Bitte Menge/).waitFor();
    await page.waitForFunction(()=>document.activeElement?.getAttribute("role")==="alert");
    expect(await note.inputValue()).toBe("Fiktive Ergänzung");
    expect(await ack.isChecked()).toBe(true);
    await note.fill("Korrektur");
    await page.getByText("Einreichen").click();
    await page.getByRole("status").waitFor();
    await page.evaluate(()=>(window as FixtureWindow).finish());
    await page.getByText(/verwerfen und neu laden/).waitFor();
    expect(await save.isDisabled()).toBe(true);
    expect(await note.inputValue()).toBe("Korrektur");
    expect(await page.evaluate(()=>(window as FixtureWindow).writes)).toEqual([
      {note:"Fiktive Ergänzung",acknowledge:"yes",action:"edit",_inline:"yes"},
      {note:"Korrektur",acknowledge:"yes",action:"send",_inline:"yes"},
    ]);
    for(const width of [320,390,768,1180,1600,2560,3440,5120]){
      await page.setViewportSize({width,height:850});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
    }
    expect(page.url()).toBe("about:blank");
  }finally{await browser.close()}
},45000);
