// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import { InvoiceWorkspace } from "../InvoiceWorkspace";
import { runInvoiceCommand } from "../actions";

vi.mock("../actions", () => ({ runInvoiceCommand: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }), useSearchParams: () => new URLSearchParams() }));

it("counts all eligible matches across pages and clears pending confirmation on filter changes", () => {
  const rows = Array.from({ length: 800 }, (_, i) => ({
    id: String(i), number: "T-" + i, name: "Test " + i, email: i === 0 ? "" : "qa@example.invalid",
    batch: "Testlauf", status: i === 1 ? "PAID" : "OPEN", sent: i === 2,
    dispatch: i === 3 ? "pending" : null, amountMinor: 500, reference: "RF00000" + i,
    issuedOn: "2026-10-01", dueOn: "2026-12-01", title: "Test", remindedOn: null, target: "manual", events: [],
  }));
  const ui = render(<InvoiceWorkspace tenantId="test" name="Test" day="2026-11-01" rows={rows} people={[]}
    initial={{ name: "Test", street: "Test", houseNumber: "", postalCode: "4000", city: "Basel",
      countryCode: "CH", iban: "", vatId: "" }} />);
  expect(ui.getByText(/25 von 800 angezeigt/)).toBeTruthy();
  fireEvent.click(ui.getByText("Für Versand wählen (796)"));
  expect(ui.getByText(/796 ausgewählt/)).toBeTruthy();
  fireEvent.click(ui.getByText("Versenden"));
  expect(ui.getByText("Jetzt bestätigen")).toBeTruthy();
  fireEvent.change(ui.getByLabelText("Rechnungen suchen"), { target: { value: " rf00 0007 99 " } });
  expect(ui.queryByText("Jetzt bestätigen")).toBeNull();
  expect(ui.getByLabelText("T-799 auswählen")).toBeTruthy();
  expect(ui.getByText("1 von 1 angezeigt")).toBeTruthy();
  fireEvent.click(ui.getByText("Suche und Status zurücksetzen"));
  fireEvent.click(ui.getByText("Weitere anzeigen"));
  expect(ui.getByText(/75 von 800 angezeigt/)).toBeTruthy();
  fireEvent.change(ui.getByLabelText("Status"), { target: { value: "Offen" } });
  expect(ui.getByText(/25 von 799 angezeigt/)).toBeTruthy();
  expect(runInvoiceCommand).not.toHaveBeenCalled();
}, 15000);
