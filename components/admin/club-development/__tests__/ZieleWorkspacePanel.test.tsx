// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import ZieleWorkspacePanel from "../ZieleWorkspacePanel";

vi.mock("next/navigation", () => ({
  useRouter: () => ({}),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("../GoalBoard", () => ({ default: () => null }));
vi.mock("@/components/admin/targets/CreateTargetWorkspaceCollapsibleCard", () => ({ default: () => null }));
afterEach(cleanup);

type Props = ComponentProps<typeof ZieleWorkspacePanel>;
function mount() {
  const targets = [
    { id: "shared", title: "Saison", status: "ACTIVE", linkedClubStrategyId: "a", linkedClubStrategyTitle: "Jugend" },
    { id: "hidden", title: "Turnier", status: "ACTIVE", linkedClubStrategyId: "restricted", linkedClubStrategyTitle: "Intern" },
  ] as unknown as Props["targets"];
  const strategies = [
    { id: "a", title: "Jugend", focusTargetIds: ["shared"] },
    { id: "b", title: "Sport", focusTargetIds: ["shared"] },
  ] as unknown as Props["strategies"];
  return render(<ZieleWorkspacePanel targets={targets} strategies={strategies}
    focusTargetIds={new Set(["shared","hidden"])} canManageTargets={false} />);
}

it("keeps the selected parent first and links to the other visible strategy once", () => {
  const ui = mount();
  fireEvent.click(ui.getByRole("button", { name: /Sport/ }));
  const row = within(ui.getByTestId("ziele-row-shared"));
  expect(row.getByRole("link", { name: "Sport" }).closest("a")?.href).toContain("strategyId=b");
  fireEvent.click(row.getByText("+ 1 weitere Strategie"));
  expect(row.getByText("Jugend").closest("a")?.href).toContain("strategyId=a");
  expect(ui.getByText("2 von 2 Zielen")).toBeTruthy();
  expect(ui.queryByTestId("ziele-toolbar-create")).toBeNull();
});

it("keeps restricted strategy labels and links out of the flat list", () => {
  const ui = mount();
  fireEvent.click(ui.getByRole("button", { name: "Alle Ziele als Liste" }));
  const row = ui.getByTestId("ziele-row-hidden");
  expect(row.textContent).toContain("Keine sichtbare Strategie");
  expect(row.innerHTML).not.toMatch(/Intern|restricted|Schwerpunkt/);
  expect(ui.getAllByTestId("ziele-row-shared")).toHaveLength(1);
});
