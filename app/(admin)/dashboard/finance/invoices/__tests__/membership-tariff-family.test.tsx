// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import type { MembershipTariffOptions, MembershipTariffResult } from "@/lib/finance/invoicing/membership-tariff-preview";
import { MembershipTariffPreview } from "../MembershipTariffPreview";
import { FeeWorkflow, useFeeWorkflow } from "../FeeWorkflow";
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
  details.open = true;
  await waitFor(() => expect(ui.getByRole("button", { name: "Vorschau berechnen" })).toBeTruthy());
  fireEvent.click(ui.getByRole("button", { name: "Gespeicherte übernehmen" }));
  await ui.findByText("Gespeicherte Zuordnungen für den Stichtag übernommen.");
  return ui;
}

it("loads the exact tenant once when the disclosure opens before hydration", async () => {
  const element = <MembershipTariffPreview tenantId={tenant} defaultDay={day} />;
  const container = document.createElement("div");
  container.innerHTML = renderToString(element);
  document.body.append(container);
  const details = container.querySelector("details")!;
  details.open = true;
  // The native toggle is delivered before the React client exists.
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(loadMembershipTariffOptions).not.toHaveBeenCalled();
  let root: ReturnType<typeof hydrateRoot> | undefined;
  try {
    await act(async () => { root = hydrateRoot(container, element); });
    await waitFor(() => expect(within(container).getByLabelText("Stichtag")).toBeTruthy());
    expect(loadMembershipTariffOptions).toHaveBeenCalledTimes(1);
    expect(loadMembershipTariffOptions).toHaveBeenCalledWith(tenant);
    expect(within(container).getByLabelText("Stichtag")).toHaveProperty("value", day);
  } finally {
    if (root) await act(async () => root!.unmount());
    container.remove();
  }
});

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

it("isolates conflicts and returns to the exact mapping without recalculation", async () => {
  const ui = await open();
  vi.mocked(previewMembershipTariffs).mockResolvedValueOnce({ok:true,data:{
    ...result, conflicts:1,
    rows:[{...result.rows[0],conflicts:1},{...result.rows[0],name:"Zuschlag",kind:"Zusatz"}],
  }});
  fireEvent.click(ui.getByRole("button",{name:"Vorschau berechnen"}));
  const only = await ui.findByRole("button",{name:"Nur Tarife mit Überschneidungen"});
  expect(ui.getByText("Zuschlag")).toBeTruthy();
  fireEvent.click(only);
  expect(ui.queryByText("Zuschlag")).toBeNull();
  fireEvent.click(ui.getByText("Zuordnungen für Beitrag prüfen"));
  fireEvent.click(ui.getByRole("button",{name:"Kinderfussball · Zuordnung 1 ansehen"}));
  expect(document.activeElement).toBe(ui.getByLabelText("Tarif"));
  expect(previewMembershipTariffs).toHaveBeenCalledTimes(1);
  fireEvent.click(only);
  expect(ui.getByText("Zuschlag")).toBeTruthy();
});

it("collapses the aggregate on explicit family entry without discarding its preview", async () => {
  function FamilyEntry() {
    const { enterFamily } = useFeeWorkflow();
    return <button onClick={enterFamily}>Familienrechnung</button>;
  }
  const ui = render(<FeeWorkflow>
    <MembershipTariffPreview tenantId={tenant} defaultDay={day} />
    <FamilyEntry />
  </FeeWorkflow>);
  const details = ui.getByText("Mitgliedschaftstypen und Tarife prüfen").parentElement as HTMLDetailsElement;
  details.open = true;
  await ui.findByRole("button", { name: "Vorschau berechnen" });
  fireEvent.click(ui.getByRole("button", { name: "Gespeicherte übernehmen" }));
  await ui.findByText("Gespeicherte Zuordnungen für den Stichtag übernommen.");
  fireEvent.click(ui.getByRole("switch", { name: "Familienbeziehungen prüfen" }));
  vi.mocked(previewMembershipTariffs).mockResolvedValueOnce({ ok: true, data: {
    ...result, familyReview: { status: "complete", linkedPeople: 3, multipleContacts: 1, sharedContacts: 1 },
  } });
  fireEvent.click(ui.getByRole("button", { name: "Vorschau berechnen" }));
  await ui.findByText("Gemeinsame Bezugspersonen");
  fireEvent.click(ui.getByRole("button", { name: "Familienrechnung" }));
  expect(details.open).toBe(false);
  details.open = true;
  await ui.findByRole("region", { name: "Tarifvorschau" });
  expect(ui.getByRole("switch", { name: "Familienbeziehungen prüfen" }).getAttribute("aria-checked")).toBe("true");
  expect(loadMembershipTariffOptions).toHaveBeenCalledTimes(1);
  expect(previewMembershipTariffs).toHaveBeenCalledTimes(1);
  fireEvent.click(ui.getByRole("button", { name: "Familienrechnung" }));
  expect(details.open).toBe(false);
});
