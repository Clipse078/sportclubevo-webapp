// @vitest-environment jsdom
import { cleanup, fireEvent, render, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { parseMembershipStarterTypes } from "@/lib/people/membership-category-policy";
import MembershipCategoryManager, { type CategoryRow } from "../MembershipCategoryManager";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const existing: CategoryRow = { id: "archived", name: "Alt", colorHex: "#123456", legacyType: "OTHER", archivedAt: "2026-01-01", updatedAt: "2026-07-01" };

it("only offers editable initial suggestions in an empty manageable catalogue", () => {
  const ui = render(<MembershipCategoryManager initialCategories={[]} canManage={false} />);
  expect(ui.queryByRole("button", { name: "Mit Vorschlägen starten" })).toBeNull();
  ui.unmount();
  const archived = render(<MembershipCategoryManager initialCategories={[existing]} canManage />);
  expect(archived.queryByRole("button", { name: "Mit Vorschlägen starten" })).toBeNull();
});

it("creates exactly the explicit customised draft, never on open, edit or cancel", async () => {
  const fetch = vi.fn().mockImplementation(async (_url, options) => {
    const data = JSON.parse(options.body);
    const rows = parseMembershipStarterTypes(data.categories)!;
    return Response.json({ categories: rows.map((row, i) => ({ ...row, id: "c" + i, archivedAt: null, updatedAt: "2026-12-28T00:00:00Z" })) }, { status: 201 });
  });
  vi.stubGlobal("fetch", fetch);
  const ui = render(<MembershipCategoryManager initialCategories={[]} canManage />);
  fireEvent.click(ui.getByRole("button", { name: "Mit Vorschlägen starten" }));
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.click(await ui.findByRole("button", { name: "Abbrechen" }));
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.click(ui.getByRole("button", { name: "Mit Vorschlägen starten" }));
  const form = within(await ui.findByRole("form", { name: "Eigene Mitgliedschaftstypen einrichten" }));
  fireEvent.change(form.getByLabelText("Bezeichnung 1"), { target: { value: "Passivmitglied" } });
  expect(form.getByRole("button", { name: "4 Typen erstellen" })).toBeDisabled();
  fireEvent.change(form.getByLabelText("Bezeichnung 1"), { target: { value: "Volleyball Junioren" } });
  fireEvent.change(form.getByLabelText("Farbe 1"), { target: { value: "#123abc" } });
  fireEvent.click(form.getByRole("button", { name: "Typ 4 aus Entwurf entfernen" }));
  fireEvent.click(form.getByRole("button", { name: "Typ ergänzen" }));
  fireEvent.change(form.getByLabelText("Bezeichnung 4"), { target: { value: "Familie" } });
  fireEvent.change(form.getByLabelText("Grundtyp 4"), { target: { value: "PASSIVE_MEMBER" } });
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.click(form.getByRole("button", { name: "4 Typen erstellen" }));
  await ui.findByText("Mitgliedschaftstypen erstellt.");
  expect(fetch).toHaveBeenCalledTimes(1);
  const sent = JSON.parse(fetch.mock.calls[0][1].body);
  expect(sent).toMatchObject({ action: "initialize", categories: [
    { name: "Volleyball Junioren", colorHex: "#123ABC", legacyType: "ACTIVE_MEMBER" },
    { name: "Passivmitglied" }, { name: "Ehrenmitglied" }, { name: "Familie", legacyType: "PASSIVE_MEMBER" },
  ] });
  expect(ui.queryByRole("button", { name: "Mit Vorschlägen starten" })).toBeNull();
  expect(ui.getByText("4 aktive Mitgliedschaftstypen")).toBeTruthy();
  expect(ui.getByRole("button", { name: "Volleyball Junioren bearbeiten" })).toBeTruthy();
});

it("keeps a failed draft editable but removes all mutations when access is denied", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({ error: "Changed" }, { status: 409 }))
    .mockResolvedValueOnce(Response.json({ error: "Forbidden" }, { status: 403 }));
  vi.stubGlobal("fetch", fetch);
  const ui = render(<MembershipCategoryManager initialCategories={[]} canManage />);
  fireEvent.click(ui.getByRole("button", { name: "Mit Vorschlägen starten" }));
  fireEvent.click(await ui.findByRole("button", { name: "4 Typen erstellen" }));
  await ui.findByText("Changed");
  expect(ui.getByLabelText("Bezeichnung 1")).toHaveValue("Aktivmitglied");
  fireEvent.click(await ui.findByRole("button", { name: "4 Typen erstellen" }));
  await ui.findByText("Keine Berechtigung zur Einrichtung von Mitgliedschaftstypen.");
  await waitFor(() => expect(ui.queryByRole("button", { name: "Typ hinzufügen" })).toBeNull());
  expect(ui.queryByRole("button", { name: "Mit Vorschlägen starten" })).toBeNull();
  expect(ui.queryByRole("button", { name: "Bestand prüfen" })).toBeNull();
});

it("rejects an incomplete success response instead of filling the catalogue locally", async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({ categories: [{ id: "one" }] }, { status: 201 }));
  vi.stubGlobal("fetch", fetch);
  const ui = render(<MembershipCategoryManager initialCategories={[]} canManage />);
  fireEvent.click(ui.getByRole("button", { name: "Mit Vorschlägen starten" }));
  fireEvent.click(await ui.findByRole("button", { name: "4 Typen erstellen" }));
  await ui.findByText("Speichern nicht bestätigt. Bitte Seite neu laden.");
  expect(ui.getByText("0 aktive Mitgliedschaftstypen")).toBeTruthy();
  expect(ui.queryByText("Mitgliedschaftstypen erstellt.")).toBeNull();
});
