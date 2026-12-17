// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import ZieleWorkspacePanel from "../ZieleWorkspacePanel";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useRouter: () => ({refresh}),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("../GoalBoard", () => ({ default: () => null }));
vi.mock("@/components/admin/targets/CreateTargetWorkspaceCollapsibleCard", () => ({ default: () => null }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); refresh.mockClear(); });

type Props = ComponentProps<typeof ZieleWorkspacePanel>;
function mount(manage = false) {
  const targets = [
    { id: "shared", title: "Saison", status: "ACTIVE", linkedClubStrategyId: "a", linkedClubStrategyTitle: "Jugend" },
    { id: "hidden", title: "Turnier", status: "ACTIVE", linkedClubStrategyId: "restricted", linkedClubStrategyTitle: "Intern" },
  ] as unknown as Props["targets"];
  const strategies = [
    { id: "a", title: "Jugend", focusTargetIds: ["shared"] },
    { id: "b", title: "Sport", focusTargetIds: ["shared"] },
  ] as unknown as Props["strategies"];
  return render(<ZieleWorkspacePanel targets={targets} strategies={strategies}
    focusTargetIds={new Set(["shared","hidden"])} canManageTargets={manage} />);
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

it("offers no link control to readers or for goals already in every strategy", () => {
  const reader = mount();
  fireEvent.click(reader.getByRole("button", { name: "Alle Ziele als Liste" }));
  expect(reader.queryByText("Verknüpfen")).toBeNull();
  reader.unmount();
  const manager = mount(true);
  fireEvent.click(manager.getByRole("button", { name: /Sport/ }));
  expect(manager.queryByText("Verknüpfen")).toBeNull();
});

it("allows cancelling or linking from the flat list and reports a refusal", async () => {
  const post = vi.fn().mockResolvedValue({ ok: false, status: 403 });
  vi.stubGlobal("fetch", post);
  const ui = mount(true);
  fireEvent.click(ui.getByRole("button", { name: "Alle Ziele als Liste" }));
  const trigger = ui.getByRole("button", { name: /Turnier mit Strategie/ });
  fireEvent.click(trigger);
  fireEvent.keyDown(ui.getByLabelText("Strategie auswählen"), { key: "Escape" });
  expect(document.activeElement).toBe(trigger);
  expect(post).not.toHaveBeenCalled();
  fireEvent.click(trigger);
  fireEvent.change(ui.getByLabelText("Strategie auswählen"), { target: { value: "a" } });
  fireEvent.click(ui.getByRole("button", { name: "Verknüpfen" }));
  expect(await ui.findByText(/Verknüpfung fehlgeschlagen/)).toBeTruthy();
  expect(post).toHaveBeenCalledTimes(1);
  expect(refresh).not.toHaveBeenCalled();
});

it("accepts only local goal drops and links once without deleting other relationships", async () => {
  const post = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
  vi.stubGlobal("fetch", post);
  const ui = mount(true);
  fireEvent.click(ui.getByRole("button", { name: /Ohne sichtbare Strategie/ }));
  const trigger = ui.getByRole("button", { name: /Turnier mit Strategie/ });
  const destination = ui.getByRole("button", { name: /Jugend/ });
  const dataTransfer = { setData: vi.fn(), getData: vi.fn().mockReturnValue("hidden") };
  fireEvent.dragStart(trigger, { dataTransfer });
  fireEvent.dragEnd(trigger);
  fireEvent.drop(destination, { dataTransfer });
  expect(post).not.toHaveBeenCalled();
  fireEvent.dragStart(trigger, { dataTransfer });
  dataTransfer.getData.mockReturnValueOnce("other");
  fireEvent.drop(destination, { dataTransfer });
  expect(post).not.toHaveBeenCalled();
  fireEvent.drop(destination, { dataTransfer });
  expect(await ui.findByText(/Ziel mit „Jugend“ verknüpft/)).toBeTruthy();
  expect(post).toHaveBeenCalledTimes(1);
  expect(post).toHaveBeenCalledWith("/api/club-development/club-strategy/focus-targets", expect.objectContaining({
    method: "POST", body: JSON.stringify({ targetId: "hidden", clubStrategyId: "a" }),
  }));
  expect(refresh).toHaveBeenCalledTimes(1);
});

it("dismisses a pending selection when changing views without writing or reopening it", () => {
  const post = vi.fn();
  vi.stubGlobal("fetch", post);
  const ui = mount(true);
  fireEvent.click(ui.getByRole("button", { name: /Ohne sichtbare Strategie/ }));
  fireEvent.click(ui.getByRole("button", { name: /Turnier mit Strategie/ }));
  fireEvent.change(ui.getByLabelText("Strategie auswählen"), { target: { value: "a" } });
  fireEvent.click(ui.getByRole("button", { name: "Alle Ziele als Liste" }));
  expect(ui.queryByLabelText("Strategie auswählen")).toBeNull();
  expect(post).not.toHaveBeenCalled();
});
