// @vitest-environment node
import { compile } from "tailwindcss";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";
import { expect, it } from "vitest";

const exe=process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest=it.skipIf(process.env.GITHUB_WORKFLOW!=="SCE Design System governance"&&!existsSync(exe));

browserTest("record message composer: explicit scoped review, responsive and recoverable without mail",async()=>{
  const folder=resolve("components/admin/communication/shared");
  const compiler=await compile(["theme","preflight","utilities"].map(part=>readFileSync(resolve("node_modules/tailwindcss",part+".css"),"utf8")).join("\n"));
  const bundle=await build({
    alias:{"@":resolve(".")},bundle:true,write:false,metafile:true,platform:"browser",jsx:"automatic",
    define:{"process.env.NODE_ENV":'"production"'},
    stdin:{loader:"tsx",resolveDir:folder,contents:`
      import {createRoot} from "react-dom/client";
      import {RecordMessageComposer} from "./RecordMessageComposer";
      window.requests=[]; window.loadCount=0; window.fail=false; window.changed=false;
      const all=Array.from({length:48},(_,i)=>({email:i===0?"long"+"a".repeat(60)+"@example.test":"contact"+i+"@example.test",labels:["Kontakt "+i,"Firma"]}));
      createRoot(document.getElementById("root")).render(location.pathname==="/reader"?<p>Lesemodus</p>:
        <RecordMessageComposer maxRecipients={25} loadRecipients={async()=>{
          window.loadCount++; return {ok:true,candidates:window.changed?all.slice(1):all,excludedCount:2};
        }} reviewDraft={async draft=>{
          window.requests.push(draft);
          if(window.fail) throw new Error("network error");
          return {ok:true,recipients:draft.selectedEmails,subject:draft.subject,bodyText:draft.bodyText};
        }}/>);
    `},
  });
  const source=Object.keys(bundle.metafile.inputs).filter(path=>/^(components|lib)\//.test(path)).map(path=>readFileSync(resolve(path),"utf8")).join(" ");
  const css=compiler.build(source.split(/[\s"'<>`]+/));
  const browser=await chromium.launch({executablePath:exe,headless:true});
  try {
    const page=await browser.newPage({viewport:{width:390,height:900},locale:"de-CH",reducedMotion:"reduce"});
    const errors:string[]=[];
    page.on("pageerror",e=>errors.push(e.message));
    const origin="http://localhost:43587";
    await page.route("**/*",route=>route.request().url().startsWith(origin)?route.fulfill({contentType:"text/html",body:"<!doctype html><html lang=de><div id=root></div></html>"}):route.abort());
    async function render(path="/") {
      await page.goto(origin+path);
      await page.addStyleTag({content:css+"\n:root{--foreground:#18304a;--text-2:#52606f;--sce-primary:#925024;--sce-color-accent-primary:#925024;--sce-color-focus:#925024;--sce-color-app-background:#fff;--surface:#fff;--surface-2:#f8f6f3;--border:#d3d8df}body{color:var(--foreground);padding:12px}"});
      await page.addScriptTag({content:bundle.outputFiles[0]!.text});
    }
    await render();
    const compose=page.getByRole("button",{name:"Nachricht verfassen",exact:true});
    await compose.waitFor();
    expect(await page.evaluate(()=> (window as any).loadCount)).toBe(0);
    await compose.press("Enter");
    const first=page.getByRole("checkbox").first();
    await first.waitFor();
    expect(await page.getByRole("checkbox").count()).toBe(20);
    expect(await first.isChecked()).toBe(false);
    expect(await first.getAttribute("data-sce-checkbox")).toBe("true");
    const search=page.getByRole("searchbox",{name:"Adressen suchen"});
    const subject=page.getByRole("textbox",{name:"Betreff"});
    const body=page.getByRole("textbox",{name:"Nachricht",exact:true});
    const review=page.getByRole("button",{name:"Nachricht prüfen",exact:true});
    await first.press("Space");
    expect(await first.isChecked()).toBe(true);
    await search.fill("contact40");
    const filtered=page.getByRole("checkbox");
    expect(await filtered.count()).toBe(1);
    await filtered.check();
    await subject.fill("Vertrag");
    await body.fill("Beispielnachricht");
    await search.fill("");
    await page.getByRole("button",{name:"Weiter",exact:true}).click();
    await review.click();
    await page.getByRole("status").filter({hasText:"Entwurf geprüft · nicht gesendet"}).waitFor();
    expect(await page.evaluate(()=>(window as any).requests[0].selectedEmails)).toEqual(["long"+"a".repeat(60)+"@example.test","contact40@example.test"]);
    for(const width of [320,390,768,1180,1600,2560,3440,5120]){
      await page.setViewportSize({width,height:900});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
      expect((await review.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      const label=page.getByRole("checkbox").first().locator("..");
      expect((await label.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      if(width===320||width===1180){
        mkdirSync("test-results/sce-list-selection",{recursive:true});
        await page.screenshot({path:`test-results/sce-list-selection/record-message-composer-${width}.png`,fullPage:true});
      }
    }
    // CSS zoom stress only, not browser-native zoom acceptance.
    await page.setViewportSize({width:768,height:900});
    await page.evaluate(()=>document.body.style.zoom="2");
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(769);
    await page.evaluate(()=>{document.body.style.zoom="1";(window as any).fail=true;});
    await body.fill("Änderung bleibt erhalten");
    expect(await page.getByText("Entwurf geprüft · nicht gesendet").count()).toBe(0);
    await review.press("Enter");
    await page.getByRole("alert").filter({hasText:"Entwurf bleibt erhalten"}).waitFor();
    expect(await body.inputValue()).toBe("Änderung bleibt erhalten");
    await page.getByRole("button",{name:"Entwurf einklappen"}).click();
    await compose.click();
    expect(await body.inputValue()).toBe("Änderung bleibt erhalten");
    await page.evaluate(()=>{(window as any).fail=false;(window as any).changed=true});
    await page.getByRole("button",{name:"Adressen neu laden"}).click();
    await page.getByText("1 von max. 25 ausgewählt").waitFor();
    await review.click();
    await page.getByText("Entwurf geprüft · nicht gesendet").waitFor();
    expect(await page.evaluate(()=>(window as any).requests.at(-1).selectedEmails)).toEqual(["contact40@example.test"]);
    await page.getByText("Ausgewählte Adressen anzeigen",{exact:true}).click();
    await page.getByRole("button",{name:"contact40@example.test aus Auswahl entfernen"}).click();
    expect(await review.isDisabled()).toBe(true);
    // Explicit 25-address safety cap: selected addresses remain removable.
    for(let i=0;i<20;i++) await page.getByRole("checkbox").nth(i).check();
    await page.getByRole("button",{name:"Weiter",exact:true}).click();
    for(let i=0;i<5;i++) await page.getByRole("checkbox").nth(i).check();
    expect(await page.getByRole("checkbox").nth(5).isDisabled()).toBe(true);
    expect(await page.getByRole("checkbox").nth(0).isEnabled()).toBe(true);
    await page.getByRole("checkbox").nth(0).uncheck();
    expect(await page.getByRole("checkbox").nth(5).isEnabled()).toBe(true);
    await page.getByRole("button",{name:"Auswahl leeren"}).click();
    expect(await review.isDisabled()).toBe(true);
    expect(await page.getByRole("button",{name:/senden$/i}).count()).toBe(0);
    await render("/reader");
    expect(await page.getByRole("button",{name:"Nachricht verfassen"}).count()).toBe(0);
    expect(errors).toEqual([]);
  } finally {await browser.close()}
},60_000);
