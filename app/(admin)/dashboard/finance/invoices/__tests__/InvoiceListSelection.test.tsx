// @vitest-environment jsdom
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { InvoiceListSelection, canOperate } from "../InvoiceListSelection";
import type { Row } from "@/lib/finance/invoicing/model";

afterEach(cleanup);
const day = "2026-12-23";
const rows: Row[] = Array.from({ length: 60 }, (_, i) => ({
  id: String(i), number: `INV-${i}`, batch: "Winter", title: "Beitrag",
  amountMinor: 1000, status: "OPEN", dueOn: "2026-11-01", issuedOn: "2026-10-01",
  email: `person${i}@example.invalid`, name: `Kontakt ${i}`, target: `member:${i}`,
  sent: false, dispatch: null, remindedOn: null, reference: String(i), events: [],
}));

function Fixture({ invoices = rows, execute = vi.fn() }: { invoices?: Row[]; execute?: () => void }) {
  const [picked, pick] = useState<string[]>([]);
  return <InvoiceListSelection rows={invoices} day={day} limit={25} picked={picked}
    chosen={invoices.filter(row => picked.includes(row.id))} pick={pick} execute={execute} />;
}

const button = (name: RegExp) => screen.getByRole("button", { name });

it("distinguishes shown and all matches, supports undo and excludes locked records", () => {
  const invoices = rows.map((r, i) => i === 0 ? { ...r, dispatch: "pending" } :
    i === 1 ? { ...r, status: "PAID" } : i === 2 ? { ...r, email: "" } :
    i === 3 ? { ...r, sent: true } : r);
  render(<Fixture invoices={invoices} />);
  fireEvent.change(screen.getByLabelText("Auswahlbereich"), { target: { value: "shown" } });
  fireEvent.click(button(/^Für Versand wählen \(21\)/));
  expect(screen.getByText("21 ausgewählt")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Auswahlbereich"), { target: { value: "all" } });
  fireEvent.click(button(/^Für Versand wählen \(56\)/));
  expect(screen.getByText("56 ausgewählt")).toBeTruthy();
  fireEvent.click(button(/^Rückgängig$/));
  expect(screen.getByText("21 ausgewählt")).toBeTruthy();
  fireEvent.click(button(/^Zum Erinnern wählen \(1\)/));
  expect(screen.getByText("1 ausgewählt")).toBeTruthy();
  fireEvent.click(button(/^Auswahl aufheben$/));
  expect(screen.queryByText("1 ausgewählt")).toBeNull();
});

it("bounds review rows and blocks confirmation while searching", () => {
  const execute = vi.fn();
  render(<Fixture execute={execute} />);
  fireEvent.click(button(/^Für Versand wählen/));
  expect(button(/^Stornieren$/)).toBeDisabled();
  expect(button(/^Zahlung erfassen$/)).toBeDisabled();
  fireEvent.click(button(/^Versenden$/));
  expect(screen.getAllByRole("article")).toHaveLength(25);
  fireEvent.click(button(/^Nächste$/));
  expect(screen.getByText("Kontakt 25")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Auswahl durchsuchen"), { target: { value: "INV-59" } });
  expect(screen.getAllByRole("article")).toHaveLength(1);
  expect(screen.getByText("Kontakt 59")).toBeTruthy();
  expect(button(/^Jetzt bestätigen/)).toBeDisabled();
  expect(execute).not.toHaveBeenCalled();
  fireEvent.click(button(/^Alle wieder anzeigen$/));
  fireEvent.click(button(/^Jetzt bestätigen \(60\)/));
  expect(execute).toHaveBeenCalledExactlyOnceWith("send");
});

it("invalidates confirmation if an invoice changes without a new selection", () => {
  const execute = vi.fn();
  const ui = render(<Fixture execute={execute} />);
  fireEvent.click(button(/^Für Versand wählen/));
  fireEvent.click(button(/^Versenden$/));
  ui.rerender(<Fixture execute={execute} invoices={rows.map((row, i) => i ? row : { ...row, amountMinor: 2000 })} />);
  expect(screen.getByRole("alert")).toBeTruthy();
  expect(button(/^Jetzt bestätigen/)).toBeDisabled();
  expect(execute).not.toHaveBeenCalled();
});

it("keeps paid and void single-only and excludes empty or locked groups", () => {
  for (const action of ["paid", "void"] as const) {
    expect(canOperate([], action, day)).toBe(false);
    expect(canOperate(rows, action, day)).toBe(false);
    expect(canOperate([rows[0]!], action, day)).toBe(true);
    expect(canOperate([{ ...rows[0]!, dispatch: "pending" }], action, day)).toBe(false);
  }
});
