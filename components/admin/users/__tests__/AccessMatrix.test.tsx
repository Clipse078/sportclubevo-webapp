// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { editableKeys, type Review } from "@/lib/permissions/access-matrix";
import { domainCapabilityReview } from "@/lib/permissions/domain-access-policy";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import AccessMatrix from "../AccessMatrix";

const actions = vi.hoisted(() => ({ assignUnitAccess: vi.fn(), changeUnitScope: vi.fn(), changeTenantAdmin: vi.fn(), readAccessMatrix: vi.fn(), saveAccessMatrix: vi.fn() }));
vi.mock("@/lib/permissions/access-matrix-actions", () => actions);
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const users = ["Ada Beispiel", "Test Leitung"].map((name, i) => ({
  name, email: "test" + i + "@example.invalid", userId: "id-" + i,
}));
const review: Review = {
  tenantId: "club", userId: "id-0", role: "USER", revision: "v1", editable: editableKeys,
  current: [], individual: [], installed: [...editableKeys, P.TEAMS_DELETE], separate: [P.TEAMS_DELETE], scopedAssignments: [{ unit: "Testgruppe", includesChildren: true }], history: [],
};
beforeEach(() => {
  vi.resetAllMocks();
  actions.readAccessMatrix.mockResolvedValue({ review });
});
afterEach(cleanup);

async function open() {
  const user = userEvent.setup();
  render(<AccessMatrix users={users} tenantId="club">Verzeichnis</AccessMatrix>);
  expect(actions.readAccessMatrix).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Zugriffsrechte" }));
  await user.click(screen.getByText("Ada Beispiel"));
  return user;
}

test("keyboard changes are reviewed before any save and restricted rights remain separate", async () => {
  actions.saveAccessMatrix.mockResolvedValue({ review: {
    ...review, current: [P.TRAININGS_VIEW, P.TRAININGS_MANAGE], revision: "v2",
  } });
  const user = await open();
  expect(actions.readAccessMatrix).toHaveBeenCalledWith("club", "id-0");
  expect((await screen.findByRole("switch", { name: "Teams · Verwalten" })).hasAttribute("disabled")).toBe(true);
  expect(screen.getByText(/separate Prüfung wegen Mitteilungsversand/)).toBeTruthy();
  const manage = await screen.findByRole("switch", { name: "Trainings · Verwalten" });
  manage.focus();
  await user.keyboard(" ");
  expect(screen.getByRole("switch", { name: "Trainings · Lesen" }).getAttribute("aria-checked")).toBe("true");
  expect(screen.getByRole("button", { name: /Test Leitung/ }).hasAttribute("disabled")).toBe(true);
  await user.click(screen.getByText("Änderungen prüfen"));
  expect(screen.getByText("Erlauben · Trainings · Lesen")).toBeTruthy();
  expect(screen.getByText("Erlauben · Trainings · Verwalten")).toBeTruthy();
  expect(actions.saveAccessMatrix).not.toHaveBeenCalled();
  await user.click(screen.getByText("Verbindlich speichern"));
  expect(actions.saveAccessMatrix).toHaveBeenCalledExactlyOnceWith(
    "club", "id-0", "v1", [P.TRAININGS_VIEW, P.TRAININGS_MANAGE],
  );
  expect(await screen.findByText("Änderungen gespeichert")).toBeTruthy();
  await user.click(screen.getByText("Effektiver Zugriff"));
  await user.click(screen.getByText(/Zuordnungen zu Organisationseinheiten/));
  expect(screen.getByText("Testgruppe")).toBeTruthy();
  expect(screen.getByText("Inklusive Untereinheiten")).toBeTruthy();
  await user.type(screen.getByLabelText("Separate Rechte suchen"), "Teams");
  expect(screen.getByText("Teams dauerhaft löschen").parentElement?.textContent).toContain("Ja · Rolle");
  expect(screen.queryByRole("switch")).toBeNull();
});

test("discard, filtering and protected administrator view do not write", async () => {
  const user = await open();
  await user.click(await screen.findByRole("switch", { name: "Trainings · Lesen" }));
  await user.click(screen.getByText("Verwerfen"));
  await user.type(screen.getByLabelText("Benutzer suchen"), "Leitung");
  actions.readAccessMatrix.mockResolvedValue({ review: {
    ...review, userId: "id-1", role: "TENANT_ADMIN", editable: [],
  } });
  await user.click(screen.getByText("Test Leitung"));
  expect(await screen.findByText("Tenant Admin")).toBeTruthy();
  expect(screen.getAllByRole("switch").every(el => el.hasAttribute("disabled"))).toBe(true);
  expect(actions.saveAccessMatrix).not.toHaveBeenCalled();
});

test("stale saves require a fresh review, foreign response never renders", async () => {
  actions.saveAccessMatrix.mockResolvedValue({ error: "Neu prüfen" });
  const user = await open();
  await user.click(await screen.findByRole("switch", { name: "Teams · Lesen" }));
  await user.click(screen.getByText("Änderungen prüfen"));
  await user.click(screen.getByText("Verbindlich speichern"));
  expect((await screen.findByRole("alert")).textContent).toBe("Neu prüfen");
  actions.readAccessMatrix.mockResolvedValue({ review: { ...review, tenantId: "other" } });
  await user.click(screen.getByText("Neu laden"));
  expect((await screen.findByRole("alert")).textContent).toContain("Auswahl");
  expect(screen.queryByRole("switch")).toBeNull();
  expect(actions.saveAccessMatrix).toHaveBeenCalledTimes(1);
});

test("a tab change keeps unfinished directory input without loading any grants", async () => {
  const user = userEvent.setup();
  render(<AccessMatrix users={users} tenantId="club"><input aria-label="Einladung" /></AccessMatrix>);
  await user.type(screen.getByRole("textbox", { name: "Einladung" }), "Test");
  await user.click(screen.getByRole("button", { name: "Zugriffsrechte" }));
  expect(screen.queryByRole("textbox", { name: "Einladung" })).toBeNull();
  await user.click(screen.getByRole("button", { name: "Konten & Einladungen" }));
  expect(screen.getByDisplayValue("Test")).toBeTruthy();
  expect(actions.readAccessMatrix).not.toHaveBeenCalled();
  expect(actions.saveAccessMatrix).not.toHaveBeenCalled();
});

test("a template adds only the listed reads, preserves draft edits and requires review", async () => {
  const user = await open();
  await user.click(await screen.findByRole("switch", { name: "Aufgaben · Lesen" }));
  await user.click(screen.getByText("Vorlagen für Leserechte"));
  await user.click(screen.getByRole("button", { name: "Spielbetrieb lesen zum Entwurf hinzufügen" }));
  expect(screen.getByRole("switch", { name: "Teams · Verwalten" }).getAttribute("aria-checked")).toBe("false");
  await user.click(screen.getByText("Änderungen prüfen"));
  for (const name of ["Teams", "Trainings", "Veranstaltungen", "Aufgaben"]) {
    expect(screen.getByText("Erlauben · " + name + " · Lesen")).toBeTruthy();
  }
  expect(actions.saveAccessMatrix).not.toHaveBeenCalled();
});

test("a locked permission prevents partial template application", async () => {
  actions.readAccessMatrix.mockResolvedValue({ review: {
    ...review, editable: editableKeys.filter(key => key !== P.TRAININGS_VIEW),
  } });
  const user = await open();
  await user.click(await screen.findByText("Vorlagen für Leserechte"));
  expect(screen.queryByRole("button", { name: "Spielbetrieb lesen zum Entwurf hinzufügen" })).toBeNull();
  expect(screen.getByText("Gesperrte oder abgewählte Rechte")).toBeTruthy();
  expect(actions.saveAccessMatrix).not.toHaveBeenCalled();
});

test("copy previews eligible rights only, preserves denied rights and never saves automatically", async () => {
  actions.readAccessMatrix.mockResolvedValueOnce({ review: { ...review, individual: [P.TRAININGS_VIEW] } })
    .mockResolvedValueOnce({ review: { ...review, userId: "id-1",
      current: [P.TEAMS_VIEW, P.TEAMS_MANAGE, P.TRAININGS_VIEW, P.TRAININGS_MANAGE, P.TEAMS_DELETE] } });
  const user = await open();
  await user.click(await screen.findByText("Rechte von einer Person übernehmen"));
  await user.selectOptions(screen.getByLabelText("Vorlage von Person"), "id-1");
  await user.click(await screen.findByText("Auswahl zum Entwurf hinzufügen"));
  await user.click(screen.getByText("Änderungen prüfen"));
  expect(screen.getAllByText(/^Erlauben/).map(node => node.textContent)).toEqual([
    "Erlauben · Teams · Lesen",
  ]);
  expect(actions.saveAccessMatrix).not.toHaveBeenCalled();
});

test.each([{ tenantId: "foreign" }, { userId: "wrong" }, { role: "TENANT_ADMIN" }, { editable: [] }])(
  "rejects an ineligible copy source %o", async patch => {
    actions.readAccessMatrix.mockResolvedValueOnce({ review }).mockResolvedValueOnce({
      review: { ...review, userId: "id-1", current: [P.TEAMS_VIEW], ...patch },
    });
    const user = await open();
    await user.click(await screen.findByText("Rechte von einer Person übernehmen"));
    await user.selectOptions(screen.getByLabelText("Vorlage von Person"), "id-1");
    expect(await screen.findByText(/Diese Auswahl ist nicht verfügbar|Keine weiteren übertragbaren Rechte/)).toBeTruthy();
    expect(screen.queryByText("Auswahl zum Entwurf hinzufügen")).toBeNull();
    expect(actions.saveAccessMatrix).not.toHaveBeenCalled();
  },
);

test("changing system role requires a separate reviewed confirmation", async () => {
  actions.readAccessMatrix.mockResolvedValueOnce({ review: { ...review, canChangeAdmin: true } })
    .mockResolvedValueOnce({ review: { ...review, role: "TENANT_ADMIN", editable: [] } });
  actions.changeTenantAdmin.mockResolvedValueOnce({ preview: {
    role: "TENANT_ADMIN", revision: "plan", added: [P.USERS_VIEW], removed: [],
  } }).mockResolvedValueOnce({ saved: true });
  const user = await open();
  await user.click(await screen.findByText("Tenant Admin zuweisen"));
  expect(actions.changeTenantAdmin).toHaveBeenCalledExactlyOnceWith("club", "id-0", "v1", null);
  expect(screen.queryByRole("switch")).toBeNull();
  await user.click(await screen.findByText("Rollenwechsel bestätigen"));
  expect(actions.changeTenantAdmin).toHaveBeenLastCalledWith("club", "id-0", "v1", "plan");
  expect(await screen.findByText("Tenant Admin")).toBeTruthy();
  expect(actions.saveAccessMatrix).not.toHaveBeenCalled();
});

test("unit scope changes require explicit confirmation and do not submit a tenant grant", async () => {
  const assignment = { unit: "Fussball", includesChildren: false,
    edit: { id: "link", roleName: "Planung", keys: [P.TEAMS_VIEW] } };
  actions.readAccessMatrix.mockResolvedValue({ review: { ...review, scopedAssignments: [assignment] } });
  actions.changeUnitScope.mockResolvedValue({ review: { ...review, revision: "v2",
    scopedAssignments: [{ ...assignment, includesChildren: true }] } });
  const user = await open();
  await user.click(await screen.findByText("Effektiver Zugriff"));
  await user.click(screen.getByText(/Zuordnungen zu Organisationseinheiten/));
  await user.click(screen.getByText("Untereinheiten einbeziehen"));
  expect(actions.changeUnitScope).not.toHaveBeenCalled();
  await user.click(screen.getByText("Geltungsbereich bestätigen"));
  expect(actions.changeUnitScope).toHaveBeenCalledExactlyOnceWith("club", "id-0", "v1", "link", true);
  expect(await screen.findByText("Inklusive Untereinheiten")).toBeTruthy();
  expect(actions.saveAccessMatrix).not.toHaveBeenCalled();
});

test("a new unit assignment defaults to the exact unit and requires a separate confirmation", async () => {
  actions.readAccessMatrix.mockResolvedValue({ review: { ...review, canAssignUnit: true } });
  actions.assignUnitAccess.mockResolvedValueOnce({ options: { catalogue: "options", units: [{ id: "F2", name: "F2" }],
    roles: [{ id: "coach", name: "Training", keys: [P.TRAININGS_VIEW] }] } })
    .mockResolvedValueOnce({ review: { ...review, revision: "next" } });
  const user = await open();
  await user.click(await screen.findByText("Bereich zuweisen"));
  expect(screen.queryByText("Zuweisung bestätigen")).toBeNull();
  await user.selectOptions(screen.getByLabelText("Organisationseinheit"), "F2");
  await user.selectOptions(screen.getByLabelText("Berechtigungsprofil"), "coach");
  const descendants = screen.getByRole("switch", { name: "Untereinheiten einbeziehen" });
  expect(descendants.getAttribute("aria-checked")).toBe("false");
  descendants.focus();
  await user.keyboard(" ");
  expect(descendants.getAttribute("aria-checked")).toBe("true");
  expect(screen.getByText(/inklusive Untereinheiten/)).toBeTruthy();
  await user.keyboard(" ");
  expect(screen.getByText("Trainings · Lesen")).toBeTruthy();
  expect(actions.assignUnitAccess).toHaveBeenCalledExactlyOnceWith("club", "id-0", "v1", null);
  await user.click(screen.getByText("Zuweisung bestätigen"));
  expect(actions.assignUnitAccess).toHaveBeenLastCalledWith("club", "id-0", "v1", {
    catalogue: "options", unitId: "F2", roleId: "coach", descendants: false,
  });
  expect(actions.saveAccessMatrix).not.toHaveBeenCalled();
});

test("unit removal can be cancelled and requires a second explicit action", async () => {
  actions.readAccessMatrix.mockResolvedValue({ review: { ...review, scopedAssignments: [{
    unit: "F2", includesChildren: true, edit: { id: "unit-link", roleName: "Trainer", keys: [P.TEAMS_VIEW] },
  }] } });
  actions.changeUnitScope.mockResolvedValue({ review: { ...review, scopedAssignments: [], revision: "v2" } });
  const user = await open();
  await user.click(await screen.findByText("Effektiver Zugriff"));
  await user.click(screen.getByText(/Zuordnungen zu Organisationseinheiten/));
  await user.click(screen.getByText("Zuweisung entfernen"));
  await user.click(screen.getByText("Abbrechen"));
  expect(actions.changeUnitScope).not.toHaveBeenCalled();
  await user.click(screen.getByText("Zuweisung entfernen"));
  await user.click(screen.getByText("Entfernen bestätigen"));
  expect(actions.changeUnitScope).toHaveBeenCalledExactlyOnceWith("club", "id-0", "v1", "unit-link", "remove");
  expect(actions.saveAccessMatrix).not.toHaveBeenCalled();
});

test("a temporary review locks the selected member and cancellation never changes ordinary rights", async () => {
  actions.readAccessMatrix.mockResolvedValue({ review: { ...review, temporaryReads: true } });
  const user = await open();
  await user.click(await screen.findByText("Leserecht befristen"));
  expect(screen.getByRole("button", { name: /Test Leitung/ }).hasAttribute("disabled")).toBe(true);
  expect(screen.queryByRole("switch")).toBeNull();
  await user.click(screen.getByText("Abbrechen"));
  expect(screen.getByRole("button", { name: /Test Leitung/ }).hasAttribute("disabled")).toBe(false);
  expect(screen.getByRole("switch", { name: "Teams · Lesen" }).getAttribute("aria-checked")).toBe("false");
  expect(actions.saveAccessMatrix).not.toHaveBeenCalled();
});

test("explains denials and overlapping sources without enabling sensitive controls", async () => {
  actions.readAccessMatrix.mockResolvedValue({ review: {
    ...review, current: [P.TRAININGS_VIEW], separate: [],
    inherited: [P.TRAININGS_VIEW, P.TEAMS_DELETE],
    individual: [P.TRAININGS_VIEW, P.TEAMS_DELETE],
  } });
  const user = await open();
  await user.click(await screen.findByText("Effektiver Zugriff"));
  expect(screen.getByText("Lesen · Ja · Rolle und Einzelrecht")).toBeTruthy();
  await user.type(screen.getByLabelText("Separate Rechte suchen"), "Teams");
  expect(screen.getByText("Teams dauerhaft löschen").parentElement?.textContent)
    .toContain("Nein · Einzelsperre hat Vorrang vor der Rolle");
  expect(screen.queryByRole("switch")).toBeNull();
  expect(actions.saveAccessMatrix).not.toHaveBeenCalled();
});

test("effective access explains unresolved unit scopes without offering a grant or automatic repair", async () => {
  actions.readAccessMatrix.mockResolvedValue({ review: { ...review, scopedAssignments: [], unavailableScopedAssignments: 2 } });
  const user = await open();
  await user.click(await screen.findByText("Effektiver Zugriff"));
  expect(screen.getByText(/2 Bereichszuordnungen sind wegen einer ungültigen oder inaktiven Hierarchie nicht wirksam/)).toBeTruthy();
  expect(screen.queryByText("Testgruppe")).toBeNull();
  expect(screen.queryByRole("button", { name: "Zuweisung entfernen" })).toBeNull();
  expect(actions.changeUnitScope).not.toHaveBeenCalled();
  expect(actions.saveAccessMatrix).not.toHaveBeenCalled();
});

test("effective workflow explanation distinguishes live role prerequisites from individual grants", async () => {
  actions.readAccessMatrix.mockResolvedValue({ review: {
    ...review, installed: [...editableKeys, P.ORG_VIEW, P.PEOPLE_VIEW],
    current: [P.TEAMS_VIEW], separate: [P.ORG_VIEW, P.PEOPLE_VIEW],
    inherited: [P.ORG_VIEW, P.PEOPLE_VIEW], individual: [P.TEAMS_VIEW],
  } });
  const user = await open();
  await user.click(await screen.findByText("Effektiver Zugriff"));
  await user.click(screen.getByText(/Zusätzliche Workflow-Voraussetzungen/));
  const row = screen.getByText("Kaderplanung · Lesen").parentElement!;
  expect(row.textContent).toContain("Rollenprüfung nicht erfüllt");
  expect(row.textContent).toContain("Vereinsweite Rolle fehlt (Einzelrecht reicht nicht)");
  expect(screen.getByText("Vorfälle & Disziplin").parentElement!.textContent).toContain("Vereinsrolle allein reicht nie aus");
  expect(actions.saveAccessMatrix).not.toHaveBeenCalled();
});

test("effective module access explains legacy administrator fallback and explicit sensitive denial without editing", async () => {
  actions.readAccessMatrix.mockResolvedValue({review:{...review,role:"TENANT_ADMIN",editable:[],
    domainCapabilities:domainCapabilityReview({
      tenant:[P.USERS_MANAGE_MEMBERSHIPS,P.EVENTS_VIEW,P.FINANCE_VIEW,P.FINANCE_ADMIN,P.FINANCE_PUBLICATION_VIEW],denied:new Set([P.EVENTS_MANAGE,P.COMMUNICATION_CLUB_ENGAGEMENT_DETAIL, P.COMMUNICATION_INBOX_SETTINGS, P.COMMUNICATION_INBOX_REPLY,P.FINANCE_BUDGET_VIEW]),
    },true),
  }});
  const user=await open();
  await user.click(await screen.findByText("Effektiver Zugriff"));
  await user.click(screen.getByText(/Modulzugriff · \d+ von \d+ Funktionen/));
  expect(screen.getByText("Budget · Lesen").parentElement?.textContent).toContain("Modulregel verweigert");
  expect(screen.getByText("Ist-Zahlen · Lesen").parentElement?.textContent).toContain("Modulregel erlaubt");
  expect(screen.getByText("Prognose · Lesen").parentElement?.textContent).toContain("Modulregel verweigert");
  expect(screen.getByText("Veröffentlichte Berichte · Lesen").parentElement?.textContent).toContain("Modulregel verweigert");
  expect(screen.getByText("Sponsoring · Verwalten").parentElement?.textContent).toContain("Modulregel erlaubt");
  expect(screen.getByText(/Empfängerbezogene Auswertung/).parentElement?.textContent).toContain("Modulregel verweigert · Explizite Einzelsperre");
  expect(screen.getByText(/Postfach-Einstellungen · Separates Zugriffsrecht/).parentElement?.textContent).toContain("Modulregel verweigert · Explizite Einzelsperre");
  expect(screen.getByText("Sponsor-Nachrichten · Entwerfen & Antworten").parentElement?.textContent).toContain("Modulregel verweigert · Explizite Einzelsperre");
  expect(screen.getByText("Posteingang · Antworten").parentElement?.textContent).toContain("Modulregel verweigert · Explizite Einzelsperre");
  expect(screen.getByText("Posteingang · Verwalten").parentElement?.textContent).toContain("Modulregel erlaubt");
  expect(screen.getByText("Veranstaltungen · Zielgruppen lesen").parentElement?.textContent).toContain("Modulregel erlaubt");
  expect(screen.getByText("Veranstaltungen · Zielgruppen verwalten").parentElement?.textContent).toContain("Modulregel verweigert");
  expect(screen.getByText(/bestehende Administratorregel/)).toBeTruthy();
  expect(screen.queryByRole("switch")).toBeNull();
  expect(actions.saveAccessMatrix).not.toHaveBeenCalled();
});

test("explains preserved direct Finance grants and independent revoke without any save",async()=>{
  actions.readAccessMatrix.mockResolvedValue({review:{...review,
    domainCapabilities:domainCapabilityReview({
      tenant:[P.FINANCE_VIEW,P.FINANCE_COMMITMENT_MANAGE,P.FINANCE_COMMITMENT_SUBMIT,P.FINANCE_SHARE_MANAGE],
      denied:new Set([P.FINANCE_ACTUAL_VIEW]),
    },false),
  }});
  const user=await open();
  await user.click(await screen.findByText("Effektiver Zugriff"));
  await user.click(screen.getByText(/Modulzugriff ·/));
  expect(screen.getByText(/Bestehende Direktrechte ohne den passenden sichtbaren Arbeitsbereich/)).toHaveTextContent("Verpflichtungen bearbeiten, Verpflichtungen einreichen");
  expect(screen.getByText("Verpflichtungen · Einreichen").parentElement?.textContent).toContain("Modulregel verweigert");
  expect(screen.getByText("Berichtsfreigaben · Widerrufen").parentElement?.textContent).toContain("Modulregel erlaubt");
  expect(screen.getByText("Veröffentlichte Berichte · Lesen").parentElement?.textContent).toContain("Modulregel verweigert");
  expect(actions.saveAccessMatrix).not.toHaveBeenCalled();
});

test("explains distinct consent rights without treating contact or evidence access as send or audit access",async()=>{
  actions.readAccessMatrix.mockResolvedValue({review:{...review,
    domainCapabilities:domainCapabilityReview({
      tenant:[P.PEOPLE_VIEW,P.PEOPLE_CONTACT_VIEW,P.CONSENT_LINK_ISSUE,P.CONSENT_EVIDENCE_VERIFY,P.CONSENT_AUDIT_VIEW],
      denied:new Set([P.CONSENT_AUDIT_VIEW]),
    },false),
  }});
  const user=await open();
  await user.click(await screen.findByText("Effektiver Zugriff"));
  await user.click(screen.getByText(/Modulzugriff ·/));
  expect(screen.getByText("Einwilligungen · Einladungen vorbereiten / prüfen").parentElement?.textContent).toContain("Modulregel erlaubt");
  expect(screen.getByText("Einwilligungen · Vertretungsberechtigung prüfen").parentElement?.textContent).toContain("Modulregel erlaubt");
  expect(screen.getByText("Einwilligungen · CSV-Kontaktzuordnung").parentElement?.textContent).toContain("Modulregel verweigert");
  expect(screen.getByText("Einwilligungen · Versandverlauf lesen").parentElement?.textContent).toContain("Modulregel verweigert");
  expect(screen.getByText("Einwilligungen · Vorlagen freigeben").parentElement?.textContent).toContain("Modulregel verweigert");
  expect(actions.saveAccessMatrix).not.toHaveBeenCalled();
});

test("a validated person link opens the exact user without another read or write", () => {
  const { rerender } = render(<AccessMatrix users={users} tenantId="club" initialUserId="id-0" initialReview={review}>Verzeichnis</AccessMatrix>);
  expect(screen.getByRole("heading", { name: "Ada Beispiel" })).toBeTruthy();
  expect(screen.getByRole("switch", { name: "Trainings · Lesen" })).toBeTruthy();
  expect(actions.readAccessMatrix).not.toHaveBeenCalled();
  expect(actions.saveAccessMatrix).not.toHaveBeenCalled();
  rerender(<AccessMatrix users={[users[1]]} tenantId="club" initialUserId="id-0" initialReview={review}>Verzeichnis</AccessMatrix>);
  expect(screen.queryByRole("switch")).toBeNull();
  expect(screen.queryByRole("heading", { name: "Ada Beispiel" })).toBeNull();
});

test.each([{ ...review, tenantId: "other" }, { ...review, userId: "id-1" }])("a mismatched initial review never renders privileges", invalid => {
  render(<AccessMatrix users={users} tenantId="club" initialUserId="id-0" initialReview={invalid}>Verzeichnis</AccessMatrix>);
  expect(screen.queryByRole("switch")).toBeNull();
  expect(screen.getByRole("alert").textContent).toContain("nicht verfügbar");
  expect(actions.saveAccessMatrix).not.toHaveBeenCalled();
});
