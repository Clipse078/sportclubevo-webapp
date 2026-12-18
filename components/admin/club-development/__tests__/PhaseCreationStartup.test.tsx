/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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
