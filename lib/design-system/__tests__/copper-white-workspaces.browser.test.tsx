import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { NextIntlClientProvider } from "next-intl";
import NotificationPreferencesSection from "@/components/admin/notifications/NotificationPreferencesSection";
import NotificationCenterClient from "@/components/admin/notifications/NotificationCenterClient";
import PersonForm from "@/components/admin/persons/PersonForm";
import MembershipDirectory from "@/components/admin/persons/MembershipDirectory";
import PersonDirectory from "@/components/admin/persons/PersonDirectory";
import { SceWorkspaceHeader } from "@/components/sce/workspace/SceWorkspaceHeader";
import { CommunicationHubView } from "@/components/admin/communication/hub/CommunicationHubView";
import { SponsorOrganisationCreateForm } from "@/components/admin/sponsoring/SponsorOrganisationCreateForm";
import { DetailPagePattern } from "@/components/ui/patterns/DetailPagePattern";
import { ListPagePattern } from "@/components/ui/patterns/ListPagePattern";
import { FormPagePattern } from "@/components/ui/patterns/FormPagePattern";
import messages from "@/messages/de.json";
import { SponsorLifecycleActions } from "@/components/admin/sponsoring/SponsorLifecycleActions";
import { SponsorChannelVisibility } from "@/components/admin/sponsoring/SponsorChannelVisibility";
import { SponsorDirectory } from "@/components/admin/sponsoring/SponsorDirectory";
import { SponsorOrganisationWorkspace } from "@/components/admin/sponsoring/SponsorOrganisationWorkspace";
import { SponsorLabelColorPalette } from "@/components/admin/sponsoring/SponsorLabelsField";
import { SceMatchCard } from "@/components/sporting-activity/SceMatchCard";
import { SCE_MATCH_CARD_PREVIEW_MODELS } from "@/components/sporting-activity/__fixtures__/sce-match-card-fixtures";
import { Button } from "@/components/ui/Button";
import { SectionCard } from "@/components/ui/page/SectionCard";
import { PersonalQuickAccess } from "@/components/ui/dashboard/PersonalQuickAccess";
import { PersonalDashboardCockpitGreeting } from "@/components/ui/dashboard/PersonalDashboardCockpitGreeting";
import { PersonalDayAgenda } from "@/components/ui/dashboard/PersonalDayAgenda";
import { bundleStyles } from "./copper-white-fixture-css";

// Use the same unscoped selectors as the CSS loaded into the isolated browser page.
vi.mock("@/components/admin/sponsoring/SponsorDirectory.module.css", () => ({
  default: { directory:"directory", profile:"profile", identity:"identity", add:"add", empty:"empty" },
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/components/sce/navigation/IntentLink", () => ({
  default: ({ href, children, className }: React.ComponentProps<"a">) => <a href={href} className={className}>{children}</a>,
}));

const executablePath = [chromium.executablePath(), "/usr/bin/google-chrome", "/usr/bin/chromium"].find(existsSync);
const organisation = {
  id: "sample", name: "Beispiel AG", status: "ACTIVE" as const,
  notes: null, logoUrl: null, categoryId: "a",
  companyStreet: "Musterstrasse 12", companyPostalCode: "4123", companyCity: "Allschwil", companyCountry: "Schweiz",
  companyPhone: "+41 61 555 00 00", companyEmail: "unternehmen@example.invalid", websiteUrl: "https://example.invalid",
  invoiceEmail: "billing@example.invalid",
  category: { id: "a", name: "Vereinspartner".repeat(5) },
  contacts: [{
    id: "example", firstName: "Alex", lastName: "Muster",
    email: "postfach".repeat(8) + "@example.invalid", phone: null,
    isActive: true, isPrimary: true,
  }],
};
const days = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map((weekday, i) => ({
  weekday, label: weekday + " " + (21 + i), key: "2026-12-" + (21 + i),
}));

function fixture(canManage: boolean) {
  return renderToStaticMarkup(
    <main lang="de" data-sce-theme="white" className="sce-warm-layout" style={{maxWidth: 1180, margin: "auto", padding: 16}}>
      <SceWorkspaceHeader title={organisation.name.repeat(6)} primaryAction={<button>Organisation bearbeiten</button>} />
      <SponsorOrganisationWorkspace organisation={{...organisation, labels:["Partner","Zukunft".repeat(12)]}} labelColors={{partner:"teal"}} categories={[organisation.category]} contracts={[]} canManage={canManage} />
      <div data-testid="personal-dashboard-workspace">
        <NextIntlClientProvider locale="de" messages={messages} timeZone="Europe/Zurich">
          <PersonalDayAgenda days={days} groups={[]} timeLabelById={{}} />
        </NextIntlClientProvider>
      </div>
      <MembershipDirectory
        entries={[{ id: "m", status: "ACTIVE", membershipType: "ACTIVE_MEMBER", memberNumber: "12",
          person: { id: "p", firstName: "Alex", lastName: "Muster".repeat(12), imageUrl: null } }]}
        club={{ displayName: "Sportverein".repeat(6), fallbackIdentity: {kind: "initials", label: "SV"} }}
        page={1} pages={3} count={101} query="Alex" status="ACTIVE" />
      <PersonDirectory orgUnits={[]} teams={[]} canDelete={canManage}
        persons={[{ id: "archived", name: "Archived example", firstName: "Archived", lastName: "example",
          email: null, phone: null, imageUrl: null, isActive: false, isTrainer: false, isPlayer: false, assignments: [] },
          { id: "p", name: "Alex " + "Muster".repeat(12), firstName: "Alex", lastName: "Muster".repeat(12),
          email: "abc".repeat(15) + "@example.invalid", phone: null, imageUrl: null, isActive: true,
          isTrainer: false, isPlayer: false, assignments: [] }]} />
      <CommunicationHubView access={{
        inbox: true, mitteilungen: true, kampagnen: canManage, zielgruppen: canManage,
        vorlagen: canManage, mitteilungenSend: false, kampagnenSend: false, emailSender: canManage,
      }} />
      {canManage && <SponsorOrganisationCreateForm categories={[organisation.category]} />}
      {canManage && <div data-testid="sponsor-color-palette"><SponsorLabelColorPalette label="Partner" color="teal" onSelect={() => {}} /></div>}
    </main>
  );
}

it("keeps saved sponsor facts visible without offering creation to readers", () => {
  const markup = fixture(false);
  expect(markup).toContain("Hauptkontakt");
  expect(fixture(true)).not.toContain("Logo hier ablegen");
  expect(fixture(true)).toContain("Sponsorlogo auswählen");
  expect(fixture(true)).toContain("sce-premium-surface");
  expect(markup).toContain("Musterstrasse 12");
  expect(markup).toContain("unternehmen@example.invalid");
  expect(markup).toContain("billing@example.invalid");
  expect(markup).toContain("Noch keine Verträge");
  expect(markup).toContain(`data-label-color="teal"`);
  expect(markup).not.toContain("Farbe für Partner");
  expect(markup).not.toMatch(/Neuer Kontakt|Neuer Vertrag|Logo auswählen|Speichern|Sponsor anlegen|E-Mail-Absender öffnen/);
});

it.skipIf(!executablePath)("checks sponsor disclosures and agenda layout with real styles and synthetic records", async () => {
  const css = await bundleStyles();
  const browser = await chromium.launch({ executablePath });
  try {
    const page = await browser.newPage({ serviceWorkers: "block", reducedMotion: "reduce" });
    await page.route("**/*", route => route.abort());
    await page.setContent("<!doctype html>" + fixture(true));
    await page.addStyleTag({ content: css });
    for (const width of [320, 390, 768, 1024, 1440, 2560]) {
      await page.setViewportSize({width, height: 900});
      expect(await page.locator("[data-agenda-date]").count()).toBe(7);
      const records = page.getByTestId("sponsor-records");
      const columns = await records.evaluate(el => getComputedStyle(el).gridTemplateColumns.split(" ").length);
      expect(columns, "record columns " + width).toBe(width >= 1024 ? 2 : 1);
      const edit = page.getByText("Stammdaten bearbeiten", {exact:true});
      const name = page.locator('section[aria-label="Organisation"] input:not([type=file])').first();
      expect(await name.isVisible()).toBe(false);
      await edit.press("Enter");
      expect(await name.inputValue()).toBe(organisation.name);
      expect(await name.isVisible()).toBe(true);
      const sponsorEditor = page.getByRole("region", { name: "Organisation" });
      expect(await sponsorEditor.getByRole("combobox", {name:"Sponsoring-Labels",exact:true}).isVisible()).toBe(true);
      const color = sponsorEditor.getByRole("button", { name: "Farbe für Partner: Petrol" });
      expect(await color.isVisible()).toBe(true);
      expect((await color.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      expect(await color.getAttribute("aria-expanded")).toBe("false");
      const palette = page.getByTestId("sponsor-color-palette");
      expect(await palette.getByRole("button").count()).toBe(8);
      expect(await palette.getByRole("button",{name:"Petrol für Partner"}).getAttribute("aria-pressed")).toBe("true");
      expect(await palette.getByRole("button",{name:"Kupfer für Partner"}).evaluate(el=>getComputedStyle(el).backgroundColor)).toBe("rgb(252, 237, 224)");
      for (const item of await palette.getByRole("button").all()) expect((await item.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      expect(await sponsorEditor.locator("[data-label-color]").filter({hasText:/^Partner$/}).getAttribute("data-label-color")).toBe("teal");
      const companyEditor = sponsorEditor.getByRole("group", { name:"Firmenkontakt",exact:true });
      expect(await companyEditor.isVisible()).toBe(true);
      for (const [label, value] of [["Strasse und Hausnummer","Musterstrasse 12"],["PLZ","4123"],["Ort","Allschwil"],["Land","Schweiz"],["Firmentelefon","+41 61 555 00 00"],["Firmen-E-Mail","unternehmen@example.invalid"],["Website","https://example.invalid"]]) {
        const field = companyEditor.getByLabel(label, {exact:true});
        expect(await field.isVisible()).toBe(true);
        expect(await field.inputValue()).toBe(value);
        expect((await field.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
      expect(await sponsorEditor.getByRole("group", { name:"Rechnungsadresse",exact:true }).isVisible()).toBe(true);
      expect(await sponsorEditor.getByRole("switch", {name:"Identisch mit Firmenadresse"}).isVisible()).toBe(true);
      expect(await sponsorEditor.getByLabel("Rechnungs-E-Mail", { exact: true }).isVisible()).toBe(true);
      for(const field of ["Strasse","Hausnummer","PLZ","Ort","Land (ISO-Code)"]){const control=sponsorEditor.getByRole("group",{name:"Rechnungsadresse",exact:true}).getByRole("textbox",{name:field,exact:true});expect(await control.isVisible()).toBe(true);expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);}
      const contact = page.getByText("Neuer Kontakt", {exact:true});
      const contract = page.getByText("Neuer Vertrag", {exact:true});
      for (const summary of [contact, contract]) {
        await summary.press("Enter");
        expect(await summary.evaluate(el => el.closest("details")?.open)).toBe(true);
      }
      expect(await page.locator("#neuer-kontakt").isVisible()).toBe(true);
      expect(await page.getByRole("button", {name:"Vertrag anlegen"}).isVisible()).toBe(true);
      expect(await page.getByText("Weiter", {exact:true}).getAttribute("href")).toContain("q=Alex&status=ACTIVE&page=2");
      expect(await page.locator('a[href="/dashboard/persons/archived"]').count()).toBe(0);
      expect(await page.getByLabel("Mehr Optionen").evaluate(el => el.getBoundingClientRect().width)).toBeGreaterThanOrEqual(44);
      expect(await page.getByRole("button", {name: "Sponsor anlegen"}).isVisible()).toBe(true);
      expect(await page.locator('a[href="/dashboard/communication/email-sender"]').count()).toBe(1);
      const overflow = await page.evaluate(() =>
        [...document.querySelectorAll("main, main section, main dl, main li, main details, main h2, main div")]
          .filter(el => el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 2)
          .map(el => el.tagName + "." + el.className));
      expect.soft(overflow, "layout at " + width).toEqual([]);
      await edit.press("Space");
      await contact.press("Space");
      await contract.press("Space");
      expect(await page.locator("details[open]").count()).toBe(0);
    }
    // A compact sidebar can exist on a wide desktop. Viewport-only breakpoints fail here.
    const samples = renderToStaticMarkup(
      <main lang="de" className="sce-warm-layout" data-sce-theme="white">
        {[280, 320, 380, 480, 640, 960].map(slot => (
          <div key={slot} style={{width:slot, maxWidth:"100%"}}>
            {(["HERO", "STANDARD", "COMPACT"] as const).map(density => (
              <SceMatchCard key={density} model={SCE_MATCH_CARD_PREVIEW_MODELS.longNames}
                density={density} fmtCfg={{locale:"de-CH", timezone:"Europe/Zurich"}} linkToDetail={false} />
            ))}
          </div>
        ))}
      </main>
    );
    await page.setContent("<!doctype html>" + samples);
    await page.addStyleTag({content:css});
    for (const width of [320,390,768,1024,1440,2560]) {
      await page.setViewportSize({width, height:900});
      const cards = page.locator("article[data-sce-match-card]");
      expect(await cards.count()).toBe(18);
      const failures = await cards.evaluateAll(nodes => nodes.flatMap((card, i) => {
        const box = card.getBoundingClientRect();
        const names = card.querySelectorAll<HTMLElement>("[data-sce-match-region=home-name], [data-sce-match-region=away-name]");
        if (names.length !== 2) return ["missing names "+i];
        return [...names].flatMap(name => {
          const rect = name.getBoundingClientRect();
          return rect.width < 76 || rect.left < box.left-1 || rect.right > box.right+1 ||
            name.scrollWidth > name.clientWidth+1 || rect.height > 160
            ? [i+" ("+Math.round(box.width)+"px): "+Math.round(rect.width)+"×"+Math.round(rect.height)]
            : [];
        });
      }));
      expect.soft(failures, "team names at "+width).toEqual([]);
    }
    const example = "Vereinsverwaltung".repeat(6);
    const label = "Eintrag bearbeiten und Änderungen zur Überprüfung weitergeben";
    const action = <Button type="button">{label}</Button>;
    const cases = [
      <SectionCard key="section" title={example} headerActions={action}><p>Inhalt</p></SectionCard>,
      <DetailPagePattern key="detail" title={example} summary={<p>{example}</p>} sidebar={<p>Kontakt</p>} headerActions={action}>
        <p>Stammdaten</p>
      </DetailPagePattern>,
      <FormPagePattern key="form" title={example} validationSummary={<p>{example}</p>} primaryAction={action} cancelAction={<button>Abbrechen</button>}>
        <label>Name<input className="fca-input" /></label>
      </FormPagePattern>,
      <ListPagePattern key="list" title={example} headerActions={action} isEmpty emptyHeading="Keine Ergebnisse">
        <p>Eintrag</p>
      </ListPagePattern>,
    ];
    for (const examplePage of cases) {
      const markup = renderToStaticMarkup(<div data-sce-theme="white" className="sce-warm-layout" style={{maxWidth:1180, margin:"auto", padding:16}}>{examplePage}</div>);
      await page.setContent("<!doctype html>" + markup);
      await page.addStyleTag({content:css});
      for (const width of [320, 390, 768, 1024, 1440, 2560]) {
        await page.setViewportSize({width, height:900});
        const primary = page.getByRole("button", {name:label});
        expect(await primary.isVisible()).toBe(true);
        expect.soft(await primary.evaluate(el => {
          const box = el.getBoundingClientRect();
          return box.height >= 44 && box.right <= innerWidth+1 && box.left >= -1 &&
            el.scrollHeight <= el.clientHeight+1 && el.scrollWidth <= el.clientWidth+1;
        }), examplePage.key+" action at "+width).toBe(true);
        if (examplePage.key === "form" && width === 768) {
          await page.setViewportSize({width, height:360});
          expect(await primary.evaluate(el => getComputedStyle(el.parentElement!).position)).toBe("static");
          await page.setViewportSize({width, height:900});
          expect(await primary.evaluate(el => getComputedStyle(el.parentElement!).position)).toBe("sticky");
        }
        expect.soft(await page.evaluate(() => document.documentElement.scrollWidth), examplePage.key + " at " + width).toBeLessThanOrEqual(width + 1);
        if (examplePage.key === "detail") {
          const sidebar = await page.locator("aside").boundingBox();
          const content = await page.getByText("Stammdaten", {exact:true}).boundingBox();
          if (!sidebar || !content) throw Error("Missing detail content");
          if (width < 1024) expect(sidebar.y).toBeGreaterThan(content.y);
          else expect(sidebar.x).toBeGreaterThan(content.x);
        }
      }
    }
  } finally {
    await browser.close();
  }
}, 60000);

it.skipIf(!executablePath)("compares sponsor records and dashboard sections at mobile, desktop and ultrawide widths", async () => {
  const css = await bundleStyles();
  const browser = await chromium.launch({ executablePath });
  const keys = ["wochenplanner", "trainingcenter", "matchcenter", "aufgaben", "vereinsprogramm", "anmeldungen"];
  const links = ["Wochenplan", "Trainings", "Spiele", "Aufgaben", "Vereinsprogramm", "Anmeldungen"]
    .map((label, i) => ({ key: "navigation." + keys[i], label, kind: "navigate" as const, href: "#item-" + i }));
  const sampleLogo = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="480" height="144" viewBox="0 0 480 144"><path fill="#114060" d="M8 72 66 14h54L62 72l58 58H66Z"/><path fill="#b55222" d="m90 72 36-36 36 36-36 36Z"/><text x="176" y="93" font-family="sans-serif" font-weight="700" font-size="64" fill="#114060">Beispiel</text></svg>');
  const examples = {
    person: <PersonForm mode="edit" personId="synthetic"
      defaultValues={{ firstName:"Alex", lastName:"Muster", customFunctions:["Vereinsorganisation".repeat(5)] }} />,
    sponsor: <ListPagePattern title="Beispiel AG" eyebrow="Sponsoring"
      className="[&_h1]:text-3xl! [&_h1]:font-bold [&_h1]:leading-tight! [&_h1]:tracking-tight [&_h1]:[overflow-wrap:anywhere] sm:[&_h1]:text-4xl!"
      breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Sponsoring", href: "/dashboard/sponsoring" }, { label: "Beispiel AG" }]}
    >
      <SponsorOrganisationWorkspace
        organisation={{ ...organisation, category: { id: "a", name: "Hauptsponsor" },
          logoUrl: sampleLogo,
          contacts: [{ ...organisation.contacts[0]!, email: "kontakt@example.invalid" }] }}
        categories={[{id: "a", name: "Hauptsponsor"}]}
        contracts={[{ id: "one", startDate: "2026-07-01", endDate: "2027-06-30", status: "ACTIVE",
          cancellationNoticeDays: 90, internalNotes: null }]} canManage />
    </ListPagePattern>,
    dashboard: <NextIntlClientProvider locale="de" messages={messages} timeZone="Europe/Zurich">
      <PersonalDashboardCockpitGreeting greeting="Guten Morgen, Alex" highlightName="Alex"
        contextLine="Montag, 21. Dezember 2026 · Beispielverein" account={{initials:"AB"}} />
      <div data-testid="personal-dashboard-workspace" className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <PersonalDayAgenda days={days} groups={[]} timeLabelById={{}} />
        <PersonalQuickAccess initialItems={links} initialActiveKeys={links.map(link => link.key)}
          customizeCatalog={links} maxPins={8} />
      </div>
    </NextIntlClientProvider>,
  };
  try {
    const page = await browser.newPage({ serviceWorkers: "block", reducedMotion: "reduce" });
    await page.route("**/*", route => route.abort());
    for (const [name, example] of Object.entries(examples)) {
      const html = renderToStaticMarkup(
        <main lang="de" data-sce-theme="white" className="sce-warm-layout space-y-6"
          style={{maxWidth:1180, margin:"auto", padding:16}}>{example}</main>,
      );
      await page.setContent("<!doctype html>" + html);
      await page.addStyleTag({content:css});
      for (const width of [320,390,768,1024,1440,2560]) {
        await page.setViewportSize({width, height:900});
        const clipped = await page.locator("main, section, a, summary, button, dl, dd, li").evaluateAll(nodes =>
          nodes.filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 2)
            .map(el => el.tagName + " " + el.textContent?.slice(0, 24)));
        expect.soft(clipped, name + " at " + width).toEqual([]);
        if (name === "dashboard") {
          const shortcuts = page.locator('a[href^="#item-"]');
          expect(await shortcuts.count()).toBe(6);
          const captions = page.locator('a[href^="#item-"] > div > span:last-child');
          expect(await captions.count()).toBe(6);
          expect(await captions.evaluateAll(labels =>
            labels.every(label =>
              label.getBoundingClientRect().height <= parseFloat(getComputedStyle(label).lineHeight) + 1,
            ),
          )).toBe(true);
        } else if (name === "person") {
          const remove = page.getByRole("button", {name:/Vereinsorganisation.* entfernen/});
          const rect = await remove.boundingBox();
          expect(rect!.width).toBeGreaterThanOrEqual(44);
          expect(rect!.height).toBeGreaterThanOrEqual(44);
          expect(await page.getByLabel("Neue Funktion eingeben").isVisible()).toBe(true);
        } else {
          expect(await page.locator('time[datetime="2026-07-01"]').innerText()).toBe("01.07.2026");
          expect(await page.locator('time[datetime="2027-06-30"]').innerText()).toBe("30.06.2027");
          expect(await page.locator('li span[aria-hidden="true"]').filter({hasText:/^AM$/}).isVisible()).toBe(true);
          if (width < 640) {
            const parent = page.locator('nav > a[href="/dashboard/sponsoring"]');
            const current = page.locator('nav > [aria-current="page"]');
            expect(await parent.isVisible()).toBe(true);
            expect(await current.isVisible()).toBe(true);
            const link = await parent.boundingBox();
            const label = await current.boundingBox();
            expect(link!.height).toBeGreaterThanOrEqual(44);
            expect(label!.x - link!.x - link!.width).toBeGreaterThanOrEqual(12);
          }
          const records = await page.getByTestId("sponsor-records").boundingBox();
          const premium = page.getByRole("region", {name:"Organisation"});
          expect(await premium.evaluate(el => getComputedStyle(el).backgroundImage)).toContain("linear-gradient");
          expect(await page.getByText("Logo hier ablegen", {exact:false}).count()).toBe(0);
          expect(records!.y, "Sponsor contacts at " + width).toBeLessThan(650);
          const companyFacts = page.getByRole("region",{name:"Firmenkontakt",exact:true});
          if (width < 1280) {
            const reveal = page.getByText("Firmenkontakt & Rechnungsdaten",{exact:true});
            expect(await reveal.isVisible()).toBe(true);
            await reveal.press("Enter");
            expect(await companyFacts.isVisible()).toBe(true);
            expect(await companyFacts.getByText("Musterstrasse 12",{exact:false}).isVisible()).toBe(true);
            await reveal.press("Space");
          } else {
            expect(await companyFacts.isVisible()).toBe(true);
          }
          const mark = page.getByRole("img", {name:"Logo Beispiel AG"});
          expect(await mark.evaluate(el => el instanceof HTMLImageElement && el.naturalWidth > 0 && getComputedStyle(el).objectFit === "contain")).toBe(true);
          expect((await mark.boundingBox())!.width).toBeGreaterThanOrEqual(200);
          const heading = page.getByRole("heading", {name:"Beispiel AG"});
          expect(await heading.evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(width < 640 ? 30 : 36);
          const title = await heading.boundingBox();
          const summary = await page.getByRole("region", { name:"Organisation" }).boundingBox();
          expect(summary!.y - title!.y - title!.height).toBeLessThan(132);
          const category = page.locator("dd").filter({hasText:"Hauptsponsor"});
          expect(await category.evaluate(el => el.clientHeight <= parseFloat(getComputedStyle(el).lineHeight) + 1)).toBe(true);
        }
        if (name !== "person" && (process.env.GITHUB_HEAD_REF === "design/copper-white-overnight" || process.env.GITHUB_HEAD_REF === "feature/sponsor-premium-workspace")) {
          mkdirSync("test-results/copper-white", {recursive:true});
          await page.screenshot({ path:"test-results/copper-white/" + name + "-" + width + ".png", fullPage:true });
        }
      }
    }
    const directory = renderToStaticMarkup(
      <main lang="de" data-sce-theme="white" className="sce-warm-layout" style={{maxWidth:1180, margin:"auto", padding:16}}>
        <SponsorDirectory canManage labelColors={{"vereinssponsor":"copper","marcel fischer cup 2027":"blue","bgv-cup 2027":"green"}} sponsors={[
          {id:"a", name:"Beispiel AG", active:true, logoUrl:sampleLogo, category:"Hauptsponsor", contacts:1, labels:["Vereinssponsor","Marcel Fischer Cup 2027"]},
          {id:"b", name:"Nordtal Gebäudetechnik und Energieberatung GmbH", active:true, logoUrl:null, category:"Vereinspartner", contacts:0, labels:["BGV-Cup 2027", "Zukunft".repeat(12)]},
          {id:"c", name:"Seeblick Architektur", active:false, logoUrl:null, category:"Partner", contacts:2},
        ]} />
      </main>,
    );
    await page.setContent("<!doctype html>" + directory);
    await page.addStyleTag({content:css});
    await page.addStyleTag({content:readFileSync("components/admin/sponsoring/SponsorDirectory.module.css", "utf8")});
    for (const width of [320,390,768,1024,1440,2560]) {
      await page.setViewportSize({width, height:900});
      const logo = page.locator(".profile img");
      expect((await logo.boundingBox())!.width).toBeGreaterThanOrEqual(width <= 768 ? 80 : 144);
      expect(await page.getByText("NG", {exact:true}).isVisible()).toBe(true);
      expect(await page.locator(".identity").getByText("Marcel Fischer Cup 2027", {exact:true}).isVisible()).toBe(true);
      expect(await page.locator(".identity").getByText("Vereinssponsor", {exact:true}).isVisible()).toBe(true);
      expect(await page.locator(".identity").getByText("BGV-Cup 2027", {exact:true}).isVisible()).toBe(true);
      expect(await page.locator(".identity").getByText("BGV-Cup 2027", {exact:true}).getAttribute("data-label-color")).toBe("green");
      expect(await page.locator(".identity").getByText("Marcel Fischer Cup 2027", {exact:true}).getAttribute("data-label-color")).toBe("blue");
      expect(await page.getByRole("combobox", {name:"Sponsoring-Label filtern"}).isVisible()).toBe(true);
      expect(await page.getByRole("combobox", {name:"Sponsoren filtern"}).inputValue()).toBe("active");
      expect(await page.getByText("Seeblick Architektur", {exact:true}).count()).toBe(0);
      expect(await page.locator(".identity strong").evaluateAll(names => names.length === 2 &&
        names.every(el => parseFloat(getComputedStyle(el).fontSize) >= 18 && el.scrollWidth <= el.clientWidth + 1)
      )).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      if ([390,1440].includes(width) && (process.env.GITHUB_HEAD_REF === "design/copper-white-overnight" || process.env.GITHUB_HEAD_REF === "feature/sponsor-premium-workspace")) {
        await page.screenshot({path:"test-results/copper-white/sponsor-directory-" + width + ".png", fullPage:true});
      }
    }
  } finally {
    await browser.close();
  }
}, 60000);

it.skipIf(!executablePath)("keeps notification channels aligned on narrow screens and at 200% type size", async () => {
  const css = await bundleStyles();
  const browser = await chromium.launch({executablePath});
  try {
    const page = await browser.newPage({serviceWorkers:"block"});
    await page.route("**/*", route => route.abort());
    const content = renderToStaticMarkup(
      <main lang="de" data-sce-theme="white" className="sce-warm-layout mx-auto max-w-4xl space-y-5 p-4">
        <NotificationCenterClient filter="UNREAD" page={2} pageCount={3} totalCount={42} items={[{
          id:"one", type:"TASK_ASSIGNED", category:"TASK", title:"Spielplan".repeat(12), body:"Termindetails".repeat(12),
          href:"/dashboard/aufgaben", unread:true, createdAt:"2026-12-12T08:00:00Z",
          readAt:null, entityId:null, entityType:null,
        }]} />
        <NotificationPreferencesSection initialPreferences={[
          {notificationType:"TASK_ASSIGNED", inAppEnabled:true, emailEnabled:false, pushEnabled:false},
          {notificationType:"INTERNAL_COMMENT_MENTION", inAppEnabled:false, emailEnabled:true, pushEnabled:false},
        ]} />
      </main>,
    );
    await page.setContent("<!doctype html>" + content);
    await page.addStyleTag({content:css});
    for (const width of [320,390,768,1024,1440,2560]) {
      await page.setViewportSize({width,height:900});
      await page.evaluate(large => { document.documentElement.style.fontSize = large ? "200%" : ""; }, width === 768);
      // Measure the settled layout after changing both viewport and root text size.
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all(document.getAnimations().filter(animation =>
          animation instanceof CSSTransition).map(animation => animation.finished.catch(() => undefined)));
      });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
      const targets = await page.locator("td label").evaluateAll(labels => labels.map(el => {
        const {x,width,height} = el.getBoundingClientRect();
        return {x,width,height};
      }));
      expect(targets).toHaveLength(4);
      expect(targets.every(el => el.width >= 44 && el.height >= 44)).toBe(true);
      expect(targets[0]!.x).toBe(targets[2]!.x);
      expect(targets[1]!.x).toBe(targets[3]!.x);
      const overflow = await page.locator("table, td, th, li, nav, button").evaluateAll(nodes =>
        nodes.filter(el => el.scrollWidth > el.clientWidth + 2).map(el => ({
          tag:el.tagName, label:el.textContent?.slice(0,24), content:el.scrollWidth, available:el.clientWidth,
        })));
      expect.soft(overflow, "notification width " + width).toEqual([]);
    }
  } finally {
    await browser.close();
  }
}, 60000);

it.skipIf(!executablePath)("keeps sponsor header lifecycle actions and publication switches responsive",async()=>{
 const css=await bundleStyles();
 const browser=await chromium.launch({executablePath});
 try{
  const page=await browser.newPage({serviceWorkers:"block"});
  await page.route("**/*",route=>route.abort());
  const markup=renderToStaticMarkup(<main data-sce-theme="white" className="sce-warm-layout" style={{maxWidth:1180,margin:"auto",padding:16}}>
    <ListPagePattern title="Nordtal Gebäudetechnik und Energieberatung GmbH" className="[&_h1]:text-3xl! [&_h1]:font-bold [&_h1]:leading-tight! [&_h1]:tracking-tight [&_h1]:[overflow-wrap:anywhere] sm:[&_h1]:text-4xl!" headerActions={<SponsorLifecycleActions id="sample" name="Nordtal Gebäudetechnik und Energieberatung GmbH" status="INACTIVE" canChangeStatus canDelete/>}>
      <SponsorChannelVisibility id="sample" infoboard={true} website={false} legacyDisplay={false} active={false} canManage/>
    </ListPagePattern>
  </main>);
  await page.setContent("<!doctype html>"+markup);await page.addStyleTag({content:css});
  for(const width of [320,390,768,1024,1440,2560]){
    await page.setViewportSize({width,height:900});
    for(const label of ["Stammdaten bearbeiten","Wiederherstellen","Endgültig löschen"]){
      const box=await page.getByRole("button",{name:label,exact:true}).boundingBox();
      expect(box).not.toBeNull();expect(box!.x).toBeGreaterThanOrEqual(0);expect(box!.x+box!.width).toBeLessThanOrEqual(width+1);
    }
    expect(await page.getByRole("switch",{name:"Infoboard"}).getAttribute("aria-checked")).toBe("false");
    expect(await page.getByRole("switch",{name:"Website"}).getAttribute("aria-checked")).toBe("false");
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
 }finally{await browser.close();}
},60000);


it.skipIf(!executablePath)("scopes premium light gradients to Copper White and preserves legacy and forced-colors fallbacks", async () => {
  const css = await bundleStyles();
  const browser = await chromium.launch({executablePath});
  try {
    const page = await browser.newPage({serviceWorkers:"block"});
    await page.route("**/*", route => route.abort());
    await page.setContent('<!doctype html><main class="sce-warm-layout"><section class="sce-premium-surface"><span class="sce-premium-icon-tile">A</span><div class="sce-premium-metric">B</div><div class="sce-premium-contact">C</div></section></main>');
    await page.addStyleTag({content:css});
    const selectors=[".sce-premium-surface",".sce-premium-icon-tile",".sce-premium-metric",".sce-premium-contact"];
    for (const selector of selectors) expect(await page.locator(selector).evaluate(el=>getComputedStyle(el).backgroundImage)).toBe("none");
    await page.locator("main").evaluate(el=>el.setAttribute("data-sce-theme","white"));
    for (const selector of selectors) expect(await page.locator(selector).evaluate(el=>getComputedStyle(el).backgroundImage)).toContain("linear-gradient");
    await page.emulateMedia({forcedColors:"active"});
    for (const selector of selectors) expect(await page.locator(selector).evaluate(el=>getComputedStyle(el).backgroundImage)).toBe("none");
  } finally { await browser.close(); }
}, 60000);
