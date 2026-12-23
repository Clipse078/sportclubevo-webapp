// @vitest-environment jsdom
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { Contact } from "@/lib/finance/invoicing/model";
import { GroupPicker } from "../GroupPicker";

vi.mock("@/components/shared/PersonAvatar", () => ({ PersonAvatar: () => null }));
afterEach(cleanup);

const people: Contact[] = Array.from({ length: 1001 }, (_, i) => ({
  key: `member:${i}`, name: `Kontakt ${i}`, email: "", street: "", city: "",
  houseNumber: "", postalCode: "", countryCode: "CH",
  groupLabels: [i < 28 ? "Junioren" : "Kinderfussball"],
}));

function Fixture() {
  const [selected, setSelected] = useState<Contact[]>([people[1000]!]);
  const [single, setSingle] = useState(true);
  return (
    <>
      <output>{single ? "Einzel" : "Lauf"} · {selected.length} · {selected[0]?.key}</output>
      <GroupPicker people={people} members single={single} billed={new Set()}
        problems={new Set()} selected={selected} change={(next, mode) => {
          setSelected(next);
          setSingle(mode);
        }} />
    </>
  );
}

const button = (name: RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;

it("keeps the hidden recipient across pages and restores single mode on undo", () => {
  render(<Fixture />);
  fireEvent.change(screen.getByLabelText("Empfänger suchen"), { target: { value: "JUNIOREN" } });
  fireEvent.click(button(/^Nächste$/));
  fireEvent.click(button(/^Seite auswählen \(3\) · Sammellauf$/));
  expect(screen.getByText("Lauf · 4 · member:1000")).toBeTruthy();
  fireEvent.click(button(/^Rückgängig$/));
  expect(screen.getByText("Einzel · 1 · member:1000")).toBeTruthy();
  fireEvent.click(button(/^Alle 28 auswählen/));
  expect(screen.getByText("Lauf · 29 · member:1000")).toBeTruthy();
  fireEvent.click(button(/^Seite abwählen \(3\)$/));
  expect(screen.getByText("Lauf · 26 · member:1000")).toBeTruthy();
  fireEvent.click(button(/^25 Treffer abwählen$/));
  expect(screen.getByText("Lauf · 1 · member:1000")).toBeTruthy();
});

it("keeps page selection available when the full filter exceeds the run limit", () => {
  render(<Fixture />);
  expect(button(/^Alle 1001 auswählen/).disabled).toBe(true);
  fireEvent.click(button(/^Seite auswählen \(25\)/));
  expect(screen.getByText("Lauf · 26 · member:1000")).toBeTruthy();
});
