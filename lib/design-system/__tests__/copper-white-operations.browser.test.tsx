import ClubForm from "@/components/admin/club-directory/ClubForm";
import TeamForm from "@/components/admin/club-directory/TeamForm";
import MergeClubForm from "@/components/admin/club-directory/MergeClubForm";
import { ClubDirectoryRow } from "@/components/admin/club-directory/ClubDirectoryRow";
import PlayersList from "@/components/admin/players/PlayersList";
import TrainersList from "@/components/admin/trainers/TrainersList";
import TaskPriorityField from "@/components/admin/aufgaben/TaskPriorityField";
import { TaskDeadlineFields, TaskReminderFields } from "@/components/admin/aufgaben/TaskReminderFields";
import SeasonContextSelector from "@/components/admin/shared/SeasonContextSelector";
import EventImportUploader from "@/components/admin/events/EventImportUploader";
import MatchEventCreateForm from "@/components/admin/events/MatchEventCreateForm";
import OtherEventCreateForm from "@/components/admin/events/OtherEventCreateForm";
import TournamentEventCreateForm from "@/components/admin/events/TournamentEventCreateForm";
import TrainingEventCreateForm from "@/components/admin/events/TrainingEventCreateForm";
import { existsSync } from "node:fs";
import { chromium } from "playwright";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { RequirementDto } from "@/lib/requirements/types";
import { CenterWorkspaceSearchInput } from "@/components/centers/CenterWorkspaceSearchInput";
import PlanningWeekNavigation from "@/components/admin/planning/PlanningWeekNavigation";
import RequirementsManagementWorkspace from "@/components/admin/aufgaben/RequirementsManagementWorkspace";
import TeamCockpitVisibilityBar from "@/components/admin/teams/TeamCockpitVisibilityBar";
import TenantRolesOverviewDenseTable from "@/components/admin/roles/TenantRolesOverviewDenseTable";
import { CenterDateGroup } from "@/components/centers/CenterDateGroup";
import { CenterPeriodNavigation } from "@/components/centers/CenterPeriodNavigation";
import { CenterSummaryStrip } from "@/components/centers/CenterSummaryStrip";
import { RegistrationApplicantIdentity } from "@/components/admin/registrations/RegistrationApplicantIdentity";
import { RegistrationWorkspaceSearchInput } from "@/components/admin/registrations/RegistrationWorkspaceSearchInput";
import PersonalProgrammeFilterBar from "@/components/admin/mein-programm/PersonalProgrammeFilterBar";
import { parseMeinProgrammUrlState } from "@/lib/personal-agenda/mein-programm-url";
import AufgabenManagementPagination from "@/components/admin/aufgaben/AufgabenManagementPagination";
import TrainingManagementPagination from "@/components/admin/training/TrainingManagementPagination";
import { SceDensePagination } from "@/components/sce/dense/SceDensePagination";
import { CommunicationAttachmentList } from "@/components/admin/communication/attachments/CommunicationAttachmentList";
import { CommunicationInboxBulkToolbar } from "@/components/admin/communication/inbox/CommunicationInboxBulkToolbar";
import VorlagenListToolbar from "@/components/admin/communication/vorlagen/VorlagenListToolbar";
import ProviderMappingDetail from "@/components/admin/teams/provider-mapping/ProviderMappingDetail";
import OrgMembershipHistoryView from "@/components/admin/org/OrgMembershipHistoryView";
import PersonForm from "@/components/admin/persons/PersonForm";
import OrgUnitForm from "@/components/admin/org/OrgUnitForm";
import TenantList from "@/components/admin/tenants/TenantList";
import RoleAssignmentPanel from "@/components/admin/roles/RoleAssignmentPanel";
import EffectiveAccessViewer from "@/components/admin/roles/EffectiveAccessViewer";
import NotificationCenterClient from "@/components/admin/notifications/NotificationCenterClient";
import SeasonRowCard from "@/components/admin/seasons/SeasonRowCard";
import { FinanceQuarterPeriodSlicer } from "@/components/admin/finance/FinanceMeasurementPeriodSlicer";
import { bundleStyles } from "./copper-white-fixture-css";

vi.mock("next/navigation", () => ({ usePathname: () => '/dashboard/org-units/sample/history', useSearchParams: () => new URLSearchParams(), useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

vi.mock("@/app/(admin)/dashboard/seasons/actions", () => ({
  deleteSeasonAction:vi.fn(), updateSeasonDetailsAction:vi.fn(),
}));
vi.mock("@/components/admin/seasons/TeamRolloverPanel", () => ({default: () => null}));
vi.mock("@/components/admin/notifications/notification-read-state", () => ({updateNotificationReadState:vi.fn()}));

const executablePath = [chromium.executablePath(), "/usr/bin/google-chrome", "/usr/bin/chromium"].find(existsSync);
const roleName = "Vereinsleitung".repeat(6);
const requirement = {
  id: "example", title: "Teilnahmebestätigung".repeat(4), dueAt: "2026-12-20T08:00:00Z",
  status: "ACTIVE", draftAudiencePersonIds: [] as string[],
} as RequirementDto;

const applicant = {
  id:"example", firstName:"Alex", lastName:"Muster".repeat(10), email:"alex@example.invalid",
  phone:null, birthDate:null, birthYear:null, message:null, payloadJson:{},
  source:null, submittedAt:"2026-12-21T07:00:00Z",
};

const pages = {
  page:3, pageCount:12, rangeStart:51, rangeEnd:75, totalCount:300,
  navigation:{previousHref:"/p2", nextHref:"/p4", pageLinks:[1,2,3,4,5].map(page=>({page,href:"/p"+page}))},
};

const sampleMember = {
  userId:"synthetic", firstName:"Sam", lastName:"Beispiel".repeat(8),
  email:"verein".repeat(8)+"@example.invalid", roleIds:[],
};

const teamSeason = {
  id:"season",teamName:"Musterteam".repeat(8),displayName:"Beispiel".repeat(7),shortName:null,
  status:"ACTIVE",participationType:"LEAGUE",ageGroup:null,genderGroup:null,seasonId:"one",
  seasonName:"2026/27",competitions:[],
};

function fixture() {
  return renderToStaticMarkup(
    <main lang="de" className="sce-warm-layout" data-sce-theme="white" style={{maxWidth:1180, padding:16, margin:"auto"}}>
      <CenterWorkspaceSearchInput value="" placeholder="Suchen" ariaLabel="Bereich durchsuchen" onChange={vi.fn()} />
      <CenterPeriodNavigation label="September 2026" previousHref="/previous" nextHref="/next" todayHref="/today" />
      <CenterSummaryStrip metrics={[
        {key:"all", label:"Alle Spiele", value:10, href:"/all", active:true},
        {key:"pending", label:"Offen", value:2, href:"/pending", tone:"amber"},
      ]} />
      <CenterDateGroup label="Mittwoch, 23. Dezember 2026" count={12} countNoun="Trainings" />
      <RegistrationWorkspaceSearchInput value="" ariaLabel="Anmeldungen durchsuchen" placeholder="Suchen" onChange={vi.fn()} />
      <RegistrationApplicantIdentity firstName={applicant.firstName} lastName={applicant.lastName}
        registration={applicant} onOpen={vi.fn()} metadataVariant="inline" />
      <PersonalProgrammeFilterBar urlState={{...parseMeinProgrammUrlState({}), teamIds:["sample"]}}
        teamLabels={{sample:"Beispielteam".repeat(6), other:"U18"}} />
      <PlanningWeekNavigation rangeLabel="21. bis 27. Dezember 2026" todayHref="/today" previousWeekHref="/previous" nextWeekHref="/next" />
      <RequirementsManagementWorkspace
        locale="de-CH" timeZone="Europe/Zurich"
        query={{search:"", sort:"DEADLINE_ASC", deadline:"ALL", status:"ALL", page:1}}
        summary={{active:1, openRecipients:1, overdue:1, completed:0}}
        items={[{requirement, creatorLabel:null, aggregate:null, isOverdue:true}]}
        totalCount={26} page={1} pageCount={2} canCreate={false}
      />
      <TeamCockpitVisibilityBar teamId="sample" teamSeasonId="sample-season" seasonName="2026/27" seasonActive websiteEnabledForTeam infoboardEnabledForTeam websiteVisible infoboardVisible={false} canManage={false} />
      <AufgabenManagementPagination {...pages} />
      <TrainingManagementPagination {...pages} />
      <SceDensePagination page={1} pageCount={3} pageSize={25} totalItems={75} onPageChange={vi.fn()} />
      <section aria-label="Kommunikation">
        <VorlagenListToolbar canManage={false} />
        <CommunicationInboxBulkToolbar mailbox="INBOX" canManage={false} selectedCount={2} busy
          onArchive={vi.fn()} onRestoreToInbox={vi.fn()} onTrash={vi.fn()} onRestoreFromTrash={vi.fn()}
          onMarkRead={vi.fn()} onMarkUnread={vi.fn()} onStar={vi.fn()} onUnstar={vi.fn()} onClearSelection={vi.fn()} />
        <CommunicationAttachmentList attachments={[
          {id:"blocked", filename:"Dokument".repeat(10)+".txt", contentType:"text/plain", sizeBytes:100, downloadAvailable:false},
          {id:"example", filename:"Beispiel.txt", contentType:"text/plain", sizeBytes:200, downloadAvailable:true, previewAvailable:false},
        ]} />
      </section>
      <section aria-label="Verwaltung">
        <TenantList tenants={[{id:"one", name:"Beispielverein".repeat(7), key:"example".repeat(8),
          status:"ACTIVE", createdAt:"2026-12-01", updatedAt:"2026-12-10"}]} canManage={false} />
        <RoleAssignmentPanel initialMembers={[sampleMember]} roles={[]} />
        <EffectiveAccessViewer members={[sampleMember]} />
        <PersonForm mode="create" />
        <OrgUnitForm mode="create" />
      </section>
      <SeasonContextSelector seasons={[{key:"26/27",name:"Saison".repeat(12)},{key:"25/26",name:"2025/26"}]}
        selectedSeasonKey="26/27" basePath="/dashboard/events" />
      <section aria-label="Vereinsverzeichnis">
        <ClubDirectoryRow showArchivedScope club={{
          id:"example", name:"Musterverein".repeat(6), shortName:"FC Beispiel",alternativeName:null,
          teamCount:3, hasProviderMapping:false, archivedAt:"2026-12-01", logoUrl:null, source:"MANUAL",
        }} />
        <ClubForm mode="create" />
        <TeamForm mode="create" clubId="example" />
        <MergeClubForm survivingClub={{id:"example", name:"Beispiel".repeat(10),shortName:null,logoUrl:null}} />
      </section>
      <section aria-label="Kader">
        <PlayersList players={[]} />
        <TrainersList trainers={[]} />
        <PlayersList players={[{id:"p",name:"Spielerin".repeat(9),teamLabel:"Juniorinnen".repeat(8)}]} />
        <TrainersList trainers={[{id:"t",name:"Trainer".repeat(10),functionLabel:"Assistenz",isActive:false}]} />
      </section>
      <section aria-label="Fristen" className="max-w-[17rem] space-y-4">
        <TaskPriorityField disabled defaultValue="URGENT" />
        <TaskDeadlineFields timeZone="Europe/Zurich" dueAt={null} disabled />
        <TaskReminderFields timeZone="Europe/Zurich" disabled namePrefix="sample" values={{
          reminder1PresetKey: "CUSTOM", reminder2PresetKey: "CUSTOM",
          reminder1At: null, reminder2At: null,
        }} />
      </section>
      <section aria-label="CSV-Import"><EventImportUploader /></section>
      <section aria-label="Termine">
        <MatchEventCreateForm />
        <OtherEventCreateForm />
        <TournamentEventCreateForm />
        <TrainingEventCreateForm />
      </section>
      <section aria-label="Zuordnungen">
        <ProviderMappingDetail teamSeason={teamSeason} currentMappings={[]} canManage />
      </section>
      <section aria-label="Nur Ansicht">
        <ProviderMappingDetail teamSeason={teamSeason} currentMappings={[]} canManage={false} />
      </section>
      <section aria-label="Verlauf">
        <OrgMembershipHistoryView orgUnitId="unit" seasons={[{id:"one",name:"Saison".repeat(12),key:"2026/27",isActive:true}]}
          currentSeasonId="one" history={[]} />
      </section>
      <NotificationCenterClient filter="UNREAD" page={2} pageCount={3} totalCount={51} unreadCount={51}
        items={[{id:"notice", category:"REQUIREMENT", type:"REQUIREMENT_OVERDUE", unread:true, entityId:null,
          entityType:null, title:"Rückmeldung".repeat(8), body:"Beispiel", readAt:null, createdAt:"2026-12-21T08:00:00Z", href:"/example"}]} />
      <FinanceQuarterPeriodSlicer options={[0,1,2,3].map(index => ({
        index, label:"Quartal "+(index+1), compactLabel:"Q"+(index+1),
        startDateIso:"2026-01-01", endDateIso:"2026-12-31",
      }))} selectedIndex={1} onSelect={vi.fn()} ariaLabel="Quartal" useCompactLabels={false} />
      {[false,true].map(canManage => (
        <div key={String(canManage)} data-testid={canManage ? "manage-season" : "read-season"}>
          <SeasonRowCard id={String(canManage)} name={"Saison".repeat(10)} seasonKey="2025/26"
            isActive={false} currentStatus="VERGANGEN" currentStatusLabel="Vergangen"
            startDate="2025-07-01" endDate="2026-06-30" teamSeasonCount={3} eventCount={4}
            trainingPlanCount={0} canManage={canManage} canDelete={false} canRegisterTeams={false} />
        </div>
      ))}
      <TenantRolesOverviewDenseTable roles={[{
        id:"sample", name:roleName, description:null, isSystem:false, isArchived:false,
        userCount:2, permissionCount:4, updatedAt:new Date("2026-12-21"),
      }]} />
    </main>
  );
}

it.skipIf(!executablePath)("keeps deadlines, week navigation, team disclosures and role names usable", async () => {
  const css = await bundleStyles();
  const browser = await chromium.launch({ executablePath });
  try {
    const page = await browser.newPage({ serviceWorkers:"block", reducedMotion:"reduce" });
    await page.route("**/*", route => route.abort());
    await page.setContent("<!doctype html>" + fixture());
    await page.addStyleTag({content:css});
    for (const width of [320, 390, 768, 1024, 1440, 2560]) {
      await page.setViewportSize({width, height:900});
      for (const id of ["center-workspace-search", "center-period-previous", "center-period-next", "center-period-today",
        "personal-programme-team-sample", "personal-programme-filter-reset", "requirements-filter-search", "requirements-filter-status",
        "requirements-filter-sort", "requirements-filter-deadline", "weekplanner-previous-week", "weekplanner-next-week"]) {
        expect(await page.getByTestId(id).evaluate(el => el.getBoundingClientRect().height), id+" at "+width).toBeGreaterThanOrEqual(44);
      }
      expect(await page.getByTestId("personal-programme-team-sample").getAttribute("aria-pressed")).toBe("true");
      expect(await page.getByTestId("personal-programme-team-other").getAttribute("aria-pressed")).toBe("false");
      expect(await page.locator('a[href="/all"]').getAttribute("aria-current")).toBe("true");
      const search = page.getByRole("searchbox", {name:"Anmeldungen durchsuchen"});
      await search.focus();
      await page.keyboard.press("Tab");
      const opener = page.getByRole("button", {name:"Details öffnen für Alex "+applicant.lastName});
      expect(await opener.evaluate(el => document.activeElement === el && el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      const taskPages = page.getByRole("navigation", {name:"Aufgaben paginieren"});
      const trainingPages = page.getByRole("navigation", {name:"Trainings paginieren"});
      expect(await taskPages.locator('[aria-current="page"]').textContent()).toBe("Aktuelle Seite 3");
      expect(await taskPages.getByRole("link", {name:"Seite 3", exact:true}).count()).toBe(0);
      expect(await taskPages.getByRole("link", {name:"Nächste Seite"}).getAttribute("href")).toBe("/p4#aufgaben-result-count");
      expect(await trainingPages.locator('[aria-current="page"]').getAttribute("href")).toBe("/p3");
      for (const [nav, linkCount] of [[taskPages, 6], [trainingPages, 7]] as const) {
        expect(await nav.getByRole("link").evaluateAll((links, count) => links.length === count && links.every(el =>
          el.getBoundingClientRect().width >= 44 && el.getBoundingClientRect().height >= 44), linkCount)).toBe(true);
      }
      expect(await page.getByRole("button", {name:"Vorherige Seite",exact:true}).isDisabled()).toBe(true);
      const comms = page.getByRole("region",{name:"Kommunikation"});
      expect(await comms.getByRole("link", {name:"Neue Vorlage"}).count()).toBe(0);
      expect(await comms.getByRole("button",{name:"Archivieren"}).count()).toBe(0);
      expect(await comms.getByRole("button",{name:"Papierkorb"}).count()).toBe(0);
      expect(await comms.getByRole("button",{name:"Als gelesen", exact:true}).isDisabled()).toBe(true);
      expect(await comms.getByRole("searchbox",{name:"Vorlagen suchen"}).evaluate(el => el.clientHeight)).toBeGreaterThanOrEqual(42);
      expect(await comms.getByRole("link").count()).toBe(1);
      expect(await comms.getByRole("link").getAttribute("href")).toBe("/api/communication/attachments/example/download");
      const admin = page.getByRole("region",{name:"Verwaltung"});
      expect(await admin.getByRole("button",{name:"Archivieren"}).count()).toBe(0);
      // Assignment retains its selected member; effective access must await an explicit selection.
      expect(await admin.getByRole("button",{name:/Sam Beispiel/, pressed:true}).count()).toBe(1);
      expect(await admin.getByRole("button",{name:/Sam Beispiel/, pressed:false}).count()).toBe(1);
      for (const name of ["Vorname *", "Nachname *", "Anzeigename", "Geburtsdatum", "E-Mail", "Telefon",
        "Interne Notizen", "Name *", "Typ", "Übergeordnete Einheit", "Beschreibung"]) {
        expect(await admin.getByLabel(name,{exact:true}).count(), name).toBe(1);
      }
      const directory = page.getByRole("region", {name:"Vereinsverzeichnis"});
      const names = directory.getByLabel("Name *", {exact:true});
      expect(await names.count()).toBe(2);
      expect(await names.evaluateAll(fields => new Set(fields.map(field => field.id)).size)).toBe(2);
      for (const label of ["Kurzname", "Alternativname"]) {
        expect(await directory.getByLabel(label, {exact:true}).count()).toBe(2);
      }
      for (const label of ["Website", "Ort / Adresse", "Notizen"]) {
        expect(await directory.getByLabel(label, {exact:true}).count()).toBe(1);
      }
      expect(await directory.getByLabel("Kategorie / Altersgruppe").count()).toBe(1);
      expect(await directory.getByTestId("merge-primary-cta").isDisabled()).toBe(true);
      expect(await directory.getByTestId("vereine-club-row-example").getAttribute("href")).toBe("/dashboard/vereine/example");
      const roster = page.getByRole("region", {name:"Kader"});
      expect(await roster.getByText("Übersicht in Vorbereitung").count()).toBe(2);
      expect(await roster.locator("h3").evaluateAll(els => els.length === 2 && els.every(el =>
        el.scrollWidth <= el.clientWidth + 1)), "roster at " + width).toBe(true);
      const dates = page.getByRole("region", { name: "Fristen" });
      expect(await dates.getByLabel("Priorität").inputValue()).toBe("URGENT");
      for (const part of ["Fälligkeit", "1. Erinnerung", "2. Erinnerung"]) {
        for (const field of ["Datum", "Uhrzeit"]) {
          const item = dates.getByLabel(part + " · " + field, { exact: true });
          expect(await item.isDisabled()).toBe(true);
          expect(await item.evaluate(el => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
        }
      }
      expect(await dates.locator('[name="samplereminder2Preset"]').inputValue()).toBe("CUSTOM");
      expect(await dates.evaluate(el => el.scrollWidth <= el.clientWidth + 1), "deadline width " + width).toBe(true);
      const season = page.getByTestId("season-option-26/27");
      expect(await season.getAttribute("aria-current")).toBe("true");
      expect(await season.getAttribute("href")).toBe("/dashboard/events?season=26%2F27");
      expect(await season.evaluate(el => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
      const csv = page.getByRole("region", { name: "CSV-Import" });
      expect(await csv.getByLabel("CSV-Datei").getAttribute("accept")).toBe(".csv");
      expect(await csv.getByRole("button", { disabled: true }).count()).toBe(2);
      const forms = page.getByRole("region", { name: "Termine" });
      for (const label of ["Start", "Ende"]) {
        expect(await forms.getByLabel(label, { exact: true }).count()).toBe(4);
        expect(await forms.getByLabel(label + " (24 h)", { exact: true }).count()).toBe(4);
      }
      expect(await forms.getByRole("group", { name: "Sichtbarkeit nach Freigabe" }).count()).toBe(4);
      const submit = forms.locator('button[type="submit"]');
      expect(await submit.count()).toBe(4);
      expect(await submit.evaluateAll(buttons => buttons.every(button =>
        button.matches(":disabled") && button.getBoundingClientRect().height >= 44 &&
        button.scrollWidth <= button.clientWidth + 1)), "event actions at " + width).toBe(true);
      const mappings = page.getByRole("region",{name:"Zuordnungen"});
      expect(await mappings.getByLabel("Anbieter",{exact:true}).inputValue()).toBe("SFV");
      expect(await mappings.getByLabel(/Wettbewerb/).count()).toBe(1);
      expect(await page.getByRole("region",{name:"Nur Ansicht"}).getByRole("combobox").count()).toBe(0);
      const history = page.getByRole("region",{name:"Verlauf"});
      expect(await history.getByLabel("Saison",{exact:true}).inputValue()).toBe("one");
      expect(await history.getByLabel("Status",{exact:true}).count()).toBe(1);
      const pager = page.getByRole("navigation", {name:"Benachrichtigungsseiten"});
      expect(await pager.getByRole("link", {name:"Weiter"}).getAttribute("href")).toBe("/dashboard/notifications?view=unread&page=3");
      expect(await pager.getByRole("link", {name:"Zurück"}).getAttribute("href")).toBe("/dashboard/notifications?view=unread&page=1");
      const quarters = page.getByRole("radiogroup", {name:"Quartal"});
      expect(await quarters.getByRole("radio", {checked:true}).innerText()).toBe("Quartal 2");
      expect(await quarters.getByRole("radio").evaluateAll(els =>
        els.every(el => el.getBoundingClientRect().height >= 44 && el.getBoundingClientRect().right <= window.innerWidth))).toBe(true);
      expect(await page.getByTestId("read-season").getByRole("button").count()).toBe(0);
      const manager = page.getByTestId("manage-season");
      expect(await manager.getByRole("button", {name:"Bearbeiten"}).count()).toBe(1);
      expect(await manager.getByRole("button", {name:"Löschen"}).count()).toBe(0);
      const list = page.getByTestId("requirements-list");
      expect(await list.getByText("Überfällig", {exact:true}).evaluateAll(els => els.filter(el => el.getClientRects().length).length)).toBe(1);
      const summary = page.getByTestId("team-cockpit-header-bar").locator("summary");
      const controls = page.getByTestId("team-cockpit-header-bar").getByRole("switch");
      expect(await controls.count()).toBe(0);
      await summary.press("Enter");
      await controls.nth(1).waitFor({ state: "visible" });
      expect(await controls.count()).toBe(2);
      for (const control of await controls.all()) expect(await control.isDisabled()).toBe(true);
      expect(await controls.nth(0).getAttribute("aria-checked")).toBe("true");
      expect(await controls.nth(1).getAttribute("aria-checked")).toBe("false");
      await summary.press("Space");
      await controls.first().waitFor({ state: "hidden" });
      expect(await controls.count()).toBe(0);
      expect(await page.locator('a[href="/dashboard/administration/roles/sample"]:visible').count()).toBe(1);
      expect(await page.getByText(roleName, {exact:true}).evaluateAll(els =>
        els.some(el => el.clientWidth > 0 && el.scrollWidth <= el.clientWidth + 1)), "role name at "+width).toBe(true);
      expect(await list.evaluate(el => el.getBoundingClientRect().width - el.parentElement!.clientWidth), "list at "+width).toBeLessThanOrEqual(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), "page at "+width).toBeLessThanOrEqual(width);
    }
  } finally {
    await browser.close();
  }
}, 60000);
