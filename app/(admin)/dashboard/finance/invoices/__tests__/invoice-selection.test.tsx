// @vitest-environment jsdom
import { debtorSchema, invoiceTarget, money } from "@/lib/finance/invoicing/model";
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
  expect(ui.getByRole("button", { name: "Jetzt bestätigen (796)" })).toBeEnabled();
  fireEvent.change(ui.getByLabelText("Rechnungen suchen"), { target: { value: " rf00 0007 99 " } });
  expect(ui.queryByRole("button", { name: /^Jetzt bestätigen/ })).toBeNull();
  expect(ui.getByLabelText("T-799 auswählen")).toBeTruthy();
  expect(ui.getByText("1 von 1 angezeigt")).toBeTruthy();
  fireEvent.click(ui.getByText("Suche und Status zurücksetzen"));
  fireEvent.click(ui.getByText("Weitere anzeigen"));
  expect(ui.getByText(/75 von 800 angezeigt/)).toBeTruthy();
  fireEvent.change(ui.getByLabelText("Status"), { target: { value: "Offen" } });
  expect(ui.getByText(/25 von 799 angezeigt/)).toBeTruthy();
  expect(runInvoiceCommand).not.toHaveBeenCalled();
}, 15000);

it("keeps 800 recipients in sync across edits, team removal and undo", () => {
  const address = { street: "Testweg", houseNumber: "1", postalCode: "4000", city: "Basel", countryCode: "CH" };
  const people = Array.from({ length: 800 }, (_, i) => ({
    ...address, city: i === 799 ? "" : address.city, key: "member:" + i, name: "Mitglied " + i, email: i === 32 ? "invalid" : "",
    teams: [{ id: String(i % 4), name: "Team " + i % 4 }],
  }));
  const ui = render(<InvoiceWorkspace tenantId="test" name="Test" day="2026-11-01" rows={[{
      id: "known", number: "Test-799", target: "member:799", batch: "test 1", title: "Test",
      name: "Mitglied 799", amountMinor: 2500, issuedOn: "2026-10-01", dueOn: "2026-10-31",
      email: "", reference: "Test", sent: false, dispatch: null, status: "OPEN", events: [], remindedOn: null,
    }]} people={people}
    initial={{ ...address, name: "Test", iban: "CH9300762011623852957", vatId: "" }} />);
  fireEvent.click(ui.getByText("Rechnung erstellen"));
  fireEvent.click(ui.getByText("Sammellauf"));
  fireEvent.click(ui.getByText("Alle 800 auswählen"));
  expect(ui.getByText("800 von 800 Treffern ausgewählt")).toBeTruthy();
  const validation = vi.spyOn(debtorSchema, "safeParse");
  const field = ui.getByLabelText("Rechnungslauf");

  for (const value of ["T", "Te", "Tes", "Test", "Test 1"]) {
    fireEvent.change(field, { target: { value } });
  }
  const repeatedChecks = validation.mock.calls.length;
  validation.mockRestore();
  expect(repeatedChecks).toBe(0);
  fireEvent.change(ui.getByPlaceholderText("z. B. Jahresbeitrag"), { target: { value: "Beitrag" } });
  fireEvent.change(ui.getByLabelText("Einzelpreis (CHF)"), { target: { value: "12.50" } });
  const total = () => ui.getByText(/^\d+ ausgewählt · /).textContent;
  expect(total()).toContain(money(800 * 1250));
  fireEvent.change(ui.getByLabelText("Menge"), { target: { value: "2" } });
  expect(total()).toContain(money(800 * 2500));
  fireEvent.change(ui.getByLabelText("Team"), { target: { value: "3" } });
  fireEvent.click(ui.getByRole("button", { name: "200 Treffer abwählen" }));
  expect(total()).toContain(money(600 * 2500));
  expect(ui.getByText(/600 ausserhalb des Filters/)).toBeTruthy();
  fireEvent.click(ui.getByText("Rückgängig"));
  expect(total()).toContain(money(800 * 2500));
  expect(ui.getByText("200 von 200 Treffern ausgewählt")).toBeTruthy();
  fireEvent.change(ui.getByRole("searchbox", { name: "Empfänger suchen" }), { target: { value: "Mitglied 799" } });
  expect(ui.getByText("1 von 1 Treffern ausgewählt")).toBeTruthy();

  // The two invalid contacts are beyond page one, one outside the search.
  fireEvent.click(ui.getByText("Adressen prüfen"));
  const email = ui.getByLabelText(/^E-Mail \(leer/);
  expect(document.activeElement).toBe(email);
  expect(email.getAttribute("aria-invalid")).toBe("true");
  fireEvent.change(email, { target: { value: "ok@example.invalid" } });
  fireEvent.click(ui.getByText("Nächste Adresse prüfen (1)"));
  const city = ui.getByLabelText(/^Ort/);
  expect(document.activeElement).toBe(city);
  fireEvent.change(city, { target: { value: "Bern" } });
  expect(ui.queryByText("Adressen prüfen")).toBeNull();
  fireEvent.click(ui.getByText("Fertig"));
  expect(total()).toContain(money(800 * 2500));
  expect(people[799].city).toBe("");
  expect(people[32].email).toBe("invalid");

  fireEvent.change(ui.getByLabelText("Rechnungstitel"), { target: { value: "Beitrag" } });
  fireEvent.change(ui.getByLabelText("Leistungszeitraum"), { target: { value: "Saison" } });
  fireEvent.click(ui.getByText("Lauf prüfen"));
  expect(ui.getByText(/Bereits in diesem Lauf erfasst · 1 von 800/)).toBeTruthy();
  fireEvent.change(ui.getByLabelText("Auswahl durchsuchen"), { target: { value: " bern " } });
  expect(ui.getByText("Mitglied 799")).toBeTruthy();
  expect(ui.getByText("Im Lauf erfasst")).toBeTruthy();
  const start = ui.getByText("Lauf starten") as HTMLButtonElement;
  expect(start.disabled).toBe(true);
  fireEvent.click(start);
  fireEvent.click(ui.getByText("Alle anzeigen"));
  expect(start.disabled).toBe(false);
  expect(ui.getByText(/1–25 von 800/)).toBeTruthy();
  expect(runInvoiceCommand).not.toHaveBeenCalled();
}, 15000);

it("matches the stored invoice identity of a typed recipient", () => {
  expect(invoiceTarget({ key: "manual", name: "  Muster AG " })).toBe("manual:muster ag");
  expect(invoiceTarget({ key: "member:1", name: "Muster AG" })).toBe("member:1");
});
