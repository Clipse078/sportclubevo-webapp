import { existsSync } from "node:fs";
import { chromium } from "playwright";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import DevelopmentCriteriaManager from "@/components/admin/persons/DevelopmentCriteriaManager";
import WizardStepIndicator from "@/components/admin/teams/registration/WizardStepIndicator";
import { InboardOverview } from "@/components/infoboard/v2/InboardOverview";
import VereinsleitungKpisPage from "@/components/admin/vereinsleitung/VereinsleitungKpisPage";
import VereinsentwicklungFullPageCreatePanel from "@/components/admin/club-development/VereinsentwicklungFullPageCreatePanel";
import SceTournamentSpielplanDocument from "@/components/sce/tournament/SceTournamentSpielplanDocument";
import SceTournamentTeamSpielplanDocument from "@/components/sce/tournament/SceTournamentTeamSpielplanDocument";
import type { TournamentSpielplanViewModel } from "@/lib/tournaments/spielplan/types";
import { Screen1AcceptancePreviewNav } from "@/components/infoboard/screen1/Screen1AcceptancePreviewNav";
import ClubMeldungenWorkspace from "@/components/admin/club-meldungen/ClubMeldungenWorkspace";
import { WorkspaceAuditPanel } from "@/components/admin/workspace/WorkspaceAuditPanel";
import { FutureCapabilityCard } from "@/components/admin/future-modules/FutureCapabilityCard";
import CommunicationDeliveryDetailTable from "@/components/admin/communication/analytics/CommunicationDeliveryDetailTable";
import CommunicationScheduleFields from "@/components/admin/communication/scheduling/CommunicationScheduleFields";
import TenantRoleAssignmentControl from "@/components/admin/users/TenantRoleAssignmentControl";
import TenantForm from "@/components/admin/tenants/TenantForm";
import UserForm from "@/components/admin/users/UserForm";
import TemplateForm from "@/components/admin/templates/TemplateForm";
import VisibilityScopeSelect from "@/components/admin/shared/VisibilityScopeSelect";
import VereinsleitungProzesseList from "@/components/admin/club-development/VereinsleitungProzesseList";
import { WebsiteContentTable, WebsiteContentRow } from "@/components/admin/pages/WebsiteContentTable";
import { AuthShell, AuthTitle, BackToLogin, PasswordInput } from "@/components/auth/AuthShell";
import { AdminHubView } from "@/components/admin/admin-hub/AdminHubView";
import BrandingPreviewCard from "@/components/admin/branding/BrandingPreviewCard";
import BillingPanel from "@/components/admin/billing/shell/BillingPanel";
import BillingMetricTile from "@/components/admin/billing/shell/BillingMetricTile";
import BillingPageHeader from "@/components/admin/billing/shell/BillingPageHeader";
import BillingDetailGrid, { BillingDefinitionList, BillingDefinitionItem } from "@/components/admin/billing/shell/BillingDetailGrid";
import BillingEmptyState from "@/components/admin/billing/shell/BillingEmptyState";
import VereinsleitungKpiCard from "@/components/admin/vereinsleitung/VereinsleitungKpiCard";
import VereinsleitungMeetingsCard from "@/components/admin/vereinsleitung/VereinsleitungMeetingsCard";
import SceClubDevelopmentSectionShell from "@/components/admin/club-development/SceClubDevelopmentSectionShell";
import type { MeetingListItem } from "@/lib/meetings/queries";
import { bundleStyles } from "./copper-white-fixture-css";

vi.mock("next/navigation", () => ({useRouter: () => ({back:vi.fn(),push:vi.fn(),refresh:vi.fn()})}));
vi.mock("@/components/sce/navigation/IntentLink", () => ({
  default: ({ href, children, className }: React.ComponentProps<"a">) => <a href={href} className={className}>{children}</a>,
}));

const executablePath = [chromium.executablePath(), "/usr/bin/google-chrome", "/usr/bin/chromium"].find(existsSync);
const reference = "CH".repeat(38);
const meeting = {
  id:"meeting", slug:"example", title:"Vereinssitzung".repeat(6),
  meetingDate:new Date("2026-12-21T10:00:00Z"), status:"PLANNED", attendeeCount:14,
} as MeetingListItem;

const startUtc = "2026-12-21T08:00:00Z";
const schedule: TournamentSpielplanViewModel = {
  identity: {tournamentId:"example", title:"Winterturnier", dateLabel:"21.12.2026", location:null,
    tenantName:"Beispielverein", tenantLogoUrl:null, organizerName:null, timezone:"Europe/Zurich"},
  pitches:Array.from({length:4}, (_,i) => ({pitchId:String(i),label:"Feld "+(i+1),displayOrder:i,formatHint:null})),
  fixtures:[], participants:[], teamPlans:[], mobileSlots:[], presentationItems:[],
  matrixRows:[{kind:"SCHEDULE_SLOT", rowId:"sample", timeLabel:"09:00", startUtc, roundTitle:"Vorrunde",
    cellsByPitchId:{"0":{kind:"FIXTURE",fixtureId:"a", pairingLabel:reference,
      sideAParticipantId:null,sideBParticipantId:null,result:{scoreSideA:12,scoreSideB:10}}}}],
};

function fixture() {
  return renderToStaticMarkup(
    <div lang="de" className="sce-warm-layout space-y-4" data-sce-theme="white" style={{maxWidth:1180,padding:16,margin:"auto"}}>
      <SceTournamentSpielplanDocument model={schedule} />
      <SceTournamentTeamSpielplanDocument model={schedule} teamPlan={{
        participantId:"example", displayName:reference, crestUrl:null, entries:[
          {kind:"MATCH", fixtureId:"a", startUtc, timeLabel:"09:00", pitchLabel:"Feld 1",
            opponentLabel:reference,roundTitle:null,result:{scoreSideA:12,scoreSideB:10},scoreLabel:"12:10"},
        ],
      }} />
      <Screen1AcceptancePreviewNav active="dense" />
      <VereinsleitungKpisPage />
      <div style={{maxWidth:280}}>
        <VereinsentwicklungFullPageCreatePanel panelTitle="Neues Ziel" panelDomId="example"
          cardTestId="strategy-example" error={"Prüfung fehlgeschlagen " + reference}>
          <p>Beispiel</p>
        </VereinsentwicklungFullPageCreatePanel>
      </div>
      <section data-testid="cases">
        <ClubMeldungenWorkspace tenantSlug="example" baseHref="/tenant/example/cockpit/meldungen"
          view="unassigned" emptyLabel="Leer" items={[{
            id:"synthetic", caseNumber:"EX-123", subject:"Trainingsmaterial".repeat(6), status:"IN_PROGRESS",
            urgent:true, followUpAt:null, lastActivityAt:"2026-12-21T12:00:00Z",
            orgUnit:{id:"example", name:reference}, accountableUser:null,
          }]} />
      </section>
      <section data-testid="criteria">
        <DevelopmentCriteriaManager initialCriteria={[{
          id:"example", name:reference, description:"Beobachtung".repeat(10), category:"Sport",
          sortOrder:0, isActive:false, ratingMode:"SCORE_0_100", qualitativeLabels:null,
          showTeamBenchmark:false, showJahrgangBenchmark:false,
          createdAt:new Date("2026-12-20"), updatedAt:new Date("2026-12-21"),
        }]} />
      </section>
      <WizardStepIndicator currentStep={2} completedUpTo={1}
        steps={Array.from({length:7}, (_,index) => ({index, label:"Registrierungsschritt " + (index+1)}))} />
      <section data-testid="infoboard">
        <InboardOverview boards={[]} totalCount={0} activeCount={0} draftCount={0} disabledCount={0} />
      </section>
      <FutureCapabilityCard title={"Vereinsanmeldungen".repeat(5)} description="Synthetisches Beispiel" />
      <WorkspaceAuditPanel initialData={{pageSize:50,nextCursor:null,items:[{
        id:"example", action:"WORKSPACE_FOLDER_CREATED", actionLabel:"Ordner erstellt",
        outcome:"SUCCESS", entityType:"FOLDER", entityId:"folder-" + reference,
        workspaceDocumentVersionId:null, documentId:null, folderId:"fictional",
        actorDisplayName:null, actorUserId:"actor-" + reference, resourceLabel:null,
        createdAt:"2026-12-21T12:00:00Z", reason:null,
      }]}} />
      <CommunicationScheduleFields tenantTimezone="Europe/Zurich" scheduledAtLocal="2026-12-21T17:45"
        scheduleEnabled onScheduledAtLocalChange={vi.fn()} onScheduleEnabledChange={vi.fn()} />
      <CommunicationDeliveryDetailTable rows={[{
        snapshotId:"sample",subjectLabel:"Sam Beispiel",deliveryIdentityLabel:"Kontakt".repeat(12),
        viaGuardianSubstitution:true,safeguardingReasonCode:null,recipientKind:"GUARDIAN",
        inAppEngagement:null,pushStatus:null,emailStatus:null,emailSkipOrFailureReason:"Hinweis".repeat(10),
        pollResponded:false,requestClaimed:false,
      }]} />
      <section aria-label="Vereinsverwaltung">
        <TenantForm mode="create" />
        <UserForm mode="create" />
        {[true,false].map(manage => (
          <div key={String(manage)} data-testid={manage ? "role-edit" : "role-read"} style={{maxWidth:280}}>
            <TenantRoleAssignmentControl tenantId="tenant-1" userId="demo" canManage={manage} initialRoleIds={["demo"]}
              availableRoles={[{id:"demo",name:"Beispielrolle".repeat(7),isSystem:false}]} />
          </div>
        ))}
      </section>
      <section aria-label="Vorlageneditor">
        <TemplateForm mode="create" defaultValues={{ title:reference, bodyMarkdown:reference, subject:reference }} />
      </section>
      <VisibilityScopeSelect value="PRIVATE" onChange={vi.fn()} />
      <VereinsleitungProzesseList processes={[{
        id:"p1",slug:"example",title:reference,summary:reference,owner:reference,status:"DRAFT",
        approvalRequired:false,approvalStatus:"NOT_REQUIRED",visibilityScope:"PRIVATE",
      }]} />
      <WebsiteContentTable label="Seiten" showActions>
        <WebsiteContentRow title={reference} slug={"beispiel".repeat(10)} status="Veröffentlicht" published="21.12.2026" updated="21.12.2026">
          {["Builder","Bearbeiten","Veröffentlichung","Löschen"].map(action => (
            <button key={action} type="button" aria-label={action} className="sce-icon-button">+</button>
          ))}
        </WebsiteContentRow>
      </WebsiteContentTable>
      <WebsiteContentTable label="News" showActions={false}>
        <WebsiteContentRow title={meeting.title+" 2"} slug="test" status="In Prüfung" published="–" updated="21.12.2026" />
      </WebsiteContentTable>
      <BillingPageHeader title={reference} size="hero" actions={<button>Rechnung prüfen</button>} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {["Offene Forderungen","Überfällig","Bezahlt diesen Monat","Gutschriften"].map(label => (
          <BillingMetricTile key={label} label={label} value="CHF 12’345’678.90" icon={<span>+</span>} />
        ))}
      </div>
      <BillingDetailGrid>
        <BillingPanel title="Vertrag">
          <BillingDefinitionList>
            <BillingDefinitionItem label="Vertragsnummer">{reference}</BillingDefinitionItem>
            <BillingDefinitionItem label="Kontakt">{"team".repeat(14)}@example.invalid</BillingDefinitionItem>
          </BillingDefinitionList>
        </BillingPanel>
        <BillingEmptyState title="Keine Rechnungen" description="Keine Einträge für diesen Zeitraum." />
      </BillingDetailGrid>
      <VereinsleitungKpiCard items={[{label:"Pendenzen",value:12,href:"/tasks",note:"Offene Aufgaben",trend:"alert"}]} />
      <VereinsleitungMeetingsCard meetings={[meeting]} />
      <SceClubDevelopmentSectionShell title={"Sitzung".repeat(12)} href="/all" linkLabel="Alle anzeigen">
        <p>Keine weiteren Einträge</p>
      </SceClubDevelopmentSectionShell>
      <AdminHubView groups={[{id:"club",title:"Verein",cards:[{
        key:"branding", title:"Vereinsauftritt", description:reference, groupId:"club",
        permissionKeys:[], href:"/dashboard/admin/branding",
      }]}]} />
      <BrandingPreviewCard tenantName={"Musterverein".repeat(6)} logoUrl={null}
        primaryColor="#185287" secondaryColor="#905508" />
      <div data-testid="auth-shell" className="sce-auth-canvas sce-theme-white" data-sce-theme="white">
        <AuthShell>
          <AuthTitle>Passwort zurücksetzen</AuthTitle>
          <label className="sce-login-label" htmlFor="blank">Passwort</label>
          <PasswordInput id="blank" fieldName="Passwort" readOnly />
          <BackToLogin />
        </AuthShell>
      </div>
    </div>
  );
}

it.skipIf(!executablePath)("keeps long billing and leadership records legible without clipping", async () => {
  const css = await bundleStyles();
  const browser = await chromium.launch({executablePath});
  try {
    const page = await browser.newPage({serviceWorkers:"block", reducedMotion:"reduce"});
    await page.route("**/*", route => route.abort());
    await page.setContent("<!doctype html>" + fixture());
    await page.addStyleTag({content:css});
    for (const width of [320,390,768,1024,1440,2560]) {
      await page.setViewportSize({width,height:900});
      const club = page.getByText("Musterverein".repeat(6),{exact:true});
      expect(await club.evaluate(el => getComputedStyle(el).color)).toBe("rgb(24, 82, 135)");
      expect(await page.getByRole("link",{name:"Vereinsauftritt öffnen"}).getAttribute("href")).toBe("/dashboard/admin/branding");
      const shell = page.getByTestId("auth-shell");
      const password = shell.getByLabel("Passwort",{exact:true});
      expect(await password.getAttribute("type")).toBe("password");
      expect(await password.inputValue()).toBe("");
      const show = shell.getByRole("button",{name:"Passwort anzeigen"});
      expect(await show.evaluate(el => el.clientWidth >= 44 && el.clientHeight >= 44)).toBe(true);
      expect(await shell.getByRole("link").getAttribute("href")).toBe("/login");
      const delivery = page.getByRole("table", {name:"Zustellübersicht"});
      expect(await delivery.getByRole("cell").count()).toBe(6);
      expect(await delivery.getByRole("columnheader").count()).toBe(6);
      expect(await delivery.getByText("(Jugendschutz)").isVisible()).toBe(true);
      expect(await delivery.locator("tbody tr").evaluate(el => getComputedStyle(el).display)).toBe(width < 1024 ? "block" : "table-row");
      expect(await page.getByRole("radio", {name:"Planen"}).isChecked()).toBe(true);
      expect(await page.getByRole("radio", {name:"Jetzt senden"}).isChecked()).toBe(false);
      expect(await page.getByLabel("Geplant für (Vereinszeit) (24 h)").inputValue()).toBe("17:45");
      const access = page.getByRole("region", {name:"Vereinsverwaltung"});
      expect(await access.getByLabel("Key (URL-Slug)").inputValue()).toBe("");
      expect(await access.getByRole("button",{name:"Tenant erstellen"}).isDisabled()).toBe(true);
      expect(await access.getByLabel("Temporäres Passwort").getAttribute("type")).toBe("password");
      expect(await page.getByText("Beispieldaten.", {exact:true}).isVisible()).toBe(true);
      const alert = page.getByTestId("strategy-example").getByRole("alert");
      expect(await alert.textContent()).toContain(reference);
      const contrast = await alert.evaluate(el => {
        const sample = document.createElement("canvas").getContext("2d")!;
        function luminance(color: string) {
          sample.fillStyle = color;
          sample.fillRect(0,0,1,1);
          const [r,g,b] = Array.from(sample.getImageData(0,0,1,1).data, n => n/255)
            .map(v => v <= 0.04045 ? v/12.92 : ((v+0.055)/1.055)**2.4);
          return 0.2126*r! + 0.7152*g! + 0.0722*b!;
        }
        const style = getComputedStyle(el);
        return (luminance(style.backgroundColor)+0.05)/(luminance(style.color)+0.05);
      });
      expect(contrast).toBeGreaterThanOrEqual(4.5);
      const master = page.getByRole("table", {name:"Master-Spielplan"});
      expect(await master.getByRole("columnheader").count()).toBe(5);
      expect(await master.getByRole("rowheader").textContent()).toContain("09:00");
      expect(await master.getByRole("cell").count()).toBe(4);
      expect(await master.getByRole("cell").first().textContent()).toContain("(12:10)");
      const teamSheet = page.getByTestId("sce-tournament-team-spielplan-document");
      expect(await teamSheet.locator("li").textContent()).toContain("12:10");
      await page.emulateMedia({media:"print"});
      try {
        expect(await master.evaluate(el => getComputedStyle(el).tableLayout)).toBe("fixed");
        expect(await teamSheet.locator("li").evaluate(el => getComputedStyle(el).breakInside)).toBe("avoid");
      } finally {
        await page.emulateMedia({media:"screen"});
      }
      const scenarios = page.getByRole("navigation", {name:"Vorschau-Szenarien"});
      const toggle = page.locator("summary").filter({hasText:"Vorschau · G Dense"});
      expect(await scenarios.isVisible()).toBe(false);
      await toggle.click();
      expect(await scenarios.getByRole("link").count()).toBe(7);
      expect(await scenarios.locator("a[aria-current=page]").innerText()).toBe("G Dense");
      expect(await scenarios.getByRole("link").evaluateAll(links => links.every(el => {
        const rect = el.getBoundingClientRect();
        return rect.left >= 0 && rect.right <= window.innerWidth && rect.height >= 44;
      }))).toBe(true);
      await toggle.click();
      const cases = page.getByTestId("cases");
      expect(await cases.locator("a[aria-current=page]").innerText()).toBe("Ohne Zuständigkeit");
      expect(await cases.locator("li a").getAttribute("href")).toBe("/tenant/example/cockpit/meldungen/synthetic");
      expect(await cases.getByText("Dringend", {exact:true}).isVisible()).toBe(true);
      expect(await cases.getByText("In Bearbeitung", {exact:true}).isVisible()).toBe(true);
      const criteria = page.getByTestId("criteria");
      for (const name of ["Nach oben","Nach unten","Bearbeiten","Aktivieren"]) {
        const control = criteria.getByRole("button", {name, exact:true});
        expect(await control.evaluate(el => Math.min(el.getBoundingClientRect().width,el.getBoundingClientRect().height))).toBeGreaterThanOrEqual(44);
        expect(await control.isDisabled()).toBe(name.startsWith("Nach "));
      }
      const steps = page.getByRole("navigation", {name:"Registrierungsschritte"});
      expect(await steps.locator("li[aria-current=step]").textContent()).toContain("Registrierungsschritt 3");
      expect(await steps.locator("p").isVisible()).toBe(width < 800);
      const board = page.getByTestId("infoboard");
      expect(await board.getByRole("button", {pressed:true}).count()).toBe(1);
      expect(await board.getByText("Noch keine Infoboards").isVisible()).toBe(true);
      const audit = page.getByRole("table", {name:"Arbeitsbereich – Ereignisse"});
      expect(await audit.getByRole("columnheader").count()).toBe(5);
      const cells = audit.getByRole("cell");
      expect(await cells.count()).toBe(5);
      expect(await cells.nth(3).textContent()).toContain("actor-" + reference);
      expect(await cells.nth(4).textContent()).toContain("folder-" + reference);
      expect(await cells.evaluateAll(els => els.every(el => el.scrollWidth <= el.clientWidth + 1))).toBe(true);
      expect(await cells.first().evaluate(el => getComputedStyle(el).display)).toBe(width < 800 ? "block" : "table-cell");
      expect(await page.getByRole("button", {name:"Ältere Ereignisse"}).isDisabled()).toBe(true);
      const roleEdit = page.getByTestId("role-edit");
      expect(await roleEdit.getByRole("switch", {checked:true}).count()).toBe(1);
      expect(await roleEdit.getByRole("button", {name:"Änderungen speichern"}).isDisabled()).toBe(true);
      const roleRead = page.getByTestId("role-read");
      expect(await roleRead.getByRole("img", {name:"Aktiv"}).count()).toBe(1);
      expect(await roleRead.locator("button,input,select").count()).toBe(0);
      for (const mode of [roleRead,roleEdit]) {
        expect(await mode.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      }
      const editor = page.getByRole("region", {name:"Vorlageneditor"});
      for (const label of ["Titel *", "Betreff *", "Kategorie", "Modul-Kontext", "Inhalt (Markdown)"]) {
        expect(await editor.getByLabel(label, {exact:true}).count(), label).toBe(1);
      }
      const scope = page.getByRole("group", {name:"Sichtbarkeit"});
      expect(await scope.getByRole("button", {pressed:true}).count()).toBe(1);
      expect(await scope.getByRole("button", {pressed:true}).innerText()).toContain("Privat");
      expect(await page.getByLabel("Prozessstatus").inputValue()).toBe("ALL");
      expect(await page.getByRole("searchbox", {name:"Prozesse durchsuchen"}).count()).toBe(1);
      const content = page.getByRole("table",{name:"Seiten"});
      expect(await content.getByRole("columnheader").count()).toBe(5);
      expect(await content.getByRole("button").evaluateAll(els => els.length === 4 && els.every(el =>
        el.getBoundingClientRect().width >= 44 && el.getBoundingClientRect().height >= 44))).toBe(true);
      expect(await page.getByRole("table",{name:"News"}).getByRole("cell").count()).toBe(4);
      expect(await content.locator("tbody tr").evaluate(el => getComputedStyle(el).display)).toBe(width < 900 ? "grid" : "table-row");
      expect(await page.evaluate(() => document.documentElement.scrollWidth), "width "+width).toBeLessThanOrEqual(width);
      expect(await page.locator("h1, h2, dd, p, a").evaluateAll(els => els
        .filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.textContent)), "clipped at "+width).toEqual([]);
      expect(await page.getByText("CHF 12’345’678.90",{exact:true}).count()).toBe(4);
      expect(await page.getByText(meeting.title,{exact:true}).isVisible()).toBe(true);
      expect(await page.getByRole("link").evaluateAll(links => links.length >= 6 &&
        links.every(el => el.getBoundingClientRect().height >= 44))).toBe(true);
    }
  } finally {
    await browser.close();
  }
},60000);
