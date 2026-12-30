// @vitest-environment jsdom
import { useRef, useState } from "react";
import MediaLibraryDAM from "@/components/admin/media/MediaLibraryDAM";
import ReusableComponentsLibrary from "@/components/admin/reusable-components/ReusableComponentsLibrary";
import { InboardCard } from "@/components/infoboard/v2/InboardCard";
import { SceOverflowMenu, SceOverflowMenuItem } from "@/components/sce/actions/SceOverflowMenu";
import { SceDataTable, SceDataTableBody, SceDataTableCell } from "@/components/sce/dense/SceDataTable";
import { SceDataTableRow } from "@/components/sce/dense/SceDataTableRow";
import { SceDenseGridRow } from "@/components/sce/dense/SceDenseGridRow";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SponsorOrganisationWorkspace } from "@/components/admin/sponsoring/SponsorOrganisationWorkspace";
import { PersonalDayAgenda } from "@/components/ui/dashboard/PersonalDayAgenda";
import PersonContactTab from "@/components/admin/persons/PersonContactTab";
import { useRosterFilter } from "@/components/admin/teams/roster/useRosterFilter";
import TeamTrainerAssignmentOnlyPanel from "@/components/admin/teams/roster/TeamTrainerAssignmentOnlyPanel";
import NotificationPreferencesSection from "@/components/admin/notifications/NotificationPreferencesSection";
import NotificationCenterClient from "@/components/admin/notifications/NotificationCenterClient";
import messages from "@/messages/de.json";

vi.mock("@/components/admin/persons/ImportedGuardianSuggestions", () => ({ ImportedGuardianSuggestions: () => null }));
vi.mock("@/components/admin/persons/PersonImportedContacts", () => ({ PersonImportedContacts: () => null }));
vi.mock("next/navigation", () => ({ useRouter: () => ({refresh:vi.fn()}) }));
vi.mock("@/components/sce/navigation/IntentLink", () => ({
  default: ({href, children}: React.ComponentProps<"a">) => <a href={href}>{children}</a>,
}));

const request = vi.fn(() => { throw new Error("Unexpected network request"); });
beforeEach(() => {
  request.mockClear();
  vi.stubGlobal("fetch", request);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
  expect(request).not.toHaveBeenCalled();
});

function sponsor(canManage: boolean) {
  return <SponsorOrganisationWorkspace canManage={canManage} categories={[]}
    organisation={{
      id:"example", name:"Beispiel AG", logoUrl:null, category:null, categoryId:null,
      notes:"Synthetische Notiz", status:"ACTIVE", contacts:[{
        id:"contact", firstName:"Alex", lastName:"Beispiel", email:null, phone:null,
        isActive:true, isPrimary:false,
      }],
    }}
    contracts={[{id:"sample", status:"DRAFT", startDate:"2026-12-21",
      endDate:null, cancellationNoticeDays:null, internalNotes:null}]} />;
}

it("opens the directory shortcut only for a manager and focuses the empty contact field", () => {
  window.history.replaceState(null, "", "#neuer-kontakt");
  const {unmount} = render(sponsor(false));
  expect(screen.getByText("Synthetische Notiz")).toBeVisible();
  expect(screen.getByText("21.12.2026")).toHaveAttribute("datetime", "2026-12-21");
  expect(screen.getByText(/– offen/)).toBeVisible();
  expect(screen.queryByText("Stammdaten bearbeiten")).toBeNull();
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(screen.queryByText("Neuer Kontakt")).toBeNull();
  expect(screen.queryByText("Neuer Vertrag")).toBeNull();
  expect(screen.queryByRole("button", {name:/Bearbeiten/})).toBeNull();
  unmount();
  render(sponsor(true));
  const field = screen.getByRole("textbox", {name:"Vorname"});
  expect(field.closest("details")?.open).toBe(true);
  expect(field).toHaveFocus();
  expect(field).toHaveValue("");
});

it("moves keyboard focus to the chosen editor and returns it on cancel", async () => {
  const user = userEvent.setup();
  render(sponsor(true));
  for (const [name,label,role] of [
    ["Bearbeiten: Kontakt Alex Beispiel", "Kontakt bearbeiten", "textbox"],
    ["Bearbeiten: Vertrag ab 21.12.2026", "Vertrag bearbeiten", "combobox"],
  ] as const) {
    const trigger = screen.getByRole("button", {name});
    trigger.focus();
    await user.keyboard("{Enter}");
    const editor = within(screen.getByRole("group", {name:label}));
    expect(editor.getAllByRole(role)[0]).toHaveFocus();
    editor.getByRole("button", {name:"Abbrechen"}).focus();
    await user.keyboard("{Enter}");
    expect(trigger).toHaveFocus();
    expect(screen.queryByRole("group", {name:label})).toBeNull();
  }
});

it("keeps today and the selected date distinct after keyboard navigation", async () => {
  const user = userEvent.setup();
  const days = Array.from({length:7}, (_,i) => ({
    key:"2026-12-"+(21+i), weekday:["Mo","Di","Mi","Do","Fr","Sa","So"][i]!, label:"Tag "+i,
  }));
  render(<NextIntlClientProvider locale="de" messages={messages} timeZone="Europe/Zurich">
    <PersonalDayAgenda days={days} groups={[]} timeLabelById={{}} />
  </NextIntlClientProvider>);
  const today = screen.getByRole("button", {name:"Tag 0 · 0"});
  today.focus();
  await user.tab();
  await user.keyboard("{Enter}");
  expect(today).toHaveAttribute("aria-current", "date");
  expect(today).toHaveAttribute("aria-pressed", "false");
  expect(screen.getByRole("button",{name:"Tag 1 · 0"})).toHaveAttribute("aria-pressed","true");
  expect(screen.getByTestId("personal-programme-empty")).toBeVisible();
});

it("navigates overflow actions without activating them and restores focus on Escape", async () => {
  const action = vi.fn();
  function Row() {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLButtonElement>(null);
    return (
      <SceOverflowMenu open={open} onOpenChange={setOpen} anchorRef={ref}
        triggerLabel="Aktionen" triggerIcon="…" menuLabel="Vereinsaktionen">
        <SceOverflowMenuItem label="Ansehen" icon="A" onSelect={action} />
        <button type="button" role="menuitem" disabled>Gesperrt</button>
        <SceOverflowMenuItem label="Bearbeiten" icon="B" onSelect={action} />
      </SceOverflowMenu>
    );
  }
  const user = userEvent.setup();
  render(<Row />);
  const trigger = screen.getByRole("button", { name: "Aktionen" });
  trigger.focus();
  await user.keyboard("{ArrowUp}");
  const last = await screen.findByRole("menuitem", { name: "Bearbeiten" });
  const first = screen.getByRole("menuitem", { name: "Ansehen" });
  expect(document.activeElement).toBe(last);
  await user.keyboard("{ArrowDown}");
  expect(document.activeElement).toBe(first);
  await user.keyboard("{ArrowDown}");
  expect(document.activeElement).toBe(last);
  await user.keyboard("{Home}");
  expect(document.activeElement).toBe(first);
  await user.keyboard("{End}");
  expect(document.activeElement).toBe(last);
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("menu")).toBeNull();
  expect(document.activeElement).toBe(trigger);
  expect(action).not.toHaveBeenCalled();
});

it("keeps keyboard and pointer actions inside a table row independent of opening the row", async () => {
  const open = vi.fn();
  const edit = vi.fn();
  const user = userEvent.setup();
  render(
    <SceDataTable aria-label="Beispieldaten">
      <SceDataTableBody>
        <SceDataTableRow onClick={open}>
          <SceDataTableCell>Beispiel AG</SceDataTableCell>
          <SceDataTableCell>
            <button type="button" onClick={edit}>Bearbeiten</button>
          </SceDataTableCell>
        </SceDataTableRow>
      </SceDataTableBody>
    </SceDataTable>,
  );
  await user.tab();
  expect(document.activeElement).toBe(screen.getByRole("region", { name: "Beispieldaten" }));
  await user.tab();
  expect(document.activeElement).toBe(screen.getByRole("row"));
  await user.keyboard("{Enter}");
  expect(open).toHaveBeenCalledTimes(1);
  await user.tab();
  await user.keyboard("{Enter}");
  await user.click(screen.getByRole("button", { name: "Bearbeiten" }));
  expect(edit).toHaveBeenCalledTimes(2);
  expect(open).toHaveBeenCalledTimes(1);
  await user.click(screen.getByText("Beispiel AG"));
  expect(open).toHaveBeenCalledTimes(2);
});

it("keeps grid buttons separate from row selection", async () => {
  const open = vi.fn();
  const action = vi.fn();
  const user = userEvent.setup();
  render(
    <SceDenseGridRow gridClassName="md:grid-cols-2" onActivate={open} activateLabel="Details">
      <span>Beispiel</span>
      <button type="button" onClick={action}>Bearbeiten</button>
    </SceDenseGridRow>,
  );
  await user.tab();
  await user.keyboard("{Enter}");
  await user.tab();
  await user.keyboard("{Enter}");
  expect(action).toHaveBeenCalledTimes(1);
  expect(open).toHaveBeenCalledTimes(1);
});

it("moves focus across the agenda window without changing the meaning of today", async () => {
  const user = userEvent.setup();
  const days = Array.from({ length: 14 }, (_, i) => ({
    key: "2026-12-" + (10 + i), weekday: "Mo", label: "Tag " + i,
  }));
  render(<NextIntlClientProvider locale="de" messages={messages} timeZone="Europe/Zurich">
    <PersonalDayAgenda days={days} groups={[]} timeLabelById={{}} />
  </NextIntlClientProvider>);
  const day = (i: number) => screen.getByRole("button", { name: "Tag " + i + " · 0" });
  day(6).focus();
  await user.keyboard("{ArrowRight}");
  expect(day(7)).toHaveFocus();
  expect(day(7)).toHaveAttribute("aria-pressed", "true");
  await user.keyboard("{End}{ArrowRight}");
  expect(day(13)).toHaveFocus();
  await user.keyboard("{ArrowLeft}");
  expect(day(12)).toHaveFocus();
  await user.keyboard("{Home}{ArrowLeft}");
  expect(day(0)).toHaveFocus();
  expect(day(0)).toHaveAttribute("aria-current", "date");
});

it("only shows guardian and emergency controls for the authorised contact role", async () => {
  const person = { id: "fixture", tenantId: "example" } as React.ComponentProps<typeof PersonContactTab>["person"];
  function contacts(view: boolean, manage: boolean) {
    return <PersonContactTab person={person} canManage={false} canDelete={false}
      canViewContact={view} canManageContact={manage} />;
  }
  const { rerender } = render(contacts(false, false));
  expect(screen.getByText(/Keine Zugriffsberechtigung für Kontaktbeziehungen/)).toBeVisible();
  expect(request).not.toHaveBeenCalled();
  const get = vi.fn(async (path: string, options: RequestInit) => {
    if ((options.method ?? "GET") !== "GET") throw new Error("Write attempted");
    if (path === "/api/people/fixture/guardians") return {
      ok: true, json: async () => ({ relationships: [{
        id: "relation", relationshipType: "LEGAL_GUARDIAN", isPrimary: true, notes: null,
        guardianPerson: { id: "guardian", firstName: "Alex", lastName: "Muster", imageUrl: null,
          email: "guardian@example.invalid", phone: null },
      }] }),
    };
    if (path === "/api/people/fixture/emergency-contacts") return {
      ok: true, json: async () => ({ contacts: [{
        id: "emergency", firstName: "Kim", lastName: "Beispiel", priority: 0, phone: "000",
        email: "emergency@example.invalid",
      }] }),
    };
    throw new Error("Unknown fixture");
  });
  vi.stubGlobal("fetch", get);
  rerender(contacts(true, false));
  expect(await screen.findByText("guardian@example.invalid")).toBeVisible();
  expect(await screen.findByText("emergency@example.invalid")).toBeVisible();
  expect(screen.queryByRole("button", { name: /Bearbeiten|Löschen|entfernen|Hinzufügen/ })).toBeNull();
  rerender(contacts(true, true));
  expect(screen.getByRole("button", { name: "Verknüpfung entfernen · Alex Muster" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Löschen · Kim Beispiel" })).toBeVisible();
  expect(get).toHaveBeenCalledTimes(2);
  rerender(contacts(false, false));
  expect(screen.queryByText("guardian@example.invalid")).toBeNull();
  expect(screen.queryByText("emergency@example.invalid")).toBeNull();
});

it("lets staff search the roster and reset an empty result without changing assignments", async () => {
  const user = userEvent.setup();
  const entries = Array.from({ length: 8 }, (_, index) => ({
    status: index === 0 ? "INACTIVE" : "ACTIVE",
    person: { firstName: "Alex", lastName: "Müller", displayName: null },
    shirtNumber: index + 1,
  }));
  function Sample() {
    const { controls, results } = useRosterFilter(entries, [
      { value:"ACTIVE", label:"Aktiv" }, { value:"INACTIVE", label:"Inaktiv" },
    ], "Spieler");
    return <>{controls}<p>{results.length} Treffer</p></>;
  }
  render(<Sample />);
  await user.type(screen.getByRole("searchbox"), "muller #1");
  expect(screen.getByText("1 Treffer")).toBeVisible();
  await user.selectOptions(screen.getByRole("combobox"), "ACTIVE");
  expect(screen.getByText("Keine Treffer")).toBeVisible();
  await user.click(screen.getByRole("button", { name:"Filter zurücksetzen" }));
  expect(screen.getByText("8 Treffer")).toBeVisible();
});

it("names each suggested trainer action and keeps it hidden from readers", () => {
  const onAdd = vi.fn();
  const props = { suggestions:[{ functionKey:"TRAINER", person:{
    id:"a", firstName:"Alex", lastName:"Beispiel", displayName:null, email:null, phone:null, isTrainer:true,
  } }], seasonLabel:"2026/27", addingPersonId:null, onAdd };
  const { rerender } = render(<TeamTrainerAssignmentOnlyPanel {...props} canManage={false} />);
  expect(screen.getByText("Alex Beispiel")).toBeVisible();
  expect(screen.queryByRole("button")).toBeNull();
  rerender(<TeamTrainerAssignmentOnlyPanel {...props} canManage />);
  expect(screen.getByRole("button", {name:"Zum Trainerteam hinzufügen · Alex Beispiel"})).toBeVisible();
  expect(onAdd).not.toHaveBeenCalled();
});

it("clears a notification search and preserves both channel settings without saving", async () => {
  const user = userEvent.setup();
  render(<NotificationPreferencesSection initialPreferences={[
    { notificationType:"TASK_ASSIGNED", inAppEnabled:true, emailEnabled:false, pushEnabled:false },
    { notificationType:"TASK_DUE_SOON", inAppEnabled:false, emailEnabled:true, pushEnabled:false },
  ]} />);
  const field = screen.getByRole("searchbox", {name:"Ereignisse suchen"});
  await user.type(field, "fällig");
  expect(screen.getAllByRole("rowheader")).toHaveLength(1);
  expect(screen.getByRole("rowheader", {name:"Aufgabe bald fällig"})).toBeVisible();
  await user.type(field, "xyz");
  await user.click(screen.getByRole("button", {name:"Suche zurücksetzen"}));
  expect(field).toHaveFocus();
  expect(screen.getAllByRole("rowheader")).toHaveLength(2);
  expect(screen.getByRole("switch", {name:"E-Mail für Neue Aufgabe"})).toHaveAttribute("aria-checked", "false");
  expect(screen.getByRole("switch", {name:"In-App für Neue Aufgabe"})).toHaveAttribute("aria-checked", "true");
});

it("keeps unread inbox context on both pagination links", () => {
  render(<NotificationCenterClient filter="UNREAD" page={2} pageCount={3} totalCount={43} unreadCount={43} items={[{
    id:"one", type:"TASK_ASSIGNED", category:"TASK", title:"Spielplan", body:"Bitte prüfen",
    href:"/dashboard/aufgaben", unread:true, createdAt:"2026-12-12T08:00:00Z",
    readAt:null, entityId:null, entityType:null,
  }]} />);
  const filters = within(screen.getByRole("navigation", {name:"Benachrichtigungen filtern"}));
  expect(filters.getByRole("link", {name:"Ungelesen"})).toHaveAttribute("aria-current", "page");
  const pages = within(screen.getByRole("navigation", {name:"Benachrichtigungsseiten"}));
  expect(pages.getByRole("link", {name:"Zurück"})).toHaveAttribute("href", "/dashboard/notifications?view=unread&page=1");
  expect(pages.getByRole("link", {name:"Weiter"})).toHaveAttribute("href", "/dashboard/notifications?view=unread&page=3");
  expect(screen.getByRole("link", {name:"Spielplan"})).toHaveAttribute("href", "/dashboard/aufgaben");
});

it("keeps display deletion conditional and returns focus without changing the display", async () => {
  const user = userEvent.setup();
  const action = vi.fn();
  const board = {
    tenantId:"synthetic", headerSubtitleEnabled:true, announcementEnabled:false,
    anlageplanJson:null, anlageplanBackgroundUrl:null,
    id:"draft", name:"Beispielanzeige", slug:"anzeige", status:"DRAFT" as const,
    templateType:"TAGESUEBERSICHT", displayTheme:"DARK", sortOrder:0,
    createdAt:new Date(0), updatedAt:new Date(0),
  };
  const props = {board, onDuplicate:action, onToggleStatus:action};
  const view = render(<InboardCard {...props} />);
  const trigger = screen.getByRole("button", {name:"Mehr Optionen · Beispielanzeige"});
  await user.click(trigger);
  expect(await screen.findByRole("menuitem", {name:"URL kopieren"})).toBeTruthy();
  expect(screen.queryByRole("menuitem", {name:"Endgültig löschen"})).toBeNull();
  await user.keyboard("{Escape}");
  expect(document.activeElement).toBe(trigger);
  view.rerender(<InboardCard {...props} onDelete={action} />);
  await user.keyboard("{ArrowUp}");
  const last = await screen.findByRole("menuitem", {name:"Endgültig löschen"});
  expect(document.activeElement).toBe(last);
  await user.keyboard("{Escape}");
  expect(document.activeElement).toBe(trigger);
  expect(action).not.toHaveBeenCalled();
});

it("offers history for each component and excludes archive for archived content", async () => {
  const user = userEvent.setup();
  const entry = {
    id:"a", type:"RICH_TEXT", title:"Vereinstext", slug:"verein", updatedAt:"2026-12-12T08:00:00Z",
    publishStatus:"DRAFT", approvalStatus:"DRAFT", config:{}, archivedAt:null,
  };
  const get = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method && init.method !== "GET") throw Error("Unexpected write");
    if (url.startsWith("/api/reusable-components/usage-counts?")) return Response.json({counts:{a:1,b:0}});
    if (url === "/api/reusable-components?") return Response.json({
      components:[entry, {...entry, id:"b", title:"Alte Fassung", slug:"alt", archivedAt:entry.updatedAt}],
    });
    throw Error("Unexpected request");
  });
  vi.stubGlobal("fetch", get);
  render(<ReusableComponentsLibrary />);
  const first = await screen.findByRole("button", {name:"Mehr Aktionen · Vereinstext"});
  await user.click(first);
  const history = await screen.findByRole("menuitem", {name:"Versionshistorie"});
  expect(history.getAttribute("href")).toBe("/dashboard/website/components/a/edit?tab=history#component-details");
  expect(screen.getByRole("menuitem", {name:"Archivieren"})).toBeTruthy();
  await user.keyboard("{Escape}");
  expect(document.activeElement).toBe(first);
  await user.click(screen.getByRole("button", {name:"Mehr Aktionen · Alte Fassung"}));
  expect(await screen.findByRole("menuitem", {name:"Versionshistorie"})).toBeTruthy();
  expect(screen.queryByRole("menuitem", {name:"Archivieren"})).toBeNull();
  await user.keyboard("{Escape}");
  expect(get.mock.calls.every(([,init]) => !init?.method || init.method === "GET")).toBe(true);
});

it("opens media details from a list and returns focus to the same file with read-only fixtures", async () => {
  const user = userEvent.setup();
  const asset = {
    id:"synthetic", filename:"Testclip.mp4", type:"VIDEO", status:"ACTIVE",
    mimeType:"video/mp4", tags:[], sizeBytes:100, createdAt:"2026-12-12T08:00:00Z",
  };
  const get = vi.fn(async (url:string, init?: RequestInit) => {
    if (init?.method && init.method !== "GET") throw Error("Unexpected write");
    if (url === "/api/media/folders") return Response.json({folders:[]});
    if (url === "/api/media/tags") return Response.json({tags:[]});
    if (url === "/api/media?limit=200") return Response.json({assets:[asset],meta:{total:1}});
    if (url === "/api/media/synthetic?archived=1") return Response.json({asset});
    throw Error("Unexpected request");
  });
  vi.stubGlobal("fetch", get);
  vi.stubGlobal("matchMedia", () => ({matches:true}));
  render(<MediaLibraryDAM />);
  await user.click(screen.getByRole("button", {name:"Listenansicht"}));
  const file = await screen.findByRole("button", {name:"Details · Testclip.mp4"}, {timeout:3000});
  await user.click(file);
  const close = await screen.findByRole("button", {name:"Mediendetails schliessen"});
  expect(document.activeElement).toBe(screen.getByRole("region", {name:"Mediendetails"}));
  await user.click(close);
  await vi.waitFor(() => expect(document.activeElement).toBe(file));
  expect(screen.queryByRole("region", {name:"Mediendetails"})).toBeNull();
  expect(get.mock.calls.every(([,init]) => !init?.method || init.method === "GET")).toBe(true);
});
