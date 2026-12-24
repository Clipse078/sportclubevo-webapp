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
      import {RecordMessageComposer,RecordReplyDraftButton,RecordAccessBoundary} from "./RecordMessageComposer";
      window.requests=[]; window.loadCount=0; window.fail=false; window.changed=false;
      const all=Array.from({length:48},(_,i)=>({email:i===0?"long"+"a".repeat(60)+"@example.test":"contact"+i+"@example.test",labels:["Kontakt "+i,"Firma"]}));
      createRoot(document.getElementById("root")).render(location.pathname==="/reader"?<p>Lesemodus</p>:
        <RecordAccessBoundary><RecordMessageComposer maxRecipients={25} loadRecipients={async()=>{
          window.loadCount++;
          if(window.holdAddresses) return new Promise(resolve=>{window.lateAddresses=resolve;});
          if(window.deny)return {ok:false,message:"Berechtigung fehlt."}; return {ok:true,candidates:location.pathname==="/empty"?[]:window.changed?all.slice(1):all,excludedCount:2};
        }} reviewDraft={async draft=>{
          window.requests.push(draft);
          if(window.holdReview) return new Promise(resolve=>{window.lateReview=resolve;});
          if(window.fail) throw new Error("network error");
          if(window.wrongText) return {ok:true,recipients:draft.selectedEmails,subject:draft.subject,bodyText:"Anderer Text"};
          if(window.wrongRecipients) return {ok:true,recipients:["unexpected@example.test"],subject:draft.subject,bodyText:draft.bodyText};
          return {ok:true,recipients:draft.selectedEmails,subject:draft.subject.trim(),bodyText:draft.bodyText.trim()};
        }}>
          <RecordReplyDraftButton messageId="received-a" address={all[0].email} subject="AW: Re: Vertrag" />
          <RecordReplyDraftButton messageId="received-b" address="contact2@example.test" subject="Re: [Antwortadresse]" />
        </RecordMessageComposer></RecordAccessBoundary>);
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
    const unloadPrevented=()=>page.evaluate(()=>{
      const event=new Event("beforeunload",{cancelable:true});
      window.dispatchEvent(event);
      return event.defaultPrevented;
    });
    expect(await unloadPrevented()).toBe(false);
    expect(await first.getAttribute("data-sce-checkbox")).toBe("true");
    const search=page.getByRole("searchbox",{name:"Adressen suchen"});
    const subject=page.getByRole("textbox",{name:"Betreff"});
    const body=page.getByRole("textbox",{name:"Nachricht",exact:true});
    const review=page.getByRole("button",{name:"Nachricht prüfen",exact:true});
    await first.press("Space");
    expect(await first.isChecked()).toBe(true);
    await page.getByText("Entwurf nicht gespeichert",{exact:true}).waitFor();
    expect(await unloadPrevented()).toBe(true);
    await search.fill("contact40");
    await page.getByText("1 ausserhalb dieser Seite ausgewählt").waitFor();
    const filtered=page.getByRole("checkbox");
    expect(await filtered.count()).toBe(1);
    await filtered.check();
    await subject.fill(" Vertrag ");
    await body.fill(" Beispielnachricht ");
    await search.press("Enter");
    expect(await filtered.evaluate(el=>el===document.activeElement)).toBe(true);
    expect(await page.evaluate(()=>(window as any).requests.length)).toBe(0);
    await search.fill("nobody@example.test");
    await search.press("Enter");
    expect(await search.evaluate(el=>el===document.activeElement)).toBe(true);
    expect(await page.evaluate(()=>(window as any).requests.length)).toBe(0);
    await page.getByText("Keine passenden Adressen").waitFor();
    await page.getByText("2 ausserhalb dieser Seite ausgewählt").waitFor();
    await page.getByRole("button",{name:"Suche löschen"}).press("Enter");
    expect(await search.evaluate(el=>el===document.activeElement)).toBe(true);
    expect(await search.inputValue()).toBe("");
    const recipients=page.getByRole("list",{name:"Bekannte Empfänger"});
    await recipients.evaluate(el=>el.scrollTop=el.scrollHeight);
    await page.getByRole("button",{name:"Weiter",exact:true}).press("Enter");
    await page.getByText("2 ausserhalb dieser Seite ausgewählt").waitFor();
    await page.waitForFunction(()=>document.activeElement===document.querySelector('input[type="checkbox"]'));
    expect(await recipients.evaluate(el=>el.scrollTop)).toBe(0);
    await review.click();
    const preview=page.getByRole("region",{name:"Geprüfte Nachricht"});
    await preview.waitFor();
    await page.waitForFunction(()=>document.activeElement===document.querySelector('[aria-label="Geprüfte Nachricht"]'));
    expect(await preview.getByText("Vertrag",{exact:true}).count()).toBe(1);
    expect(await preview.getByText("Beispielnachricht",{exact:true}).count()).toBe(1);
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
    await preview.getByRole("button",{name:"Text bearbeiten"}).press("Enter");
    expect(await body.evaluate(el=>el===document.activeElement)).toBe(true);
    expect(await body.inputValue()).toBe(" Beispielnachricht ");
    expect(await page.evaluate(()=>(window as any).requests.length)).toBe(1);
    // Canonical checkbox keeps a visible focus-within row outline even when
    // forced-colors removes decorative box shadows.
    await page.emulateMedia({forcedColors:"active",reducedMotion:"reduce"});
    const currentCheckbox=page.getByRole("checkbox").first();
    await currentCheckbox.focus();
    const outline=await currentCheckbox.locator("..").evaluate(el=>({style:getComputedStyle(el).outlineStyle,width:parseFloat(getComputedStyle(el).outlineWidth)}));
    expect(outline.style).not.toBe("none");
    expect(outline.width).toBeGreaterThanOrEqual(2);
    await page.emulateMedia({forcedColors:"none",reducedMotion:"reduce"});
    const contrast=await page.evaluate(()=>{
      const luminance=(color:string)=>{
        const rgb=color.match(/\d+(?:\.\d+)?/g)!.slice(0,3).map(Number).map(n=>n/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4);
        return rgb[0]!*.2126+rgb[1]!*.7152+rgb[2]!*.0722;
      };
      const region=document.querySelector('[aria-label="Geprüfte Nachricht"]')!;
      const status=region.querySelector('[role="status"] p:last-child')!;
      const foreground=luminance(getComputedStyle(status).color),background=luminance(getComputedStyle(region).backgroundColor);
      const ratio=(a:number,b:number)=>(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
      const inputs=Array.from(document.querySelectorAll("form [placeholder]"));
      if(inputs.length!==3) return 0;
      return Math.min(ratio(foreground,background),...inputs.map(input=>{
        const placeholder=getComputedStyle(input,"::placeholder");
        if(placeholder.opacity!=="1" || !placeholder.color.startsWith("rgb(")) return 0;
        return ratio(luminance(placeholder.color),luminance(getComputedStyle(input).backgroundColor));
      }));
    });
    expect(contrast).toBeGreaterThanOrEqual(4.5);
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
    expect(await search.evaluate(el=>el===document.activeElement)).toBe(true);
    // Explicit 25-address safety cap: selected addresses remain removable.
    for(let i=0;i<20;i++) await page.getByRole("checkbox").nth(i).check();
    await page.getByRole("button",{name:"Weiter",exact:true}).click();
    for(let i=0;i<5;i++) await page.getByRole("checkbox").nth(i).check();
    expect(await page.getByRole("checkbox").nth(5).isDisabled()).toBe(true);
    expect(await page.getByRole("checkbox").nth(0).isEnabled()).toBe(true);
    await page.getByRole("checkbox").nth(0).uncheck();
    expect(await page.getByRole("checkbox").nth(5).isEnabled()).toBe(true);
    await page.getByText("Ausgewählte Adressen anzeigen",{exact:true}).press("Enter");
    const selection=page.getByRole("list",{name:"Ausgewählte Adressen",exact:true});
    await selection.waitFor();
    expect(await selection.getByText("Kontakt 1 · Firma",{exact:true}).count()).toBe(1);
    const removeButtons=selection.getByRole("button");
    await page.setViewportSize({width:320,height:900});
    await removeButtons.first().focus();
    expect(await selection.evaluate(list=>list.scrollWidth-list.clientWidth)).toBeLessThanOrEqual(1);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(321);
    expect(await removeButtons.first().evaluate(el=>el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
    await selection.screenshot({path:"test-results/sce-list-selection/record-selection-320.png"});
    await removeButtons.first().press("Enter");
    expect(await removeButtons.first().evaluate(el=>document.activeElement===el)).toBe(true);
    await removeButtons.last().press("Space");
    expect(await removeButtons.last().evaluate(el=>document.activeElement===el)).toBe(true);
    expect(await removeButtons.count()).toBe(22);
    await page.setViewportSize({width:768,height:900});
    await page.getByRole("button",{name:"Auswahl leeren"}).click();
    expect(await search.evaluate(el=>el===document.activeElement)).toBe(true);
    expect(await review.isDisabled()).toBe(true);
    expect(await page.getByRole("button",{name:/senden$/i}).count()).toBe(0);
    await page.getByRole("button",{name:"Entwurf verwerfen",exact:true}).click();
    const confirmation=page.getByRole("group",{name:"Entwurf verwerfen bestätigen"});
    await confirmation.waitFor();
    const cancelDiscard=confirmation.getByRole("button",{name:"Weiter bearbeiten"});
    expect(await cancelDiscard.evaluate(el=>el===document.activeElement)).toBe(true);
    await cancelDiscard.press("Enter");
    expect(await page.getByRole("button",{name:"Entwurf verwerfen",exact:true}).evaluate(el=>el===document.activeElement)).toBe(true);
    expect(await body.inputValue()).toBe("Änderung bleibt erhalten");
    await page.getByRole("button",{name:"Entwurf verwerfen",exact:true}).click();
    await confirmation.getByRole("button",{name:"Entwurf endgültig verwerfen"}).press("Enter");
    expect(await subject.inputValue()).toBe("");
    expect(await body.inputValue()).toBe("");
    expect(await body.evaluate(el=>el===document.activeElement)).toBe(true);
    expect(await unloadPrevented()).toBe(false);
    expect(await page.evaluate(()=>({local:localStorage.length,session:sessionStorage.length}))).toEqual({local:0,session:0});
    // Reply directly from a received record. A historical sender may
    // suggest one address, never authorize it or replace an existing draft.
    await render();
    const reply=page.getByRole("button",{name:/Antwort vorbereiten für long/});
    const other=page.getByRole("button",{name:/Antwort vorbereiten für contact2/});
    await reply.press("Enter");
    const editor=page.getByRole("group",{name:"Antwortentwurf",exact:true});
    await editor.waitFor();
    expect(await editor.evaluate(el=>el===document.activeElement)).toBe(true);
    expect(await subject.inputValue()).toBe("Re: Vertrag");
    expect(await body.inputValue()).toBe("");
    expect(await page.getByRole("checkbox").count()).toBe(1);
    expect(await first.isChecked()).toBe(false);
    expect(await search.count()).toBe(0);
    await body.fill("Rückmeldung");
    expect(await review.isDisabled()).toBe(true);
    await first.press("Space");
    await review.press("Enter");
    await preview.waitFor();
    expect(await page.evaluate(()=>(window as any).requests)).toEqual([{
      replyToMessageId:"received-a",selectedEmails:["long"+"a".repeat(60)+"@example.test"],subject:"Re: Vertrag",bodyText:"Rückmeldung",
    }]);
    await other.press("Enter");
    await page.getByRole("alert").filter({hasText:"aktueller Entwurf bleibt erhalten"}).waitFor();
    expect(await body.inputValue()).toBe("Rückmeldung");
    expect(await subject.inputValue()).toBe("Re: Vertrag");
    expect(await first.isChecked()).toBe(true);
    for(const width of [320,390,768,1180,1600,2560,3440,5120]){
      await page.setViewportSize({width,height:900});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
      expect((await reply.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    }
    await page.setViewportSize({width:390,height:900});
    const discard=async()=>{
      await page.getByRole("button",{name:"Entwurf verwerfen",exact:true}).click();
      await confirmation.getByRole("button",{name:"Entwurf endgültig verwerfen"}).press("Enter");
      await search.waitFor();
      expect(await page.getByRole("checkbox",{checked:true}).count()).toBe(0);
      expect(await unloadPrevented()).toBe(false);
    };
    await page.evaluate(()=>{(window as any).deny=true});
    await page.getByRole("button",{name:"Adressen neu laden"}).click();
    await page.getByRole("alert").filter({hasText:"Berechtigung fehlt."}).waitFor();
    expect(await page.getByRole("checkbox").count()).toBe(0);
    expect(await preview.count()).toBe(0);
    expect(await body.inputValue()).toBe("Rückmeldung");
    await page.evaluate(()=>{(window as any).deny=false});
    await page.getByRole("button",{name:"Adressen neu laden"}).click();
    await first.waitFor();
    expect(await first.isChecked()).toBe(false);
    await discard();
    await other.press("Enter");
    expect(await subject.inputValue()).toBe("");
    expect(await first.isChecked()).toBe(false);
    await discard();
    await page.evaluate(()=>{(window as any).changed=true});
    await reply.press("Enter");
    await page.getByText(/Absenderadresse ist aktuell nicht auswählbar/).waitFor();
    expect(await page.getByRole("checkbox").count()).toBe(0);
    expect(await review.isDisabled()).toBe(true);
    expect(await page.evaluate(()=>(window as any).requests.length)).toBe(1);
    await discard();
    await render();
    await compose.press("Enter");
    await first.waitFor();
    await body.focus();
    await page.keyboard.press("Tab");
    expect(await subject.evaluate(el=>el===document.activeElement)).toBe(true);
    expect(await subject.getAttribute("placeholder")).toBe("Nachricht vom Verein");
    await first.press("Space");
    await body.fill("Privater Inhalt der Nachricht");
    await review.press("Enter");
    await preview.waitFor();
    expect(await preview.getByText("Nachricht vom Verein",{exact:true}).count()).toBe(1);
    expect(await page.evaluate(()=>(window as any).requests[0].subject)).toBe("Nachricht vom Verein");
    expect(await subject.inputValue()).toBe("");
    await page.evaluate(()=>{(window as any).wrongText=true});
    await review.press("Enter");
    await page.getByRole("alert").filter({hasText:"stimmt nicht"}).waitFor();
    expect(await preview.count()).toBe(0);
    expect(await body.inputValue()).toBe("Privater Inhalt der Nachricht");
    await page.evaluate(()=>{(window as any).wrongText=false;(window as any).wrongRecipients=true});
    await review.press("Enter");
    await page.getByRole("alert").filter({hasText:"Adressen neu laden"}).waitFor();
    expect(await preview.count()).toBe(0);
    expect(await review.isDisabled()).toBe(true);
    expect(await page.getByText("unexpected@example.test").count()).toBe(0);
    await page.evaluate(()=>{(window as any).wrongRecipients=false});
    await page.getByRole("button",{name:"Adressen neu laden"}).click();
    await first.waitFor();
    expect(await first.isChecked()).toBe(false);
    expect(await body.inputValue()).toBe("Privater Inhalt der Nachricht");
    await discard();
    await other.press("Enter");
    await first.waitFor();
    await first.press("Space");
    await body.fill("Antwort ohne zitierten Inhalt");
    await review.press("Enter");
    await preview.waitFor();
    expect(await preview.getByText("Re: Nachricht vom Verein",{exact:true}).count()).toBe(1);
    expect(await page.evaluate(()=>(window as any).requests.at(-1).replyToMessageId)).toBe("received-b");
    await discard();
    await render("/empty");
    await compose.click();
    await page.getByText(/Keine auswählbaren Adressen/).waitFor();
    expect(await search.count()).toBe(0);
    expect(await review.isDisabled()).toBe(true);
    expect(await page.getByRole("checkbox").count()).toBe(0);
    // Simulate stalled read-only server actions. Preserve work while
    // loading, ignore old responses even after a successful second review.
    await page.clock.install();
    await render();
    await page.evaluate(()=>{(window as any).holdAddresses=true;});
    await compose.press("Enter");
    await page.getByText(/Adressen werden geladen/).waitFor();
    await body.fill("Weiter schreiben während des Ladens");
    await page.clock.fastForward(15_100);
    await page.getByRole("alert").filter({hasText:"Adressen konnten nicht geladen"}).waitFor();
    expect(await body.inputValue()).toBe("Weiter schreiben während des Ladens");
    expect(await review.isDisabled()).toBe(true);
    await page.evaluate(()=>{(window as any).holdAddresses=false;});
    await page.getByRole("button",{name:"Adressen neu laden"}).press("Enter");
    await first.press("Space");
    await page.evaluate(()=>{(window as any).lateAddresses({ok:true,candidates:[],excludedCount:0});});
    expect(await first.isChecked()).toBe(true);
    await page.evaluate(()=>{(window as any).holdReview=true;});
    await review.press("Enter");
    await page.getByText("Nachricht wird geprüft …").waitFor();
    await page.clock.fastForward(15_100);
    await page.getByRole("alert").filter({hasText:"Entwurf bleibt erhalten"}).waitFor();
    expect(await preview.count()).toBe(0);
    await body.fill("Neue Fassung");
    await page.evaluate(()=>{(window as any).holdReview=false;});
    await review.press("Enter");
    await preview.getByText("Neue Fassung").waitFor();
    await page.evaluate(()=>{(window as any).lateReview({ok:false,message:"Verspätete Antwort"});});
    await page.clock.fastForward(100);
    expect(await preview.getByText("Neue Fassung").count()).toBe(1);
    expect(await page.getByRole("alert").count()).toBe(0);
    expect(await first.isChecked()).toBe(true);
    await page.evaluate(()=>{(window as any).deny=true;});
    await page.getByRole("button",{name:"Adressen neu laden"}).press("Enter");
    await page.getByText("Berechtigung fehlt.").waitFor();
    expect(await page.getByRole("checkbox").count()).toBe(0);
    expect(await preview.count()).toBe(0);
    expect(await review.isDisabled()).toBe(true);
    expect(await body.inputValue()).toBe("Neue Fassung");
    // A delayed permission revocation still closes the mounted record,
    // even after a timeout, successful retry and draft collapse.
    for (const operation of ["addresses","review"]) {
      await render();
      if (operation==="addresses") await page.evaluate("window.holdAddresses=true");
      await compose.press("Enter");
      if (operation==="review") {
        await first.press("Space");
        await body.fill("Geschützte Fassung");
        await page.evaluate("window.holdReview=true");
        await review.press("Enter");
        await page.getByText("Nachricht wird geprüft …").waitFor();
      } else await page.getByText(/Adressen werden geladen/).waitFor();
      await page.clock.fastForward(15_100);
      await page.getByRole("alert").waitFor();
      if (operation==="addresses") {
        await page.evaluate("window.holdAddresses=false");
        await page.getByRole("button",{name:"Adressen neu laden"}).press("Enter");
        await first.press("Space");
        await body.fill("Geschützte Fassung");
      } else await page.evaluate("window.holdReview=false");
      await review.press("Enter");
      await preview.waitFor();
      await page.getByRole("button",{name:"Entwurf einklappen"}).press("Enter");
      await page.evaluate((key)=>{
        const finish=key==="addresses"?(window as any).lateAddresses:(window as any).lateReview;
        finish({ok:false,accessDenied:true,message:"Nur serverseitig"});
      },operation);
      await page.clock.fastForward(100);
      await page.getByText(/Der Zugriff auf die Kommunikation hat sich geändert/).waitFor({timeout:2500});
      expect(await page.locator("textarea,form,input,article").count()).toBe(0);
      expect(await page.getByText(/Geschützte Fassung|Nur serverseitig|example.test/).count()).toBe(0);
    }
    await render("/reader");
    expect(await page.getByRole("button",{name:"Nachricht verfassen"}).count()).toBe(0);
    expect(errors).toEqual([]);
  } finally {await browser.close()}
},60_000);
