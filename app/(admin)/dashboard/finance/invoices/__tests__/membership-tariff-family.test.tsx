// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { MembershipTariffOptions, MembershipTariffResult } from "@/lib/finance/invoicing/membership-tariff-preview";
import { MembershipTariffPreview } from "../MembershipTariffPreview";
import { loadMembershipTariffOptions, loadSavedMembershipTariffMappings, previewMembershipTariffs } from "../membership-tariff-actions";

vi.mock("../membership-tariff-actions", () => ({
  loadMembershipTariffOptions: vi.fn(),
  loadSavedMembershipTariffMappings: vi.fn(),
  previewMembershipTariffs: vi.fn(),
}));

const tenant = "synthetic-a";
const day = "2026-12-28";
const revision = "a".repeat(64);
const options: MembershipTariffOptions = {
  revision, year: "2026/27", firstDay: "2026-07-01", lastDay: "2027-06-30",
  defaultDay: day, maxMappings: 20, canReviewFamily: true,
  categories: [{ id: "kids", name: "Kinderfussball" }],
  tariffs: [{ name: "Beitrag", kind: "Grundbeitrag", cycle: "Saison" }],
};
const result: MembershipTariffResult = {
  people: 3, conflicts: 0, multiMembershipPeople: 1, duplicateMatchPeople: 1,
  rows: [{ name: "Beitrag", kind: "Grundbeitrag", cycle: "Saison", matches: 3, conflicts: 0, period: "2026/27" }],
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(loadMembershipTariffOptions).mockResolvedValue({ ok: true, data: options });
  vi.mocked(loadSavedMembershipTariffMappings).mockResolvedValue({ ok: true, data: [{ categoryId: "kids", tariffName: "Beitrag" }] });
});
afterEach(cleanup);

async function open() {
  const ui = render(<MembershipTariffPreview tenantId={tenant} defaultDay={day} />);
  expect(loadMembershipTariffOptions).not.toHaveBeenCalled();
  const details = ui.getByText("Mitgliedschaftstypen und Tarife prüfen").parentElement as HTMLDetailsElement;
  await act(async () => {
    details.open = true;
    fireEvent(details, new Event("toggle"));
  });
  await waitFor(() => expect(ui.getByRole("button", { name: "Vorschau berechnen" })).toBeTruthy());
  fireEvent.click(ui.getByRole("button", { name: "Gespeicherte übernehmen" }));
  await ui.findByText("Gespeicherte Zuordnungen für den Stichtag übernommen.");
  return ui;
}

it("requires explicit family intent, clears stale results, and displays only aggregate counts", async () => {
  const ui = await open();
  const calculate = ui.getByRole("button", { name: "Vorschau berechnen" });
  vi.mocked(previewMembershipTariffs).mockResolvedValueOnce({ ok: true, data: result });
  fireEvent.click(calculate);
  await ui.findByText("3 Personen in der Auswahl");
  expect(previewMembershipTariffs).toHaveBeenLastCalledWith(tenant, expect.objectContaining({ includeFamily: false }));
  const toggle = ui.getByRole("switch", { name: "Familienbeziehungen prüfen" });
  expect(toggle.getAttribute("aria-checked")).toBe("false");
  fireEvent.click(toggle);
  expect(previewMembershipTariffs).toHaveBeenCalledTimes(1);
  expect(ui.queryByRole("region", { name: "Tarifvorschau" })).toBeNull();
  vi.mocked(previewMembershipTariffs).mockResolvedValueOnce({ ok: true, data: {
    ...result, familyReview: { status: "complete", linkedPeople: 3, multipleContacts: 1, sharedContacts: 1 },
  } });
  fireEvent.click(calculate);
  await ui.findByText("Gemeinsame Bezugspersonen");
  expect(previewMembershipTariffs).toHaveBeenLastCalledWith(tenant, expect.objectContaining({ includeFamily: true }));
  expect(ui.getByText(/mit mehrfach passendem Tarif/)).toBeTruthy();
  fireEvent.click(toggle);
  expect(ui.queryByText("Gemeinsame Bezugspersonen")).toBeNull();
  expect(ui.queryByRole("region", { name: "Tarifvorschau" })).toBeNull();
});

it("does not render family controls without contact permission, but allows the normal preview", async () => {
  vi.mocked(loadMembershipTariffOptions).mockResolvedValue({ ok: true, data: { ...options, canReviewFamily: false } });
  const ui = await open();
  expect(ui.queryByRole("switch", { name: "Familienbeziehungen prüfen" })).toBeNull();
  vi.mocked(previewMembershipTariffs).mockResolvedValueOnce({ ok: true, data: result });
  fireEvent.click(ui.getByRole("button", { name: "Vorschau berechnen" }));
  await ui.findByText("3 Personen in der Auswahl");
  expect(previewMembershipTariffs).toHaveBeenLastCalledWith(tenant, expect.objectContaining({ includeFamily: false }));
});

it("clears a family preview on denied recalc and never shows partial family counts", async () => {
  const ui = await open();
  fireEvent.click(ui.getByRole("switch", { name: "Familienbeziehungen prüfen" }));
  vi.mocked(previewMembershipTariffs).mockResolvedValueOnce({ ok: true, data: { ...result, familyReview: { status: "limit" } } });
  fireEvent.click(ui.getByRole("button", { name: "Vorschau berechnen" }));
  await ui.findByText(/Zu viele Beziehungen für eine vollständige Familienprüfung/);
  expect(ui.getByText("3 Personen in der Auswahl")).toBeTruthy();
  expect(ui.queryByText("Gemeinsame Bezugspersonen")).toBeNull();
  vi.mocked(previewMembershipTariffs).mockResolvedValueOnce({ ok: false, reason: "denied" });
  fireEvent.click(ui.getByRole("button", { name: "Vorschau berechnen" }));
  await ui.findByRole("alert");
  expect(ui.queryByRole("switch")).toBeNull();
  expect(ui.queryByRole("region", { name: "Tarifvorschau" })).toBeNull();
});

it("never presents an abandoned tenant's in-flight aggregate in a new tenant scope", async () => {
  let finish: (value: Awaited<ReturnType<typeof previewMembershipTariffs>>) => void;
  vi.mocked(previewMembershipTariffs).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const ui = await open();
  const calculate = ui.getByRole("button", {name:"Vorschau berechnen"});
  fireEvent.click(calculate);
  fireEvent.click(calculate);
  expect(previewMembershipTariffs).toHaveBeenCalledTimes(1);
  ui.rerender(<MembershipTariffPreview tenantId="synthetic-b" defaultDay={day}/>);
  await act(async()=>finish({ok:true,data:result}));
  expect(ui.queryByText("3 Personen in der Auswahl")).toBeNull();
  expect(ui.queryByRole("region",{name:"Tarifvorschau"})).toBeNull();
  expect(loadMembershipTariffOptions).toHaveBeenCalledTimes(1);
});
