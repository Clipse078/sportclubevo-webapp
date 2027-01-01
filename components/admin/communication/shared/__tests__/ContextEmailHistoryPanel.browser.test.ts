// @vitest-environment node
import { compile } from "tailwindcss";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";
import { expect, it } from "vitest";

const executablePath = process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest = it.skipIf(process.env.GITHUB_WORKFLOW !== "SCE Design System governance" && !existsSync(executablePath));
const folder = resolve("components/admin/communication/shared");
const widths = [320, 390, 768, 1180, 1600, 2560, 3440, 5120];

browserTest("shared contextual email workspace: long history, attachments, keyboard and all target widths", async () => {
  const base = ["theme","preflight","utilities"].map(part=>readFileSync(resolve("node_modules/tailwindcss",part+".css"),"utf8")).join("\n");
  const compiler = await compile(base);
  const sources = [
    resolve("components/ui/SceToolbarSelect.tsx"), resolve(folder,"RecordTimelineView.tsx"), resolve(folder,"RecordMessageComposer.tsx"), resolve(folder,"ContextEmailHistoryPanel.tsx"), resolve(folder,"CommunicationMessageCard.tsx"),
    resolve(folder,"CommunicationContentSurface.tsx"), resolve("components/admin/communication/attachments/CommunicationAttachmentList.tsx"),
    resolve("lib/shell/sce-surface-system.ts"), resolve("lib/design-system/sce-density-border-micro-ux.ts"),
  ].map(path=>readFileSync(path,"utf8")).join(" ");
  const css = compiler.build(sources.split(/[\s"'<>\x60]+/));
  const bundle = await build({
    alias: {"@":resolve(".")}, bundle:true, write:false, platform:"browser", jsx:"automatic",
    define:{"process.env.NODE_ENV":'"production"'},
    stdin:{loader:"tsx",resolveDir:folder,contents:`
      import {useState} from "react";
      import {createRoot} from "react-dom/client";
      import {RecordMessageComposer} from "./RecordMessageComposer";
      import {ContextEmailHistoryPanel} from "./ContextEmailHistoryPanel";
      const rows = Array.from({length:20}, (_,i)=>({id:"thread-"+i,subject:i?"Anfrage "+i:"LangesThema".repeat(16),
        status:i?"OPEN":"RESOLVED",mailboxOrganization:i?"INBOX":"ARCHIVED",lastMessageAt:"2026-12-23T12:00:00Z",
        latestMessage:{direction:i%2?"OUTBOUND":"INBOUND",fromAddress:"kontakt-"+"x".repeat(75)+"@example.com",fromDisplayName:"Beispiel Kontakt",status:i%2?"SENT":"RECEIVED",toAddresses:["partner@example.com"],attachmentCount:i?0:2}}));
      const message = {id:"m1",direction:"INBOUND",status:"RECEIVED",fromAddress:"kontakt-"+"x".repeat(75)+"@example.com",
        toAddresses:["club-"+"a".repeat(65)+"@example.com"],bodyText:"LangerInhalt".repeat(85),bodyHtmlSanitized:null,
        receivedAt:"2026-12-23T12:00:00Z",sentAt:null,deliveryError:null,attachments:[{id:"attach",filename:"vertrag-"+"x".repeat(120)+".pdf",contentType:"application/pdf",sizeBytes:25000,downloadAvailable:true,previewAvailable:true}]};
      window.checks=[];
      const checkMessages=(...args)=>new Promise(resolve=>{
        window.checks.push(args);
        window.finishCheck=resolve;
      });
      window.updates=0;
      function Fixture(){
        const [mode,setMode]=useState("list");
        const [fresh,setFresh]=useState(false);
        const [automatic,setAutomatic]=useState(false);
        const [extra,setExtra]=useState(false);
        const [confirmed,setConfirmed]=useState(false);
        window.automatic=()=>setAutomatic(true);
        window.refreshFixture=()=>{window.updates++;if(automatic&&extra)setConfirmed(true);else if(automatic)setExtra(true);else setFresh(true)};
        return <main className="sce-premium-workspace"><div style={{display:"flex",flexWrap:"wrap",gap:8}}>{["list","thread","record","manager","dense","denied","unavailable","empty"].map(m=><button key={m} onClick={()=>setMode(m)}>{m}</button>)}</div>
          <ContextEmailHistoryPanel baseHref="/dashboard/sponsoring/synthetic" state={mode==="denied"?"denied":mode==="unavailable"?"unavailable":"ready"}
            checkMessages={automatic && mode==="manager" ? checkMessages : undefined}
            composer={mode==="manager"?timeline=><RecordMessageComposer maxRecipients={25}
              loadRecipients={async source=>window.denyLoad?{ok:false,accessDenied:true,message:"Kein Zugriff"}:({ok:true,candidates:source!=="record-inbound-"+"a".repeat(64)?[]:[{email:message.fromAddress,labels:["Firma","Rechnungen"]}],excludedCount:0})}
              reviewDraft={async draft=>window.denyReview?{ok:false,accessDenied:true,message:"Kein Zugriff"}:({ok:true,...draft,recipients:draft.selectedEmails})}>{timeline}</RecordMessageComposer>:undefined}
            recordHistory={mode==="dense"?{messages:Array.from({length:20},(_,i)=>({...message,id:"r"+i,bodyText:"Eintrag "+(i+1),attachments:[],
              direction:i===0?"OUTBOUND":"INBOUND",
              toAddresses:i===0?["group-a@example.invalid","group-b@example.invalid"]:null,
              fromAddress:i===1?"[Antwortadresse]":i%2?message.fromAddress.toUpperCase():message.fromAddress})),beforeMessageId:null,invalidCursor:false}:mode==="manager"||mode==="record"?{messages:[{...message,id:"native-out",direction:"OUTBOUND",status:confirmed?"SENT":"QUEUED",createdAt:"2026-12-23T12:00:00Z",receivedAt:null,bodyText:"Direkte Nachricht",attachments:[{id:"pending",filename:"Vereinbarung.pdf",contentType:"application/pdf",sizeBytes:8072,downloadAvailable:false,previewAvailable:false,unavailableReason:confirmed?"Anhang gesperrt":"Sicherheitsprüfung ausstehend"}]},{...message,id:"record-inbound-"+"a".repeat(64),toAddresses:null,subject:"Re: Vereinbarung",bodyText:"Vielen Dank. Ist der Entwurf so in Ordnung?",attachments:[{id:"metadata:m1:0",filename:"Eingang-"+"lang".repeat(40)+".pdf",contentType:"application/octet-stream",sizeBytes:null,downloadAvailable:false,previewAvailable:false,unavailableReason:"Datei noch nicht importiert"}]},...(fresh?[{...message,id:"new-message",subject:"Aktualisierte Antwort",attachments:[]}]:[]),...(extra?[{...message,id:"second",subject:"Antwort aus dem Verlauf",attachments:[]}]:[])],beforeMessageId:"older-native",invalidCursor:false}:undefined}
            items={mode==="manager"&&automatic?[rows[1]]:mode==="empty"||mode==="manager"?[]:rows} nextCursor={mode==="list"?"next":null}
            thread={mode==="thread"?{id:"thread-0",subject:"LangesThema".repeat(16),status:"OPEN",messages:[message],beforeMessageId:"earlier"}:null}/>
        </main>;
      }
      createRoot(document.getElementById("root")).render(<Fixture/>);
    `},
    plugins:[{name:"fixture-next",setup(builder){
      builder.onResolve({filter:/^next\/navigation$/},()=>({path:"router",namespace:"fixture-router"}));
      builder.onLoad({filter:/.*/,namespace:"fixture-router"},()=>({contents:"const router={refresh:()=>window.refreshFixture()};export const useRouter=()=>router;"}));
      builder.onResolve({filter:/^next\/(link|image)$/}, args=>({path:args.path,namespace:"fixture"}));
      builder.onLoad({filter:/.*/,namespace:"fixture"},args=>({loader:"jsx",resolveDir:folder,contents:args.path==="next/link"?'import React from "react"; export default function Link({children,...props}){return <a {...props}>{children}</a>}':'export default ()=>null'}));
    }}],
  });
  const browser=await chromium.launch({executablePath});
  try{
    const page=await browser.newPage({hasTouch:true,locale:"de-CH",reducedMotion:"reduce"});
    page.setDefaultTimeout(5000);
    const failures:string[]=[];
    page.on("pageerror", e=>failures.push(e.message));
    await page.route("**/*", route=>{failures.push(route.request().url());return route.abort()});
    await page.setContent('<!doctype html><html lang="de"><body data-sce-theme="white"><div id="root"></div></body></html>');
    await page.addStyleTag({content:css+"\n"+readFileSync("app/warm-layout.css","utf8")+"\n"+readFileSync("app/status-colors.css","utf8")+"\n:root{--foreground:#18304a;--text-2:#52606f;--muted:#52606f;--sce-primary:#925024;--surface:#fff;--surface-2:#f5f7fa;--border:#d3d8df;--sce-surface-standard:#fff;--sce-surface-border:#d3d8df}body{padding:12px;color:var(--foreground)}#root{max-width:1200px;margin:auto}"});
    await page.addScriptTag({content:bundle.outputFiles[0]!.text});
    await page.getByRole("heading",{name:"Kommunikation"}).waitFor();
    const header=page.locator(".sce-premium-section-header");
    for(const width of widths){
      await page.setViewportSize({width,height:900});
      await page.getByRole("button",{name:"list",exact:true}).click();
      expect(await page.evaluate(()=>document.documentElement.scrollWidth), "list "+width).toBeLessThanOrEqual(width+1);
      expect(await page.getByRole("list",{name:"Verknüpfte Konversationen"}).getByRole("listitem").count()).toBe(20);
      const row=page.getByRole("list",{name:"Verknüpfte Konversationen"}).getByRole("link").first();
      expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      expect(await row.getAttribute("href")).toContain("communicationThread=thread-0");
      expect(await page.getByText("Ausgehend · An: partner@example.com").count()).toBe(10);
      await page.getByRole("button",{name:"thread",exact:true}).click();
      await page.getByRole("article",{name:"Eingehende Nachricht"}).waitFor();
      expect(await page.evaluate(()=>document.documentElement.scrollWidth), "thread "+width).toBeLessThanOrEqual(width+1);
      expect((await page.getByRole("link",{name:"Herunterladen"}).boundingBox())!.height).toBeGreaterThanOrEqual(44);
      expect(await page.getByRole("link",{name:"Herunterladen"}).getAttribute("href")).toBe("/api/communication/attachments/attach/download");
      await page.getByRole("button",{name:"dense",exact:true}).click();
      expect(await page.getByRole("combobox",{name:"Verlauf nach Adresse filtern"}).count()).toBe(0);
      const jump=page.getByRole("button",{name:"Zur letzten Nachricht"});
      await jump.press("Enter");
      expect(await page.getByText("Eintrag 20",{exact:true}).evaluate(el=>document.activeElement?.contains(el))).toBe(true);
      await page.getByRole("button",{name:"Mit Anhang"}).click();
      await page.getByText(/Keine Treffer auf dieser Seite/).waitFor();
      expect(await jump.count()).toBe(0);
      await page.getByRole("button",{name:"Alle",exact:true}).press("Space");
      await page.getByText("20 von 20 auf dieser Seite",{exact:false}).waitFor();
      await page.getByRole("button",{name:"record",exact:true}).click();
      await page.getByRole("heading",{name:"Nachrichten auf diesem Profil"}).waitFor();
      expect(await page.evaluate(()=>document.documentElement.scrollWidth), "record "+width).toBeLessThanOrEqual(width+1);
      const filters=page.getByRole("group",{name:"Nachrichten dieser Seite filtern"});
      const address=page.getByRole("combobox",{name:"Verlauf nach Adresse filtern"});
      expect(await address.locator("option").count()).toBe(3);
      expect((await address.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      const total=filters.getByRole("button",{name:"Alle",exact:true}).locator('span[aria-hidden="true"]');
      expect(await total.textContent()).toBe("2");
      await address.selectOption("kontakt-"+"x".repeat(75)+"@example.com");
      expect(await page.getByRole("article",{name:"Ausgehende Nachricht"}).count()).toBe(0);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth),"address "+width).toBeLessThanOrEqual(width+1);
      expect(page.url()).not.toContain("kontakt-");
      expect(await total.textContent()).toBe("1");
      const describedCount=await filters.getByRole("button",{name:"Alle",exact:true}).evaluate(button=>{
        const id=button.getAttribute("aria-describedby");
        return id ? document.getElementById(id)?.textContent : null;
      });
      expect(describedCount).toBe("1 Nachricht");
      expect(await filters.getByRole("button",{name:"Ausgang"}).locator('span[aria-hidden="true"]').textContent()).toBe("0");
      await filters.getByRole("button",{name:"Ausgang"}).press("Enter");
      expect(await page.getByRole("article").count()).toBe(0);
      await page.getByRole("button",{name:"Filter zurücksetzen"}).press("Enter");
      expect(await address.inputValue()).toBe("");
      expect(await total.textContent()).toBe("2");
      expect(await address.evaluate(el=>el===document.activeElement)).toBe(true);
      const incoming=filters.getByRole("button",{name:"Eingang"});
      expect((await incoming.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await incoming.press("Space");
      expect(await incoming.getAttribute("aria-pressed")).toBe("true");
      await page.getByText("1 von 2 auf dieser Seite",{exact:false}).waitFor();
      expect(await page.getByRole("article",{name:"Ausgehende Nachricht"}).count()).toBe(0);
      await filters.getByRole("button",{name:"Ausgang"}).press("Enter");
      expect(await page.getByRole("article",{name:"Eingehende Nachricht"}).count()).toBe(0);
      await filters.getByRole("button",{name:"Alle"}).click();
      const unconfirmed = page.getByText("Versand unbestätigt · Bitte nicht erneut senden",{exact:true});
      expect(await unconfirmed.count()).toBe(1);
      expect(await unconfirmed.getAttribute("data-sce-status-tone")).toBe("waiting");
      expect(await unconfirmed.evaluate(el=>getComputedStyle(el).color)).toBe("rgb(146, 64, 14)");
      expect(await page.getByText("Sicherheitsprüfung ausstehend",{exact:true}).count()).toBe(1);
      expect(await page.getByText("Datei noch nicht importiert",{exact:true}).count()).toBe(1);
      expect(await page.getByText(/Grösse unbekannt/).count()).toBe(1);
      expect(await page.getByRole("link",{name:"Herunterladen"}).count()).toBe(0);
      expect(await page.getByRole("link",{name:"Vorschau"}).count()).toBe(0);
      expect(await page.getByRole("link",{name:"Ältere Profilnachrichten"}).getAttribute("href")).toContain("recordBefore=older-native");
      expect(await page.getByRole("link",{name:"Kommunikationscenter öffnen"}).count()).toBe(0);
    }
    const historyAddress=page.getByRole("combobox",{name:"Verlauf nach Adresse filtern"});
    const oldAddress="club-"+"a".repeat(65)+"@example.com";
    await historyAddress.selectOption(oldAddress);
    await page.getByRole("button",{name:"dense",exact:true}).press("Enter");
    await page.getByText(/Keine Treffer für diese Auswahl/).waitFor();
    expect(await historyAddress.inputValue()).toBe("-");
    expect(await page.getByRole("button",{name:"Alle",exact:true}).locator('span[aria-hidden="true"]').textContent()).toBe("0");
    expect(await historyAddress.innerHTML()).not.toContain(oldAddress);
    expect(await page.getByRole("article").count()).toBe(0);
    await page.getByRole("button",{name:"Filter zurücksetzen"}).press("Enter");
    expect(await historyAddress.count()).toBe(0);
    expect(await page.getByRole("heading",{name:"Nachrichten auf diesem Profil"}).evaluate(el=>document.activeElement===el)).toBe(true);
    await page.getByRole("button",{name:"record",exact:true}).click();
    await page.setViewportSize({width:768,height:900});
    await page.evaluate(()=>document.documentElement.style.fontSize="200%");
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(769);
    await page.evaluate(()=>document.documentElement.style.fontSize="");
    await page.setViewportSize({width:320,height:900});
    await page.getByRole("link",{name:"Ältere Profilnachrichten"}).focus();
    expect(await page.getByRole("link",{name:"Ältere Profilnachrichten"}).evaluate(el=>el===document.activeElement)).toBe(true);
    const scanStatus = page.getByText("Sicherheitsprüfung ausstehend",{exact:true});
    const contrast = await scanStatus.evaluate(el => {
      const luminance = (value: string) => {
        const [r,g,b] = value.match(/[0-9.]+/g)!.slice(0,3).map(component => {
          const channel = Number(component)/255;
          return channel <= 0.04045 ? channel/12.92 : ((channel+0.055)/1.055)**2.4;
        });
        return r*0.2126 + g*0.7152 + b*0.0722;
      };
      const fg=luminance(getComputedStyle(el).color);
      const bg=luminance(getComputedStyle(el.closest("li")!).backgroundColor);
      return (Math.max(fg,bg)+0.05)/(Math.min(fg,bg)+0.05);
    });
    expect(contrast).toBeGreaterThanOrEqual(4.5);
    const reply=page.getByRole("button",{name:/Antwort vorbereiten für/});
    expect(await reply.count()).toBe(0);
    await page.emulateMedia({forcedColors:"active"});
    const activeFilter=page.getByRole("button",{name:"Alle",exact:true});
    await activeFilter.focus();
    expect(await activeFilter.evaluate(el=>getComputedStyle(el).outlineStyle)).not.toBe("none");
    await page.emulateMedia({forcedColors:"none"});
    await page.getByRole("button",{name:"manager",exact:true}).click();
    expect(await reply.count()).toBe(1);
    await reply.press("Enter");
    await page.getByRole("switch").waitFor();
    expect(await page.getByRole("switch").isChecked()).toBe(false);
    expect(await page.getByRole("textbox",{name:"Betreff"}).inputValue()).toBe("Re: Vereinbarung");
    expect(await page.getByRole("textbox",{name:"Nachricht",exact:true}).inputValue()).toBe("");
    mkdirSync("test-results/sce-list-selection",{recursive:true});
    for(const width of widths){
      await page.setViewportSize({width,height:900});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth),"reply "+width).toBeLessThanOrEqual(width+1);
      if(width===320||width===1180)await page.screenshot({path:"test-results/sce-list-selection/record-reply-"+width+".png",fullPage:true});
    }
    await page.setViewportSize({width:320,height:900});
    const draft=page.getByRole("textbox",{name:"Nachricht",exact:true});
    await draft.fill("Lokaler Entwurf");
    await page.getByRole("switch").check();
    const refresh=page.getByRole("button",{name:"Aktualisieren",exact:true});
    const reveal=page.getByRole("button",{name:"Neue Antwort anzeigen"});
    expect(await reveal.count()).toBe(0);
    await page.getByRole("button",{name:"Ausgang",exact:true}).press("Enter");
    const participants=page.getByRole("combobox",{name:"Verlauf nach Adresse filtern"});
    const outgoing="club-"+"a".repeat(65)+"@example.com";
    await participants.selectOption(outgoing);
    await refresh.press("Enter");
    await reveal.waitFor();
    expect(await participants.inputValue()).toBe(outgoing);
    expect(await draft.inputValue()).toBe("Lokaler Entwurf");
    expect(await page.getByRole("switch").isChecked()).toBe(true);
    expect(await refresh.evaluate(el=>el===document.activeElement)).toBe(true);
    expect(await page.getByText("Aktualisierte Antwort").count()).toBe(0);
    expect(await page.getByRole("button",{name:"Ausgang",exact:true}).getAttribute("aria-pressed")).toBe("true");
    for(const width of widths){
      await page.setViewportSize({width,height:900});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth),"notification "+width).toBeLessThanOrEqual(width+1);
      expect((await reveal.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await page.setViewportSize({width:320,height:900});
    await page.emulateMedia({forcedColors:"active"});
    await reveal.focus();
    expect(await reveal.evaluate(el=>getComputedStyle(el).outlineStyle)).not.toBe("none");
    await reveal.press("Enter");
    expect(await participants.inputValue()).toBe("");
    await page.emulateMedia({forcedColors:"none"});
    await page.getByText("Aktualisierte Antwort").waitFor();
    expect(await page.getByText("Aktualisierte Antwort").evaluate(el=>document.activeElement?.contains(el))).toBe(true);
    expect(await reveal.count()).toBe(0);
    await refresh.press("Enter");
    expect(await reveal.count()).toBe(0);
    await page.getByRole("button",{name:"Mit Anhang"}).click();
    expect(await page.getByText("Aktualisierte Antwort").count()).toBe(0);
    await page.getByText("2 von 3 auf dieser Seite",{exact:false}).waitFor();
    expect(await draft.inputValue()).toBe("Lokaler Entwurf");
    expect(await page.getByRole("switch").isChecked()).toBe(true);
    await page.getByRole("button",{name:"Alle",exact:true}).click();
    await page.getByText("Aktualisierte Antwort").waitFor();
    // Only accelerate the long check delays. Intersection, React and focus
    // use the real browser. Hold the promise to test cancellation and retries.
    await page.evaluate(`{
      const nativeTimer=window.setTimeout.bind(window);
      const cancel=window.clearTimeout.bind(window);
      let id=-1;
      window.clockCheck=null;
      window.setTimeout=(fn,ms,...rest)=>{
        if (![20000,40000,80000,120000].includes(ms)) return nativeTimer(fn,ms,...rest);
        window.clockCheck={fn,ms,id:--id};return id;
      };
      window.clearTimeout=key=>{
        if (window.clockCheck?.id===key) window.clockCheck=null;
        cancel(key);
      };
      window.tick=()=>{const fn=window.clockCheck.fn;window.clockCheck=null;fn()};
      window.automatic();
    }`);
    const auto=page.getByRole("button",{name:"Automatisch aktualisieren"});
    for (const width of widths) {
      await page.setViewportSize({width,height:900});
      await auto.scrollIntoViewIfNeeded();
      expect(await page.evaluate(()=>document.documentElement.scrollWidth),"auto "+width).toBeLessThanOrEqual(width+1);
      expect((await auto.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      if (width===320) {
        expect((await auto.boundingBox())!.y).toBeCloseTo((await refresh.boundingBox())!.y, 0);
        const contrast = await auto.evaluate(button => {
          const rgb = getComputedStyle(button.querySelector("span")!).backgroundColor.match(/\d+/g)!.map(Number);
          const [r,g,b] = rgb.map(n=>n/255).map(c=>c<=.04045 ? c/12.92 : ((c+.055)/1.055)**2.4);
          return 1.05 / (.2126*r!+.7152*g!+.0722*b!+.05);
        });
        expect(contrast).toBeGreaterThanOrEqual(3);
      }
      if (width===320 || width===1180) await page.screenshot({path:"test-results/sce-list-selection/record-check-"+width+".png"});
    }
    await page.setViewportSize({width:320,height:900});
    await auto.scrollIntoViewIfNeeded();
    await page.waitForFunction("window.clockCheck?.ms===20000");
    await page.context().setOffline(true);
    await page.waitForFunction("window.clockCheck===null");
    await page.context().setOffline(false);
    const tick=async(ms:number)=>{
      await page.waitForFunction("window.clockCheck?.ms==="+ms);
      await page.evaluate("window.tick()");
    };
    const before=await page.evaluate("window.updates");
    await tick(20000);
    expect(await page.evaluate("window.checks")).toEqual([[]]);
    expect(await page.evaluate("window.clockCheck")).toBeNull();
    await auto.press("Enter");
    await page.evaluate('window.finishCheck("changed")');
    expect(await auto.getAttribute("aria-pressed")).toBe("false");
    expect(await page.evaluate("window.updates")).toBe(before);
    await auto.press("Enter");
    await tick(20000);
    await page.evaluate('window.finishCheck("retry")');
    await page.getByText(/Nächster Versuch/).waitFor();
    await tick(40000);
    await page.evaluate('window.finishCheck("unchanged")');
    await page.getByText(/Nächster Versuch/).waitFor({state:"detached"});
    expect(await page.evaluate("window.updates")).toBe(before);
    await page.evaluate(()=>window.scrollTo(0,0));
    await page.waitForFunction("window.clockCheck===null");
    await page.getByRole("button",{name:"Ausgang",exact:true}).press("Enter");
    await tick(20000);
    await page.evaluate('window.finishCheck("changed")');
    await reveal.waitFor();
    expect(await page.evaluate("window.updates")).toBe(Number(before)+1);
    expect(await page.getByRole("button",{name:"Ausgang",exact:true}).evaluate(el=>el===document.activeElement)).toBe(true);
    expect(await draft.inputValue()).toBe("Lokaler Entwurf");
    expect(await page.getByRole("switch").isChecked()).toBe(true);
    await reveal.press("Enter");
    await page.getByText("Antwort aus dem Verlauf").waitFor();
    await auto.scrollIntoViewIfNeeded();
    await tick(20000);
    await page.evaluate('window.finishCheck("changed")');
    await page.getByText(/Versendet · Keine Zustellbestätigung/).waitFor();
    await page.getByText(/Anhang gesperrt/).waitFor();
    expect(await reveal.count()).toBe(0);
    expect(await draft.inputValue()).toBe("Lokaler Entwurf");
    expect(await page.getByRole("switch").isChecked()).toBe(true);
    await tick(20000);
    await page.getByText("Anfrage 1",{exact:true}).waitFor();
    await auto.press("Enter");
    await page.evaluate('window.finishCheck("stopped")');
    const closed=page.getByText(/Der Zugriff auf die Kommunikation hat sich geändert/);
    await closed.waitFor();
    expect(await auto.count()).toBe(0);
    expect(await page.evaluate("window.clockCheck")).toBeNull();
    expect(await refresh.count()).toBe(0);
    expect(await draft.count()).toBe(0);
    expect(await page.locator("#context-email-history article,#context-email-history a,#context-email-history textarea").count()).toBe(0);
    expect(await page.getByText("Anfrage 1",{exact:true}).count()).toBe(0);
    const reload=page.getByRole("button",{name:"Seite neu laden"});
    await reload.focus();
    expect(await reload.evaluate(el=>document.activeElement===el)).toBe(true);
    expect((await reload.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    for (const width of widths) {
      await page.setViewportSize({width,height:900});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth),"closed "+width).toBeLessThanOrEqual(width+1);
    }
    await page.setViewportSize({width:320,height:900});
    await page.screenshot({path:"test-results/sce-list-selection/record-closed-320.png",fullPage:true});
    for(const operation of ["load","review"]){
      await page.getByRole("button",{name:"thread",exact:true}).click();
      await page.evaluate(op=>{Object.assign(window,{denyLoad:op==="load",denyReview:op==="review"})},operation);
      await page.getByRole("button",{name:"manager",exact:true}).click();
      await reply.first().press("Enter");
      if (operation==="review") {
        await page.getByRole("switch").check();
        await draft.fill("Nur Test");
        await page.getByRole("button",{name:"Nachricht prüfen"}).press("Enter");
      }
      await closed.waitFor();
      expect(await page.locator("#context-email-history article,#context-email-history a,#context-email-history textarea").count()).toBe(0);
      expect(await reply.count()).toBe(0);
    }
    await page.getByRole("button",{name:"thread",exact:true}).click();
    expect(await refresh.count()).toBe(0);
    expect(await reply.count()).toBe(0);
    await page.getByRole("link",{name:"Zurück zum Verlauf"}).focus();
    expect(await page.getByRole("link",{name:"Zurück zum Verlauf"}).evaluate(el=>el===document.activeElement)).toBe(true);
    expect(await page.getByRole("button",{name:/senden/i}).count()).toBe(0);
    mkdirSync("test-results/sce-list-selection",{recursive:true});
    await page.screenshot({path:"test-results/sce-list-selection/context-email-thread-320.png",fullPage:true});
    await page.setViewportSize({width:1180,height:900});
    await page.getByRole("button",{name:"list",exact:true}).click();
    await page.screenshot({path:"test-results/sce-list-selection/context-email-list-1180.png"});
    expect(await header.evaluate(el=>getComputedStyle(el).backgroundImage)).toContain("linear-gradient");
    await page.evaluate(()=>{document.body.dataset.sceTheme="dark"});
    expect(await header.evaluate(el=>getComputedStyle(el).backgroundImage)).toBe("none");
    await page.evaluate(()=>{document.body.dataset.sceTheme="white"});
    await page.emulateMedia({forcedColors:"active"});
    expect(await header.evaluate(el=>getComputedStyle(el).backgroundImage)).toBe("none");
    await page.getByRole("button",{name:"denied",exact:true}).click();
    expect(await page.getByRole("link",{name:"Kommunikationscenter öffnen"}).count()).toBe(0);
    expect(await page.getByRole("list",{name:"Verknüpfte Konversationen"}).count()).toBe(0);
    await page.getByRole("button",{name:"unavailable",exact:true}).click();
    await page.getByRole("link",{name:"Erneut laden"}).waitFor();
    await page.getByRole("button",{name:"empty",exact:true}).click();
    await page.getByText("Noch keine verknüpften Nachrichten.").waitFor();
    expect(failures).toEqual([]);
  } finally { await browser.close() }
},35000);
