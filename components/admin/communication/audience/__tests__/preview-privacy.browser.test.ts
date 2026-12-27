// @vitest-environment node
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";
import { compile } from "tailwindcss";
import { expect, it } from "vitest";

const executablePath = process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest = it.skipIf(process.env.GITHUB_WORKFLOW !== "SCE Design System governance" && !existsSync(executablePath));

browserTest("drops old recipient previews and keeps Acceptance drafts explicit", async () => {
  const compiler = await compile(["theme", "preflight", "utilities"].map(part =>
    readFileSync(resolve("node_modules/tailwindcss", part + ".css"), "utf8")).join("\n"));
  const css = compiler.build([
    "components/admin/communication/audience/CommunicationAudienceSelector.tsx",
    "components/admin/communication/club/ClubCommunicationComposer.tsx",
    "components/admin/communication/campaign/CampaignComposer.tsx",
    "components/ui/SwitchToggle.tsx",
  ].map(path => readFileSync(path, "utf8")).join(" ").split(/[\s"'<>]+/));

  const result = await build({
    bundle: true, write: false, jsx: "automatic", platform: "browser",
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [{ name: "fixture-shell", setup(plugin) {
      plugin.onResolve({ filter: /^\.\.\/audience\/(SponsorAudienceFields|sponsor-choices)$/ },
        args => ({ path: args.path, namespace: "fixture" }));
      plugin.onResolve({
        filter: /^(next\/(link|navigation)|@\/(components\/sce\/list-selector\/SceListSelectorPanel|components\/admin\/communication\/(scheduling\/CommunicationScheduleFields|personal-signature\/PersonalSignatureComposerField|attachments\/CommunicationAttachmentPicker|attachments\/use-communication-attachment-upload|sender\/CommunicationSenderSelector|personalisation\/PersonalisationFieldInsert)|lib\/communication\/(personal-signature\/personal-signature-compose|audience\/communication-audience-discover-client|audience\/human-audience-summary)|lib\/sce\/list-selector\/(types|entity-presentation)))$/,
      }, args => ({ path: args.path, namespace: "fixture" }));
      plugin.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path }) => ({
        loader: "tsx", resolveDir: process.cwd(),
        contents: path === "next/link" ? 'export default (props)=><a {...props}/>;' :
          path === "next/navigation" ? 'export const useRouter=()=>({push:(url)=>{window.nextRoute=url},refresh:()=>{}});' :
          `export default ()=>null;
          export const SponsorAudienceFields=()=>null, sponsorChoices=()=>[], sponsorSummary=()=>"Auswahl";
          export const CommunicationAttachmentPicker=()=>null, CommunicationSenderSelector=()=>null,
            PersonalSignatureComposerField=()=>null, PersonalisationFieldInsert=()=>null,
            useCommunicationAttachmentUpload=()=>({attachments:[],readyAttachmentIds:[],hasUnreadyAttachments:false}),
            previewMessageWithPersonalSignature=(body)=>({combined:body});
          export const SceListSelectorPanel=()=>null, communicationAudienceDiscoverFetch=()=>async()=>[],
            communicationEnabledSourceTypes=()=>[], summarizeCommunicationAudienceSelection=()=>"Auswahl",
            sceSelectorPickKey=(value)=>value.id;`,
      }));
    } }],
    stdin: { loader: "tsx", resolveDir: process.cwd(), contents: `
      import { useState } from "react";
      import { createRoot } from "react-dom/client";
      import Selector from "./components/admin/communication/audience/CommunicationAudienceSelector";
      import Composer from "./components/admin/communication/club/ClubCommunicationComposer";
      import CampaignComposer from "./components/admin/communication/campaign/CampaignComposer";
      import { PersonalisationComposerPreview } from "./components/admin/communication/personalisation/PersonalisationComposerPreview";
      import { emptyCommunicationAudienceSelection } from "./lib/communication/audience/communication-audience-selection";
      const features={wholeOrganisation:true,orgUnits:false,teams:false,targetGroups:false,roles:false,persons:false,externalContacts:false};
      const contextRef = {kind:"ORGANISATION",tenantId:"fictional"};
      const response=(body)=>new Response(JSON.stringify(body),{headers:{"Content-Type":"application/json"}});
      window.preview=null;
      window.requests=[];
      window.writes=[];
      window.fetch=async (url,options)=>{
        if(url==="/api/communication/club" && options?.method==="POST"){
          window.writes.push(JSON.parse(options.body));
          return response({id:"fictional-draft"});
        }
        if(url==="/api/communication/campaign" && options?.method==="POST"){
          window.writes.push(JSON.parse(options.body));
          return response({id:"fictional-campaign"});
        }
        if(url==="/api/communication/personalisation/preview"){
          window.renderCount=(window.renderCount||0)+1;
          return new Promise(resolve=>{
            window.resolveRender=()=>resolve(response({renderedBodyText:"Fiktiver personalisierter Inhalt",renderedSubject:null,
              blocksSend:false,contextSummary:null,subjectDiagnostics:[],bodyDiagnostics:[]}));
            window.denyRender=()=>resolve(new Response(JSON.stringify({error:"fictional private error detail"}),{status:403}));
          });
        }
        if(!url.endsWith("/preview"))return response({});
        const request=JSON.parse(options.body);
        if (request.includeRecipientDetail && window.delayRecipient) {
          return new Promise(resolve=>{window.finishRecipient=()=>resolve(response({
            candidates:1,effective:1,excluded:0,recipients:[{personId:"late",displayName:"Fiktiver verspäteter Name"}]
          }));});
        }
        if (request.includeRecipientDetail && window.invalidRecipient) return response({effective:1});
        if (request.includeRecipientDetail && window.zeroRecipient) return response({effective:0,recipients:[]});
        const team=request.audienceSpec.components[0].structural?.teamIds?.[0];
        window.requests.push([team,request.kind,request.includeRecipientDetail]);
        if(team==="second")return new Promise(resolve=>{
          window.resolveSecond=()=>resolve(response({candidates:2,effective:2,excluded:0,recipients:[]}));
        });
        if(request.kind==="ALERT")return new Response('{}',{status:403});
        return response({candidates:5,effective:4,excluded:1,recipients:request.includeRecipientDetail?
          [{personId:"fictional",displayName:"Fiktiver Altname"}]:[]});
      };
      function Fixture(){
        const [value,set]=useState({...emptyCommunicationAudienceSelection(),wholeOrganisation:true});
        const [kind,setKind]=useState("ANNOUNCEMENT");
        return <><button onClick={()=>set({...emptyCommunicationAudienceSelection(),teamIds:["second"]})}>Anderes Team</button>
          <button onClick={()=>set({...emptyCommunicationAudienceSelection(),wholeOrganisation:true})}>Alter Verein</button>
          <button onClick={()=>setKind("ALERT")}>Art ändern</button>
          <Selector features={features} value={value} previewKind={kind} onChange={set}
            onPreviewChange={preview=>{window.preview=preview}}/>
          <PersonalisationComposerPreview
            subject="Probe" bodyText="Fiktiver Text" contextRef={contextRef} audienceSelection={value}
            audienceContext="ORGANISATION" previewKind={kind} communicationKind={kind}/></>;
      }
      const root=document.getElementById("root");
      createRoot(root).render(root.dataset.mode==="draft"
        ? <Composer draftOnly requireExplicitAudience targetGroups={[]}/>
        : root.dataset.mode==="campaign" ? <CampaignComposer targetGroups={[]} canPlanSponsorCampaign sponsorOrganisations={[{id:"p",name:"Fiktiver Sponsor",contacts:[]}]} /> : <Fixture/>);
    ` },
  });
  const browser = await chromium.launch({ executablePath, headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 840 }, locale: "de-CH" });
    await page.route("**/*", route => route.abort());
    await page.setContent('<!doctype html><html lang="de"><body style="padding:16px"><main id="root"></main></body></html>');
    await page.addStyleTag({ content: css });
    await page.addScriptTag({ content: result.outputFiles[0]!.text });

    const preview = page.getByTestId("communication-audience-preview");
    await preview.getByText("4 zustellbare Personen (1 ausgeschlossen)").waitFor();
    await page.getByRole("button", { name: "Empfänger anzeigen", exact: true }).click();
    await page.getByText("Fiktiver Altname").waitFor();
    await page.getByRole("button", { name: "Empfänger ausblenden", exact: true }).click();
    expect(await page.getByText("Fiktiver Altname").count()).toBe(0);
    await page.getByRole("button", { name: "Personalisierung prüfen" }).click();
    const recipient = page.getByRole("combobox", { name: "Vorschau für" });
    await recipient.waitFor();
    expect(await recipient.inputValue()).toBe("fictional");
    await page.getByRole("button", { name: "Vorschau aktualisieren" }).click();
    await page.waitForFunction("typeof window.resolveRender === 'function'");
    await page.evaluate("window.resolveRender()");
    await page.getByText("Fiktiver personalisierter Inhalt").waitFor();
    await page.getByRole("button", { name: "Vorschau aktualisieren" }).click();
    await page.waitForFunction("typeof window.denyRender === 'function'");
    // Wait until the new pending request has replaced the first response hook.
    await page.waitForFunction("window.renderCount===2");
    await page.evaluate("window.denyRender()");
    await page.getByText("Kein Zugriff auf diese Personalisierungsvorschau.").waitFor();
    expect(await page.getByText("Fiktiver personalisierter Inhalt").count()).toBe(0);
    expect(await page.getByText("fictional private error detail").count()).toBe(0);
    expect(await page.getByText("Versand würde blockiert (fehlende/kritische Felder).").count()).toBe(0);
    await page.getByRole("button", { name: "Vorschau aktualisieren" }).click();
    await page.getByRole("button", { name: "Anderes Team" }).click();
    await preview.getByText("Empfänger werden berechnet…").waitFor();
    expect(await page.getByText("Fiktiver Altname").count()).toBe(0);
    expect(await recipient.count()).toBe(0);
    expect(await page.getByText("Fiktiver personalisierter Inhalt").count()).toBe(0);
    expect(await page.evaluate("window.preview")).toBeNull();
    await page.waitForFunction("typeof window.resolveSecond === 'function'");

    await page.getByRole("button", { name: "Alter Verein" }).click();
    await page.evaluate("window.resolveSecond(); window.resolveRender()");
    await preview.getByText("4 zustellbare Personen (1 ausgeschlossen)").waitFor();
    expect(await page.getByText("Fiktiver Altname").count()).toBe(0);
    expect(await recipient.count()).toBe(0);
    expect(await page.getByText("Fiktiver personalisierter Inhalt").count()).toBe(0);
    expect(await page.getByRole("button", { name: "Empfänger anzeigen", exact: true }).getAttribute("aria-expanded")).toBe("false");

    // Closing during load aborts private data, even if a mocked transport returns late.
    await page.evaluate("window.delayRecipient=true");
    await page.getByRole("button", { name: "Personalisierung prüfen" }).click();
    await page.getByText("Empfänger für Vorschau werden geladen…").waitFor();
    await page.waitForFunction("typeof window.finishRecipient === 'function'");
    await page.getByRole("button", { name: "Vorschau schliessen" }).click();
    await page.evaluate("window.finishRecipient();window.delayRecipient=false;window.invalidRecipient=true");
    expect(await page.getByText("Fiktiver verspäteter Name").count()).toBe(0);
    await page.getByRole("button", { name: "Personalisierung prüfen" }).click();
    await page.getByText("Empfängervorschau konnte nicht geprüft werden.").waitFor();
    await page.evaluate("window.invalidRecipient=false;window.zeroRecipient=true");
    await page.getByRole("button", { name: "Erneut versuchen", exact: true }).click();
    await page.getByText("Für diese Zielgruppe ist keine Person verfügbar.").waitFor();
    await page.evaluate("window.zeroRecipient=false");
    await page.getByRole("button", { name: "Empfänger erneut prüfen" }).click();
    await recipient.waitFor();
    await page.getByRole("button", { name: "Vorschau schliessen" }).click();
    expect(await recipient.count()).toBe(0);
    await page.getByRole("button", { name: "Art ändern" }).click();
    await preview.getByRole("alert").getByText("Vorschau nicht verfügbar").waitFor();
    expect(await page.getByText("Fiktiver Altname").count()).toBe(0);
    expect(await page.evaluate("window.preview")).toBeNull();
    for (const width of [320, 390, 1440, 3440]) {
      await page.setViewportSize({ width, height: 850 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
    }

    const editor = await browser.newPage({ viewport: { width: 390, height: 840 }, locale: "de-CH" });
    await editor.route("**/*", route => route.abort());
    await editor.setContent('<!doctype html><html lang="de"><body style="padding:16px"><main id="root" data-mode="draft"></main></body></html>');
    await editor.addStyleTag({ content: css });
    await editor.addScriptTag({ content: result.outputFiles[0]!.text });
    const saveDraft = editor.getByRole("button", { name: "Entwurf speichern" });
    const wholeClub = editor.getByRole("switch", { name: /Gesamter Verein/ });
    await wholeClub.waitFor();
    expect(await wholeClub.isChecked()).toBe(false);
    await saveDraft.click();
    const audienceError = editor.getByText("Bitte wählen Sie eine Zielgruppe für den Entwurf.", { exact: true });
    await audienceError.waitFor();
    expect(await audienceError.getAttribute("role")).toBe("alert");
    expect(await editor.evaluate("window.writes.length")).toBe(0);
    expect(await editor.getByRole("button", { name: /senden|planen/ }).count()).toBe(0);
    await editor.getByRole("textbox", { name: "Nachricht", exact: true }).fill("Fiktiver Entwurf");
    await wholeClub.focus();
    await editor.keyboard.press("Space");
    const purpose = editor.getByRole("combobox", { name: "Zweck", exact: true });
    await saveDraft.click();
    await editor.getByText("Bitte wählen Sie den Zweck der Nachricht.", { exact: true }).waitFor();
    expect(await editor.evaluate("window.writes.length")).toBe(0);
    await purpose.selectOption("CLUB_INFORMATION");
    await editor.getByText("4 Personen (In-App)", { exact: true }).waitFor();
    await purpose.selectOption("PARTNER_ADVERTISING");
    await editor.getByText("Partnerwerbung kann als Entwurf gespeichert werden. Freigabe und Versand sind gesperrt.").waitFor();
    expect(await editor.getByText("4 Personen (In-App)", { exact: true }).count()).toBe(0);
    expect(await editor.getByRole("button", { name: /senden|planen|Empfänger anzeigen/ }).count()).toBe(0);
    await saveDraft.click();
    await editor.waitForFunction('window.nextRoute?.endsWith("/fictional-draft")');
    expect(await editor.evaluate("window.writes")).toMatchObject([{
      bodyText: "Fiktiver Entwurf",
      purpose: "PARTNER_ADVERTISING",
      audienceSpec: { components: [{ structural: { wholeOrganisation: true } }] },
    }]);
    for (const width of [320, 390, 1440, 3440]) {
      await editor.setViewportSize({ width, height: 850 });
      expect(await editor.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
    }

    const campaign = await browser.newPage({ viewport: { width: 390, height: 840 }, locale: "de-CH" });
    await campaign.route("**/*", route => route.abort());
    await campaign.setContent('<!doctype html><html lang="de"><body style="padding:16px"><main id="root" data-mode="campaign"></main></body></html>');
    await campaign.addStyleTag({ content: css });
    await campaign.addScriptTag({ content: result.outputFiles[0]!.text });
    await campaign.getByRole("textbox", { name: "Interner Name" }).fill("Fiktive Kampagne");
    await campaign.locator("textarea").fill("Fiktiver Kampagnenentwurf");
    const campaignAudience = campaign.getByRole("switch", { name: /Gesamter Verein/ });
    expect(await campaignAudience.isChecked()).toBe(false);
    await campaignAudience.check();
    const campaignPurpose = campaign.getByRole("combobox", { name: "Zweck", exact: true });
    await campaignPurpose.selectOption("CLUB_INFORMATION");
    await campaign.getByText("4 Personen (In-App)", { exact: true }).waitFor();
    await campaign.getByRole("switch", { name: "Kanal E-Mail", exact: true }).uncheck();
    await campaignAudience.uncheck();
    await campaign.getByRole("radio", { name: "Sponsoren / Partner", exact: true }).check();
    await campaign.getByText("Sponsor-Zielgruppen bleiben bis zur Freigabe auf Entwürfe beschränkt.").waitFor();
    await campaignPurpose.selectOption("PARTNER_ADVERTISING");
    await campaign.getByText("Partnerwerbung kann als Entwurf gespeichert werden. Freigabe und Versand sind gesperrt.").waitFor();
    expect(await campaign.getByText("4 Personen (In-App)", { exact: true }).count()).toBe(0);
    expect(await campaign.getByRole("button", { name: /veröffentlichen|Kampagne planen|Empfänger anzeigen/ }).count()).toBe(0);
    await campaign.getByRole("button", { name: "Entwurf speichern" }).click();
    await campaign.waitForFunction('window.nextRoute?.endsWith("/fictional-campaign")');
    expect(await campaign.evaluate("window.writes")).toMatchObject([{
      orchestration: { purpose: "PARTNER_ADVERTISING", channels: { email: false } },
      audienceSpec: { components: [{ sponsor: { allActiveSponsors: true } }] },
    }]);
    for (const width of [320, 390, 1440, 3440]) {
      await campaign.setViewportSize({ width, height: 850 });
      expect(await campaign.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
    }
  } finally {
    await browser.close();
  }
}, 45000);
