// @vitest-environment node
import { compile } from "tailwindcss";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";
import { expect, it } from "vitest";

type FixtureDraft = {selectedEmails:string[]; subject:string; bodyText:string; replyToMessageId?:string};
type FixtureCommand = FixtureDraft & {action:"PREVIEW"|"SEND"|"STATUS";draftId:string;attachmentIds:string[];confirmation?:string};
type FixtureWindow = Window & {
  loadCount:number;requests:FixtureDraft[];commands:FixtureCommand[];lookups:unknown[];
  fail:boolean;changed:boolean;deny:boolean;wrongText:boolean;wrongRecipients:boolean;
  holdAddresses:boolean;holdReview:boolean;
  lateAddresses:(result:{ok:boolean;candidates?:unknown[];excludedCount?:number;accessDenied?:boolean;message?:string})=>void;
  lateReview:(result:{ok:boolean;accessDenied?:boolean;message?:string})=>void;
};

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
      import {RecordDeliveryComposer} from "./RecordDeliveryComposer";
      window.commands=[];window.lookups=[];
      const recovery={
        namespace:(location.search==="?other"?"e":"f").repeat(64),
        recover:async input=>{
          window.lookups.push(structuredClone(input));
          if(window.holdRecovery) return new Promise(resolve=>{window.doneRecovery=resolve});
          if(window.badCount) return {kind:"STATUS_ONLY",total:1,accepted:2,unresolved:0,unclaimed:0};
          if(window.unknown) return {kind:"UNAVAILABLE"};
          return {kind:"STATUS_ONLY",total:input.total,accepted:input.total,unresolved:0,unclaimed:0};
        }
      };
      const documents=[
        {id:"contract",filename:"Vertrag-"+ "d".repeat(70)+".pdf",sizeBytes:1024,contentType:"application/pdf"},
        {id:"private",filename:"Nicht ausgewählt.pdf",sizeBytes:2048,contentType:"application/pdf"}
      ];
      const command=async input=>{
        window.commands.push(structuredClone(input));
        if(input.action==="PREVIEW"){
          const expiresAt=Date.now()+600_000;
          return {kind:"PREVIEW",from:"Verein <club@example.test>",expiresAt,confirmation:expiresAt+"."+"a".repeat(64),
            statusReceipt:"s1."+(Date.now()+86_400_000)+"."+"b".repeat(64),
            isReply:!!input.replyToMessageId,recipients:input.selectedEmails.slice().sort(),subject:input.subject,
            bodyText:input.bodyText.trim(),files:input.attachmentIds.map(id=>{
              const {filename,sizeBytes,contentType}=documents.find(d=>d.id===id);
              return {filename:window.changedFile?"Falsch.pdf":filename,sizeBytes,contentType};
            })};
        }
        if(input.action==="SEND" && window.held) return new Promise(resolve=>{window.finishSend=resolve});
        if(window.partial) return {kind:"STATUS_ONLY",total:2,accepted:1,unresolved:1,unclaimed:0};
        return {kind:input.action==="SEND"?"ACCEPTED":"STATUS_ONLY",total:input.selectedEmails.length,
          accepted:input.selectedEmails.length,unresolved:0,unclaimed:0};
      };
      window.requests=[]; window.loadCount=0; window.fail=false; window.changed=false;
      const all=Array.from({length:48},(_,i)=>({email:i===0?"long"+"a".repeat(60)+"@example.test":"contact"+i+"@example.test",labels:["Kontakt "+i,"Firma"]}));
      createRoot(document.getElementById("root")).render(location.pathname==="/reader"?<p>Lesemodus</p>:
        location.pathname==="/delivery"?<RecordAccessBoundary>
          <RecordDeliveryComposer command={command} recovery={recovery} documents={documents} maxRecipients={25}
            loadRecipients={async()=>({ok:true,candidates:all,excludedCount:0})}>
            <RecordReplyDraftButton messageId={"record-inbound-"+"c".repeat(64)} address="contact2@example.test" subject="Vertrag"/>
          </RecordDeliveryComposer></RecordAccessBoundary>:
        <RecordAccessBoundary><RecordMessageComposer maxRecipients={25} recordContext={location.pathname.startsWith("/compact")?{label:"Alpha Sponsor",contactsHref:"/contacts#neuer-kontakt",initiallyOpen:true}:undefined} loadRecipients={async()=>{
          window.loadCount++;
          if(window.holdAddresses) return new Promise(resolve=>{window.lateAddresses=resolve;});
          if(window.deny)return {ok:false,message:"Berechtigung fehlt."}; return {ok:true,candidates:location.pathname==="/empty"||location.pathname==="/compact-empty"?[]:window.changed?all.slice(1):all,excludedCount:2};
        }} reviewDraft={async draft=>{
          window.requests.push(draft);
          if(window.holdReview) return new Promise(resolve=>{window.lateReview=resolve;});
          if(window.fail) throw new Error("network error");
          if(window.wrongText) return {ok:true,recipients:draft.selectedEmails,subject:draft.subject,bodyText:"Anderer Text"};
          if(window.wrongRecipients) return {ok:true,recipients:["unexpected@example.test"],subject:draft.subject,bodyText:draft.bodyText};
          return {ok:true,recipients:draft.selectedEmails,subject:draft.subject.trim(),bodyText:draft.bodyText.trim()};
        }}>
          <div data-testid="record-history">Record history</div>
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
    expect(await page.evaluate(()=> (window as FixtureWindow).loadCount)).toBe(0);
    await compose.press("Enter");
    const first=page.getByRole("switch").first();
    await first.waitFor();
    expect(await page.getByRole("switch").count()).toBe(20);
    expect(await first.isChecked()).toBe(false);
    const unloadPrevented=()=>page.evaluate(()=>{
      const event=new Event("beforeunload",{cancelable:true});
      window.dispatchEvent(event);
      return event.defaultPrevented;
    });
    expect(await unloadPrevented()).toBe(false);
    expect(await first.getAttribute("role")).toBe("switch");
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
    const filtered=page.getByRole("switch");
    expect(await filtered.count()).toBe(1);
    await filtered.check();
    await subject.fill(" Vertrag ");
    await body.fill(" Beispielnachricht ");
    await search.press("Enter");
    expect(await filtered.evaluate(el=>el===document.activeElement)).toBe(true);
    expect(await page.evaluate(()=>(window as FixtureWindow).requests.length)).toBe(0);
    await search.fill("nobody@example.test");
    await search.press("Enter");
    expect(await search.evaluate(el=>el===document.activeElement)).toBe(true);
    expect(await page.evaluate(()=>(window as FixtureWindow).requests.length)).toBe(0);
    await page.getByText("Keine passenden Adressen").waitFor();
    await page.getByText("2 ausserhalb dieser Seite ausgewählt").waitFor();
    await page.getByRole("button",{name:"Suche löschen"}).press("Enter");
    expect(await search.evaluate(el=>el===document.activeElement)).toBe(true);
    expect(await search.inputValue()).toBe("");
    const recipients=page.getByRole("list",{name:"Bekannte Empfänger"});
    await recipients.evaluate(el=>el.scrollTop=el.scrollHeight);
    await page.getByRole("button",{name:"Weiter",exact:true}).press("Enter");
    await page.getByText("2 ausserhalb dieser Seite ausgewählt").waitFor();
    await page.waitForFunction(()=>document.activeElement===document.querySelector('input[role="switch"]'));
    expect(await recipients.evaluate(el=>el.scrollTop)).toBe(0);
    await review.click();
    const preview=page.getByRole("region",{name:"Geprüfte Nachricht"});
    await preview.waitFor();
    await page.waitForFunction(()=>document.activeElement===document.querySelector('[aria-label="Geprüfte Nachricht"]'));
    expect(await preview.getByText("Vertrag",{exact:true}).count()).toBe(1);
    expect(await preview.getByText("Beispielnachricht",{exact:true}).count()).toBe(1);
    expect(await page.evaluate(()=>(window as FixtureWindow).requests[0].selectedEmails)).toEqual(["long"+"a".repeat(60)+"@example.test","contact40@example.test"]);
    for(const width of [320,390,768,1180,1600,2560,3440,5120]){
      await page.setViewportSize({width,height:900});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
      expect((await review.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      const label=page.getByRole("switch").first().locator("..");
      expect((await label.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      if(width===320||width===1180){
        mkdirSync("test-results/sce-list-selection",{recursive:true});
        await page.screenshot({path:`test-results/sce-list-selection/record-message-composer-${width}.png`,fullPage:true});
      }
    }
    await preview.getByRole("button",{name:"Text bearbeiten"}).press("Enter");
    expect(await body.evaluate(el=>el===document.activeElement)).toBe(true);
    expect(await body.inputValue()).toBe(" Beispielnachricht ");
    expect(await page.evaluate(()=>(window as FixtureWindow).requests.length)).toBe(1);
    // Canonical native switch keeps a visible focus-within row outline even when
    // forced-colors removes decorative box shadows.
    await page.emulateMedia({forcedColors:"active",reducedMotion:"reduce"});
    const currentSwitch=page.getByRole("switch").first();
    await currentSwitch.focus();
    const outline=await currentSwitch.locator("..").evaluate(el=>({style:getComputedStyle(el).outlineStyle,width:parseFloat(getComputedStyle(el).outlineWidth)}));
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
    await page.evaluate(()=>{document.body.style.zoom="1";(window as FixtureWindow).fail=true;});
    await body.fill("Änderung bleibt erhalten");
    expect(await page.getByText("Entwurf geprüft · nicht gesendet").count()).toBe(0);
    await review.press("Enter");
    await page.getByRole("alert").filter({hasText:"Entwurf bleibt erhalten"}).waitFor();
    expect(await body.inputValue()).toBe("Änderung bleibt erhalten");
    await page.getByRole("button",{name:"Entwurf einklappen"}).click();
    await compose.click();
    expect(await body.inputValue()).toBe("Änderung bleibt erhalten");
    await page.evaluate(()=>{(window as FixtureWindow).fail=false;(window as FixtureWindow).changed=true});
    await page.getByRole("button",{name:"Adressen neu laden"}).click();
    await page.getByText("1 von max. 25 ausgewählt").waitFor();
    await review.click();
    await page.getByText("Entwurf geprüft · nicht gesendet").waitFor();
    expect(await page.evaluate(()=>(window as FixtureWindow).requests.at(-1)!.selectedEmails)).toEqual(["contact40@example.test"]);
    await page.getByText("Ausgewählte Adressen anzeigen",{exact:true}).click();
    await page.getByRole("button",{name:"contact40@example.test aus Auswahl entfernen"}).click();
    expect(await review.isDisabled()).toBe(true);
    expect(await search.evaluate(el=>el===document.activeElement)).toBe(true);
    // Explicit 25-address safety cap: selected addresses remain removable.
    for(let i=0;i<20;i++) await page.getByRole("switch").nth(i).check();
    await page.getByRole("button",{name:"Weiter",exact:true}).click();
    for(let i=0;i<5;i++) await page.getByRole("switch").nth(i).check();
    expect(await page.getByRole("switch").nth(5).isDisabled()).toBe(true);
    expect(await page.getByRole("switch").nth(0).isEnabled()).toBe(true);
    await page.getByRole("switch").nth(0).uncheck();
    expect(await page.getByRole("switch").nth(5).isEnabled()).toBe(true);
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
    expect(await page.getByRole("switch").count()).toBe(1);
    expect(await first.isChecked()).toBe(false);
    expect(await search.count()).toBe(0);
    await body.fill("Rückmeldung");
    expect(await review.isDisabled()).toBe(true);
    await first.press("Space");
    await review.press("Enter");
    await preview.waitFor();
    expect(await page.evaluate(()=>(window as FixtureWindow).requests)).toEqual([{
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
      expect(await page.getByRole("switch",{checked:true}).count()).toBe(0);
      expect(await unloadPrevented()).toBe(false);
    };
    await page.evaluate(()=>{(window as FixtureWindow).deny=true});
    await page.getByRole("button",{name:"Adressen neu laden"}).click();
    await page.getByRole("alert").filter({hasText:"Berechtigung fehlt."}).waitFor();
    expect(await page.getByRole("switch").count()).toBe(0);
    expect(await preview.count()).toBe(0);
    expect(await body.inputValue()).toBe("Rückmeldung");
    await page.evaluate(()=>{(window as FixtureWindow).deny=false});
    await page.getByRole("button",{name:"Adressen neu laden"}).click();
    await first.waitFor();
    expect(await first.isChecked()).toBe(false);
    await discard();
    await other.press("Enter");
    expect(await subject.inputValue()).toBe("");
    expect(await first.isChecked()).toBe(false);
    await discard();
    await page.evaluate(()=>{(window as FixtureWindow).changed=true});
    await reply.press("Enter");
    await page.getByText(/Absenderadresse ist aktuell nicht auswählbar/).waitFor();
    expect(await page.getByRole("switch").count()).toBe(0);
    expect(await review.isDisabled()).toBe(true);
    expect(await page.evaluate(()=>(window as FixtureWindow).requests.length)).toBe(1);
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
    expect(await page.evaluate(()=>(window as FixtureWindow).requests[0].subject)).toBe("Nachricht vom Verein");
    expect(await subject.inputValue()).toBe("");
    await page.evaluate(()=>{(window as FixtureWindow).wrongText=true});
    await review.press("Enter");
    await page.getByRole("alert").filter({hasText:"stimmt nicht"}).waitFor();
    expect(await preview.count()).toBe(0);
    expect(await body.inputValue()).toBe("Privater Inhalt der Nachricht");
    await page.evaluate(()=>{(window as FixtureWindow).wrongText=false;(window as FixtureWindow).wrongRecipients=true});
    await review.press("Enter");
    await page.getByRole("alert").filter({hasText:"Adressen neu laden"}).waitFor();
    expect(await preview.count()).toBe(0);
    expect(await review.isDisabled()).toBe(true);
    expect(await page.getByText("unexpected@example.test").count()).toBe(0);
    await page.evaluate(()=>{(window as FixtureWindow).wrongRecipients=false});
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
    expect(await page.evaluate(()=>(window as FixtureWindow).requests.at(-1)!.replyToMessageId)).toBe("received-b");
    await discard();
    await render("/empty");
    await compose.click();
    await page.getByText(/Keine auswählbaren Adressen/).waitFor();
    expect(await search.count()).toBe(0);
    expect(await review.isDisabled()).toBe(true);
    expect(await page.getByRole("switch").count()).toBe(0);
    // Simulate stalled read-only server actions. Preserve work while
    // loading, ignore old responses even after a successful second review.
    await page.clock.install();
    await render();
    await page.evaluate(()=>{(window as FixtureWindow).holdAddresses=true;});
    await compose.press("Enter");
    await page.getByText(/Adressen werden geladen/).waitFor();
    await body.fill("Weiter schreiben während des Ladens");
    await page.clock.fastForward(15_100);
    await page.getByRole("alert").filter({hasText:"Adressen konnten nicht geladen"}).waitFor();
    expect(await body.inputValue()).toBe("Weiter schreiben während des Ladens");
    expect(await review.isDisabled()).toBe(true);
    await page.evaluate(()=>{(window as FixtureWindow).holdAddresses=false;});
    await page.getByRole("button",{name:"Adressen neu laden"}).press("Enter");
    await first.press("Space");
    await page.evaluate(()=>{(window as FixtureWindow).lateAddresses({ok:true,candidates:[],excludedCount:0});});
    expect(await first.isChecked()).toBe(true);
    await page.evaluate(()=>{(window as FixtureWindow).holdReview=true;});
    await review.press("Enter");
    await page.getByText("Nachricht wird geprüft …").waitFor();
    await page.clock.fastForward(15_100);
    await page.getByRole("alert").filter({hasText:"Entwurf bleibt erhalten"}).waitFor();
    expect(await preview.count()).toBe(0);
    await body.fill("Neue Fassung");
    await page.evaluate(()=>{(window as FixtureWindow).holdReview=false;});
    await review.press("Enter");
    await preview.getByText("Neue Fassung").waitFor();
    await page.evaluate(()=>{(window as FixtureWindow).lateReview({ok:false,message:"Verspätete Antwort"});});
    await page.clock.fastForward(100);
    expect(await preview.getByText("Neue Fassung").count()).toBe(1);
    expect(await page.getByRole("alert").count()).toBe(0);
    expect(await first.isChecked()).toBe(true);
    await page.evaluate(()=>{(window as FixtureWindow).deny=true;});
    await page.getByRole("button",{name:"Adressen neu laden"}).press("Enter");
    await page.getByText("Berechtigung fehlt.").waitFor();
    expect(await page.getByRole("switch").count()).toBe(0);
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
        const finish=key==="addresses"?(window as FixtureWindow).lateAddresses:(window as FixtureWindow).lateReview;
        finish({ok:false,accessDenied:true,message:"Nur serverseitig"});
      },operation);
      await page.clock.fastForward(100);
      await page.getByText(/Der Zugriff auf die Kommunikation hat sich geändert/).waitFor({timeout:2500});
      expect(await page.locator("textarea,form,input,article").count()).toBe(0);
      expect(await page.getByText(/Geschützte Fassung|Nur serverseitig|example.test/).count()).toBe(0);
    }
    // The optional record command is injected only here. No endpoint,
    // cookies, provider SDK or actual delivery. The normal profile stays preview-only.
    await render("/delivery");
    await compose.press("Enter");
    await first.press("Space");
    await page.getByRole("switch").nth(1).press("Space");
    await body.fill("Vertrag prüfen " + "x".repeat(180));
    const documentBox=page.getByRole("switch",{name:/Vertrag-/});
    expect(await documentBox.isChecked()).toBe(false);
    await documentBox.press("Space");
    const signed=page.getByRole("region",{name:"Versand prüfen"});
    const send=page.getByRole("button",{name:"Nachricht jetzt senden"});
    const edit=page.getByRole("button",{name:"Zurück zum Entwurf"});
    const inspect=page.getByRole("button",{name:"Nur Status prüfen"});
    const commands=()=>page.evaluate(()=>(window as FixtureWindow).commands);
    await page.evaluate("window.changedFile=true");
    await review.press("Enter");
    await page.getByRole("alert").filter({hasText:"Anhänge erneut prüfen"}).waitFor();
    expect(await signed.count()).toBe(0);
    expect(await send.count()).toBe(0);
    await page.evaluate("window.changedFile=false");
    await page.getByRole("button",{name:"Adressen neu laden"}).press("Enter");
    await first.press("Space");
    await page.getByRole("switch").nth(1).press("Space");
    await review.press("Enter");
    await signed.waitFor();
    expect(await signed.evaluate(el=>el===document.activeElement)).toBe(true);
    expect(await page.getByText(/Nicht ausgewählt.pdf/).count()).toBe(0);
    expect(await signed.getByText(/Einzelversand an 2 Adressen/).count()).toBe(1);
    expect(await signed.getByText(/club@example.test/).count()).toBe(1);
    expect(await signed.getByText(/Vertrag-/).count()).toBe(1);
    expect(await signed.innerText()).not.toContain("a".repeat(64));
    expect(await page.getByRole("button",{name:/Antwort vorbereiten/}).isDisabled()).toBe(true);
    for(const width of [320,390,768,1180,1600,2560,3440,5120]){
      await page.setViewportSize({width,height:900});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
      expect(await send.evaluate(el=>el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
      if(width===320 || width===1180) await signed.screenshot({path:"test-results/sce-list-selection/record-delivery-"+width+".png"});
    }
    await page.setViewportSize({width:320,height:900});
    await page.clock.fastForward(600_001);
    await page.getByText(/Bestätigung ist abgelaufen/).waitFor();
    expect(await send.isDisabled()).toBe(true);
    await edit.press("Enter");
    expect(await documentBox.isChecked()).toBe(true);
    await body.fill("Zweite Fassung");
    await review.press("Enter");
    await signed.getByText("Zweite Fassung").waitFor();
    const lastPreview=(await commands()).at(-1);
    expect(lastPreview!.draftId).not.toBe((await commands()).at(-2)!.draftId);
    expect(lastPreview!.attachmentIds).toEqual(["contract"]);
    expect((await commands()).map(c=>c.action)).toEqual(["PREVIEW","PREVIEW","PREVIEW"]);
    await page.evaluate("window.held=true");
    await send.evaluate(el=>{(el as HTMLElement).click();(el as HTMLElement).click()});
    await signed.getByText("Versand läuft …").waitFor();
    await page.getByRole("button",{name:"Entwurf einklappen"}).press("Enter");
    await compose.press("Enter");
    expect(await inspect.isDisabled()).toBe(true);
    await page.clock.fastForward(15_100);
    await signed.getByText(/Versandstatus offen/).waitFor();
    expect(await edit.count()).toBe(0);
    expect(await send.count()).toBe(0);
    await page.evaluate("window.partial=true");
    await inspect.press("Enter");
    await signed.getByText(/1 von 2 angenommen/).waitFor();
    await page.evaluate('window.finishSend({kind:"ACCEPTED",total:2,accepted:2,unresolved:0,unclaimed:0})');
    await page.clock.fastForward(100);
    expect(await signed.getByText(/1 von 2 angenommen/).count()).toBe(1);
    await page.evaluate("window.partial=false");
    await inspect.press("Enter");
    await signed.getByText(/Zustellung ist noch nicht bestätigt/).waitFor();
    const requests=(await commands()).slice(3);
    expect(requests).toEqual([
      {...lastPreview,action:"SEND",confirmation:expect.stringMatching(/^\d{13}\.[a-f0-9]{64}$/)},
      {...lastPreview,action:"STATUS"},{...lastPreview,action:"STATUS"},
    ]);
    await signed.getByRole("button",{name:"Fertig"}).press("Enter");
    expect(await body.inputValue()).toBe("");
    expect(await documentBox.isChecked()).toBe(false);
    expect(await first.isChecked()).toBe(false);
    await page.getByRole("button",{name:/Antwort vorbereiten/}).press("Enter");
    await first.press("Space");
    await body.fill("Nur an die Absenderadresse");
    await review.press("Enter");
    await page.evaluate("window.held=false");
    await signed.getByRole("button",{name:"Antwort jetzt senden"}).press("Enter");
    await signed.getByText(/Zustellung ist noch nicht bestätigt/).waitFor();
    expect((await commands()).at(-1)).toMatchObject({action:"SEND",replyToMessageId:"record-inbound-"+"c".repeat(64),
      selectedEmails:["contact2@example.test"],attachmentIds:[]});
    expect(await send.count()).toBe(0);
    await signed.getByRole("button",{name:"Fertig"}).press("Enter");
    await body.waitFor();
    // Real tab storage, mocked interrupted send. No message content, address,
    // attachment metadata or dispatch proof may survive a fresh navigation.
    const key="sce.record.pending.v1."+"f".repeat(64);
    const stored=()=>page.evaluate(k=>sessionStorage.getItem(k),key);
    const restored=page.getByRole("region",{name:"Offener Versand"});
    const lookups=()=>page.evaluate(()=>(window as FixtureWindow).lookups);
    await render("/delivery");
    await compose.press("Enter");
    await first.press("Space");
    await documentBox.press("Space");
    await body.fill("Nur in diesem Entwurf");
    await review.press("Enter");
    await signed.waitFor();
    expect(await stored()).toBeNull();
    await page.evaluate("window.held=true");
    await send.press("Enter");
    await signed.getByText("Versand läuft …").waitFor();
    const persisted=await stored();
    if(!persisted)throw Error("Receipt missing");
    const handle=JSON.parse(persisted);
    expect(handle).toEqual({draftId:(await commands()).at(-1)!.draftId,total:1,
      statusReceipt:expect.stringMatching(/^s1\.\d{13}\.b{64}$/)});
    expect(await page.evaluate(()=>[sessionStorage.length,localStorage.length])).toEqual([1,0]);
    await render("/delivery?other");
    await compose.waitFor();
    expect(await restored.count()).toBe(0);
    expect(await lookups()).toEqual([]);
    await render("/delivery");
    await restored.waitFor();
    expect(await restored.innerText()).not.toMatch(/Entwurf|Vertrag|@|\.pdf/);
    expect(await compose.count()).toBe(0);
    expect(await send.count()).toBe(0);
    expect(await lookups()).toEqual([]);
    for(const width of [320,390,768,1180,1600,2560,3440,5120]) {
      await page.setViewportSize({width,height:900});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
      if(width===320)await restored.screenshot({path:"test-results/sce-list-selection/record-restore-320.png"});
    }
    await page.setViewportSize({width:320,height:900});
    await page.evaluate("window.holdRecovery=true");
    await inspect.evaluate(el=>{(el as HTMLElement).click();(el as HTMLElement).click()});
    expect(await lookups()).toEqual([handle]);
    await page.clock.fastForward(15_100);
    await restored.getByText(/Keine Bestätigung/).waitFor();
    await page.evaluate("window.holdRecovery=false;window.badCount=true");
    await inspect.press("Enter");
    expect(await stored()).toBe(persisted);
    expect(await restored.getByRole("button",{name:"Fertig"}).count()).toBe(0);
    await page.evaluate("window.badCount=false");
    await inspect.press("Enter");
    await restored.getByText(/Zustellung ist noch nicht bestätigt/).waitFor();
    expect(await lookups()).toEqual([handle,handle,handle]);
    expect(await commands()).toEqual([]);
    await restored.getByRole("button",{name:"Fertig"}).press("Enter");
    await compose.waitFor();
    expect(await stored()).toBeNull();

    // Tampered data is never echoed, submitted or silently discarded.
    await page.evaluate(k=>sessionStorage.setItem(k,JSON.stringify({action:"SEND",bodyText:"do-not-show"})),key);
    await render("/delivery");
    await restored.getByText(/nicht mehr verfügbar/).waitFor();
    expect(await inspect.count()).toBe(0);
    expect(await restored.innerText()).not.toContain("do-not-show");
    await restored.getByRole("button",{name:"Hinweis ausblenden"}).press("Enter");
    await restored.getByRole("button",{name:"Abbrechen"}).press("Enter");
    expect(await stored()).not.toBeNull();
    await restored.getByRole("button",{name:"Hinweis ausblenden"}).press("Enter");
    await restored.getByRole("button",{name:"Hinweis in diesem Tab entfernen"}).press("Enter");
    await compose.waitFor();
    expect(await lookups()).toEqual([]);
    expect(await commands()).toEqual([]);
    await page.evaluate(k=>sessionStorage.setItem(k,JSON.stringify({draftId:"0".repeat(36),total:1,
      statusReceipt:"s1."+(Date.now()+1000)+"."+"c".repeat(64)})),key);
    await render("/delivery");
    await restored.waitFor();
    await page.clock.fastForward(2000);
    await restored.getByText(/nicht mehr verfügbar/).waitFor();
    expect(await inspect.count()).toBe(0);
    expect(await lookups()).toEqual([]);
    await page.evaluate(k=>sessionStorage.removeItem(k),key);

    // If saving the receipt fails there must be no command after preview.
    await render("/delivery");
    await compose.press("Enter");
    await first.press("Space");
    await body.fill("Kein Speicher");
    await review.press("Enter");
    await signed.waitFor();
    await page.evaluate(()=>{Storage.prototype.setItem=()=>{throw Error("disabled")}});
    await send.press("Enter");
    await signed.getByRole("alert").waitFor();
    expect(await send.isDisabled()).toBe(true);
    expect((await commands()).map(c=>c.action)).toEqual(["PREVIEW"]);
    expect(await stored()).toBeNull();

    // An explicit late denial must also close a status-only result.
    await render("/delivery");
    await compose.press("Enter");
    await first.press("Space");
    await body.fill("Rechte geändert");
    await review.press("Enter");
    await page.evaluate("window.held=true");
    await send.press("Enter");
    await signed.getByText("Versand läuft …").waitFor();
    expect(await signed.getByRole("status").evaluate(el=>el===document.activeElement)).toBe(true);
    await page.clock.fastForward(15_100);
    await inspect.press("Enter");
    await signed.getByText(/Zustellung ist noch nicht bestätigt/).waitFor();
    await page.evaluate('window.finishSend({kind:"REJECTED",accessDenied:true})');
    await page.getByRole("alert").filter({hasText:"Zugriff auf die Kommunikation"}).waitFor();
    expect(await signed.count()).toBe(0);
    expect(await page.getByText("Rechte geändert").count()).toBe(0);
    expect(await unloadPrevented()).toBe(false);
    await render("/reader");
    expect(await page.getByRole("button",{name:"Nachricht verfassen"}).count()).toBe(0);
    // Sponsor-focused presentation uses the existing scope resolver and reviewer.
    await render("/compact");
    const pickerTrigger=page.getByRole("button",{name:"Empfänger",exact:true});
    await pickerTrigger.waitFor();
    await pickerTrigger.click();
    const picker=page.getByTestId("sponsor-record-recipient-picker");
    await picker.getByRole("heading",{name:"Kontakte von Alpha Sponsor"}).waitFor();
    const pickerSearch=picker.getByRole("searchbox");
    await pickerSearch.fill("contact2@");
    await picker.getByRole("switch").check();
    await pickerSearch.fill("contact3@");
    await picker.getByRole("switch").check();
    await picker.getByRole("button",{name:"Fertig"}).click();
    expect(await page.getByRole("button",{name:"contact2@example.test aus Auswahl entfernen"}).count()).toBe(1);
    await body.fill("Sponsor-specific review");
    await subject.fill("Vertrag");
    await review.click();
    await page.getByRole("region",{name:"Geprüfte Nachricht"}).waitFor();
    expect((await page.evaluate(()=>(window as FixtureWindow).requests)).at(-1)).toMatchObject({selectedEmails:["contact2@example.test","contact3@example.test"],subject:"Vertrag"});
    for(const width of [320,390,1440]) {
      await page.setViewportSize({width,height:900});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
    }
    expect(await page.getByTestId("record-history").evaluate(el=>!!(el.compareDocumentPosition(document.querySelector('[data-testid="sponsor-record-composer"]')!) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
    await page.getByRole("button",{name:"Entwurf verwerfen",exact:true}).click();
    await page.getByRole("button",{name:"Entwurf endgültig verwerfen"}).click();
    await page.getByRole("button",{name:"Antwort vorbereiten für contact2@example.test"}).click();
    await picker.getByRole("switch").waitFor();
    expect(await picker.getByRole("switch").count()).toBe(1);
    await picker.getByRole("switch").check();
    await body.fill("Antworttext");
    await page.getByRole("button",{name:"Neue Konversation",exact:true}).click();
    await pickerSearch.fill("contact3@");
    await picker.getByRole("switch").check();
    await picker.getByRole("button",{name:"Fertig"}).click();
    await review.click();
    await page.getByRole("region",{name:"Geprüfte Nachricht"}).waitFor();
    const last=(await page.evaluate(()=>(window as FixtureWindow).requests)).at(-1);
    expect(last).toMatchObject({selectedEmails:["contact2@example.test","contact3@example.test"],bodyText:"Antworttext"});
    expect(last!.replyToMessageId).toBeUndefined();
    await render("/compact-empty");
    await page.getByRole("link",{name:"Kontakt hinzufügen"}).waitFor();
    expect(await page.getByRole("link",{name:"Kontakt hinzufügen"}).getAttribute("href")).toBe("/contacts#neuer-kontakt");
    expect(errors).toEqual([]);
  } finally {await browser.close()}
},90_000);
