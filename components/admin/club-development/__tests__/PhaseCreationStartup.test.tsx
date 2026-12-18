/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import PhaseCard from "../UmsetzungsplanungPhaseCard";
import UmsetzungsplanungWorkspace from "../UmsetzungsplanungWorkspace";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("../UmsetzungsplanungUnplannedPanel", () => ({ default: () => null }));
afterEach(cleanup);

it("keeps the create action unavailable to readers", () => {
  render(<UmsetzungsplanungWorkspace sprints={[]} canManageSprints={false} />);
  expect(screen.queryByTestId("umsetzungsplanung-toolbar-create")).toBeNull();
});

it("opens the deferred form on the first click and confirms before losing a draft", async () => {
  render(<UmsetzungsplanungWorkspace sprints={[]} canManageSprints />);
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(screen.getByTestId("umsetzungsplanung-toolbar-create"));
  const title = await screen.findByLabelText(/Titel/, {}, { timeout: 4000 });
  fireEvent.change(title, { target: { value: "Saisonstart" } });
  fireEvent.click(screen.getByRole("button", { name: "Abbrechen" }));
  expect(title).toHaveValue("Saisonstart");
  expect(screen.getByRole("button", { name: /verwerfen/i })).toBeTruthy();
});

it("does not scan move destinations while a phase is collapsed", () => {
  let reads = 0;
  const options = Array.from({ length: 1000 }, (_, index) => ({
    get id() { reads++; return String(index); },
    slug: String(index), title: String(index), status: "PLANNED" as const,
  }));
  render(<PhaseCard
    sprint={{ id: "0", slug: "start", title: "Saisonstart", status: "PLANNED", goal: null,
      startsAt: "2026-12-01T23:30:00Z", endsAt: null, owner: null }}
    phaseOptions={options}
    canManageSprints
  />);
  expect(screen.getByText(/02\. Dez/)).toBeTruthy();
  expect(reads).toBe(0);
});
