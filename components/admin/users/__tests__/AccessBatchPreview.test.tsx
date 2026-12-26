// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { editableKeys } from "@/lib/permissions/access-matrix";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import AccessMatrix from "../AccessMatrix";

const actions = vi.hoisted(() => ({ readAccessMatrix: vi.fn(), saveAccessMatrix: vi.fn() }));
vi.mock("@/lib/permissions/access-matrix-actions", () => actions);
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });

const users = ["Ada", "Ben", "Chris", "Dani", "Eli", "Flo"].map(name =>
  ({ userId: name, name, email: name + "@example.invalid" }));
const base = { tenantId: "club", userId: "Ada", role: "USER", editable: editableKeys, installed: editableKeys,
  current: [P.TEAMS_VIEW], individual: [], history: [], separate: [], revision: "v1" };

async function open() {
  const user = userEvent.setup();
  render(<AccessMatrix users={users} tenantId="club">Konten</AccessMatrix>);
  await user.click(screen.getByText("Zugriffsrechte"));
  await user.click(screen.getByText("Vorlage für mehrere Personen prüfen"));
  for (const person of users) await user.selectOptions(screen.getByLabelText("Person hinzufügen"), person.userId);
  actions.readAccessMatrix.mockResolvedValueOnce({ review: base })
    .mockResolvedValueOnce({ review: { ...base, userId: "Ben", role: "TENANT_ADMIN" } })
    .mockResolvedValueOnce({ review: { ...base, userId: "Chris", individual: [P.TRAININGS_VIEW] } })
    .mockResolvedValueOnce({ review: { ...base, userId: "Dani", current: editableKeys } })
    .mockResolvedValueOnce({ review: { ...base, userId: "Eli", tenantId: "foreign" } })
    .mockRejectedValueOnce(new Error("offline"));
  await user.click(screen.getByText("Vorschau erstellen"));
  expect(await screen.findByText("1 von 6 mit Änderungen")).toBeTruthy();
  return user;
}

test("preview separates protected, denied, unavailable and unchanged accounts without writes", async () => {
  const user = await open();
  expect(screen.getByText("Geschütztes Konto")).toBeTruthy();
  expect(screen.getByText("Vorlage gesperrt")).toBeTruthy();
  expect(screen.getByText("Bereits vorhanden")).toBeTruthy();
  expect(screen.getAllByText("Nicht verfügbar")).toHaveLength(2);
  expect(screen.getByText("Neu lesen: Trainings, Veranstaltungen")).toBeTruthy();
  actions.readAccessMatrix.mockResolvedValueOnce({ review: base });
  await user.click(screen.getByLabelText("Ada einzeln prüfen"));
  await user.click(await screen.findByText("Änderungen prüfen"));
  expect(screen.getAllByText(/^Erlauben/)).toHaveLength(2);
  await user.click(screen.getByText("Zurück"));
  await user.click(screen.getByText("Verwerfen"));
  expect(screen.getByText("0 von 5 mit Änderungen")).toBeTruthy();
  expect(screen.getByLabelText("Ben aus Auswahl entfernen")).toBeTruthy();
  expect(actions.saveAccessMatrix).not.toHaveBeenCalled();
});

test("a changed membership revision stops the handoff", async () => {
  const user = await open();
  actions.readAccessMatrix.mockResolvedValueOnce({ review: { ...base, revision: "v2" } });
  await user.click(screen.getByLabelText("Ada einzeln prüfen"));
  expect(await screen.findByText(/Bitte die Vorschau erneut prüfen/)).toBeTruthy();
  expect(screen.queryByText("Änderungen prüfen")).toBeNull();
  expect(actions.saveAccessMatrix).not.toHaveBeenCalled();
});
