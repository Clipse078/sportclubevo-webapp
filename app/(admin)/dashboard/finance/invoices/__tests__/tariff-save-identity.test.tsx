// @vitest-environment jsdom
import { cleanup, fireEvent, render, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { InvoiceWorkspace } from "../InvoiceWorkspace";
import { FamilyFees } from "../FamilyFees";
import { runInvoiceCommand } from "../actions";
import type { Tariff } from "@/lib/finance/invoicing/pricing";

vi.mock("../actions", () => ({ runInvoiceCommand: vi.fn() }));
vi.mock("../family-actions", () => ({ familyPayers: vi.fn(), confirmFamily: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
const legacy: Tariff = { name: "Kinder", amountMinor: 1000, discount: 0, category: "", min: null, max: null, team: "" };
const identified = { ...legacy, id: "c6cc5a2d-e04a-411d-8eb0-536ab1f038b1", name: "Kinderfussball" };
const mock = vi.mocked(runInvoiceCommand);
beforeEach(() => { mock.mockReset(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it("uses the server-confirmed family catalogue and does not accept a count-only response", async () => {
  const onSaved = vi.fn();
  const ui = render(<FamilyFees tenantId="synthetic-a" people={[]} rules={[legacy]} season="2026/27" due="2027-01-30" done={vi.fn()} canSave onSaved={onSaved} />);
  const form = ui.getByText("Vereinsvorlage speichern");
  mock.mockResolvedValueOnce({ count: 1 });
  fireEvent.click(form);
  await waitFor(() => expect(ui.getByText("Speichern nicht bestätigt. Seite neu laden.")).toBeTruthy());
  expect(onSaved).not.toHaveBeenCalled();
  mock.mockResolvedValueOnce({ count: 1, tariffs: [identified] });
  fireEvent.click(form);
  await waitFor(() => expect(onSaved).toHaveBeenCalledExactlyOnceWith([identified]));
  expect(mock).toHaveBeenLastCalledWith("synthetic-a", expect.objectContaining({ kind: "tariffs", previous: [legacy] }));
});

it("keeps the confirmed identity through a second ordinary tariff edit", async () => {
  const previousScroll = HTMLElement.prototype.scrollIntoView;
  HTMLElement.prototype.scrollIntoView = vi.fn();
  try {
    const ui = render(<InvoiceWorkspace tenantId="synthetic-a" name="Synthetic" day="2026-12-28" memberSeason="2026/27" createInvoice rows={[]} people={[]} tariffs={[legacy]}
      initial={{ name: "Synthetic", street: "Test", houseNumber: "1", postalCode: "4000", city: "Basel", countryCode: "CH", iban: "", vatId: "" }} />);
    mock.mockResolvedValueOnce({ count: 1, tariffs: [identified] });
    fireEvent.click(ui.getByText("Beiträge bearbeiten"));
    fireEvent.click(await ui.findByText("Erweiterte Regeln"));
    const editor = () => within(ui.getByRole("heading", { name: "Mitgliedertarife" }).parentElement!);
    await ui.findByRole("heading", { name: "Mitgliedertarife" });
    fireEvent.change(editor().getByLabelText("Tarifname"), { target: { value: identified.name } });
    fireEvent.click(editor().getByText("Tarife speichern"));
    await waitFor(() => expect(mock).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(ui.getByText("Vereinstarife gespeichert.")).toBeTruthy());
    fireEvent.click(ui.getByText("Beiträge bearbeiten"));
    fireEvent.click(await ui.findByText("Erweiterte Regeln"));
    await ui.findByRole("heading", { name: "Mitgliedertarife" });
    fireEvent.change(editor().getByLabelText("Tarifname"), { target: { value: "Jugend" } });
    mock.mockResolvedValueOnce({ count: 1, tariffs: [{ ...identified, name: "Jugend" }] });
    fireEvent.click(editor().getByText("Tarife speichern"));
    await waitFor(() => expect(mock).toHaveBeenCalledTimes(2));
    expect(mock).toHaveBeenLastCalledWith("synthetic-a", { kind: "tariffs", previous: [identified], rules: [{ ...identified, name: "Jugend" }] });
    await waitFor(() => expect(ui.getByText("Vereinstarife gespeichert.")).toBeTruthy());
  } finally { HTMLElement.prototype.scrollIntoView = previousScroll; }
});
