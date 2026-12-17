// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { BankLinks } from "../BankLinks";
import { BankPilot } from "../BankPilot";
import { Receivables } from "../Receivables";
import { bankOverview, changeBank } from "../bank-actions";
import { pilotStatus, changePilot } from "../pilot-actions";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }), useSearchParams: () => new URLSearchParams(),
}));
vi.mock("../bank-actions", () => ({
  bankOverview: vi.fn(async () => ({ banks: [{ id: "demo", name: "Testbank" }], links: [] })),
  changeBank: vi.fn(),
}));
vi.mock("../pilot-actions", () => ({
  pilotStatus: vi.fn(async () => ({ name: "Musterverein", recommended: true, state: null, available: false })),
  changePilot: vi.fn(),
}));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

it("renders authorized initial state without repeating reads or requesting consent", () => {
  render(<>
    <BankPilot tenantId="club" initial={{ name: "Musterverein", recommended: true, state: null, available: false }} />
    <BankLinks tenantId="club" initial={{ banks: [{ id: "demo", name: "Testbank" }], links: [] }} />
  </>);
  expect(screen.getByText("Anbindung anfragen")).toBeTruthy();
  expect(screen.getByLabelText("Bank wählen")).toBeTruthy();
  for (const action of [bankOverview, pilotStatus, changeBank, changePilot]) expect(action).not.toHaveBeenCalled();
});

it("recovers the failed sections independently without initiating a connection", async () => {
  render(<><BankPilot tenantId="club" initial={null} /><BankLinks tenantId="club" initial={null} /></>);
  fireEvent.click(screen.getByText("Erneut laden"));
  await screen.findByLabelText("Bank wählen");
  expect(pilotStatus).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Erneut prüfen"));
  await screen.findByText("Anbindung anfragen");
  expect(bankOverview).toHaveBeenCalledTimes(1);
  expect(pilotStatus).toHaveBeenCalledTimes(1);
  expect(changeBank).not.toHaveBeenCalled();
  expect(changePilot).not.toHaveBeenCalled();
});

function review(response: unknown) {
  const api = vi.fn(async () => Response.json(response));
  vi.stubGlobal("fetch", api);
  render(<Receivables tenantId="club" bankOnly initialBank={{ banks: [], links: [] }} day="2026-12-16" rows={[]} filter="" />);
  const file = new File(["<synthetic/>"], "test.xml");
  fireEvent.drop(screen.getByLabelText("Kontoauszug wählen"), { dataTransfer: { files: [file] } });
  return api;
}

it("shows 40 rows at a time, keeps original positions and clears exceptions-only on period changes", async () => {
  const api = review({ token: "test", applied: 0, lines: Array.from({ length: 800 }, (_, i) => ({
    date: i === 70 ? "2026-10-05" : "2026-11-01",
    reason: i === 70 ? "Prüfen" : "", reference: "Test", amountMinor: 100,
  })) });
  await screen.findByText("Position 40");
  expect(screen.queryByText("Position 41")).toBeNull();
  fireEvent.click(screen.getByText(/Weitere Buchungen anzeigen/));
  expect(screen.getByText("Position 80")).toBeTruthy();
  fireEvent.click(screen.getByText("Nur Abweichungen anzeigen"));
  expect(screen.getByRole("heading", { name: "1 Abweichung" })).toBeTruthy();
  expect(screen.getByText(/799 Treffer ausgeblendet/)).toBeTruthy();
  expect(screen.getByText("Position 71")).toBeTruthy();
  expect(screen.queryByText(/Treffer verbuchen/)).toBeNull();
  fireEvent.click(screen.getByText("November"));
  expect(screen.getByText("Position 1")).toBeTruthy();
  expect(screen.queryByText("Position 71")).toBeNull();
  expect(screen.queryByText(/Treffer verbuchen/)).toBeNull();
  fireEvent.click(screen.getByText("Alle 2 Monate"));
  expect(screen.getByText(/799 Treffer verbuchen/)).toBeTruthy();
  fireEvent.click(screen.getByText("Vorschau verwerfen"));
  expect(api).toHaveBeenCalledTimes(1);
});

it("blocks confirmation when a statement has no review token", async () => {
  const api = review({ lines: [{ amountMinor: 500 }] });
  await screen.findByText(/Vorschau nicht verfügbar/);
  expect(screen.queryByText(/Treffer verbuchen/)).toBeNull();
  expect(api).toHaveBeenCalledTimes(1);
});

it("keeps pending bank requests intact when checking status or cancelling withdrawal", async () => {
  const initial = {name:"Musterverein", recommended:true, state:"REQUESTED" as const, available:false};
  vi.mocked(pilotStatus).mockResolvedValueOnce({...initial,state:"WAITING"});
  render(<BankPilot tenantId="club" initial={initial} />);
  expect(screen.getByText("Auszug importieren").getAttribute("href")).toBe("#auszug");
  fireEvent.click(screen.getByText("Anfrage zurückziehen"));
  fireEvent.click(screen.getByText("Beibehalten"));
  fireEvent.click(screen.getByText("Status prüfen"));
  await screen.findByText("Rückmeldung der Bank ausstehend");
  expect(changePilot).not.toHaveBeenCalled();
});
