// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { StrategyTargetOverview } from "@/lib/club-development/strategy-overview";
import DevelopmentTree from "../DevelopmentTree";

const { refresh, request } = vi.hoisted(() => ({ refresh: vi.fn(), request: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/vereinsleitung/club-entwicklung",
  useSearchParams: () => new URLSearchParams(),
}));

function goal(id: string, title: string, status: string): StrategyTargetOverview {
  return {
    id, title, status, createdAt: "2026-12-01T00:00:00Z", publicReference: null,
    responsibleLabel: null, orgUnitLabel: null, outcomeProgressPercent: null,
    linkedInitiativeCount: 0, deliveryProgressPercent: null, deliveryProgressCaption: "",
    linkedClubStrategyId: "synthetic-strategy", linkedClubStrategyTitle: "Synthetic strategy",
    outcomeProgressUnknownReason: null, deliveryProgressUnknownReason: null, metrics: [],
  };
}
const groups = [{
  id: "synthetic-strategy", state: "Aktiv", title: "Synthetic strategy", owner: null,
  progress: "1/2 Ziele",
  goals: [goal("goal-a", "Synthetic goal A", "ACTIVE"), goal("goal-b", "Synthetic goal B", "COMPLETED")],
}];
function tree(manage: boolean) {
  return <DevelopmentTree groups={groups} independent={[]} detail manage={manage} canAssign={manage}
    readTasks={false} editTasks={false} options={[]} zone="Europe/Zurich"
    storageKey="synthetic-tenant:synthetic-user" />;
}

beforeEach(() => {
  request.mockReset(); refresh.mockReset(); sessionStorage.clear();
  vi.stubGlobal("fetch", request);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Consolidated strategy detail hierarchy", () => {
  it("renders each linked goal once with its own status, no duplicate strategy or write controls for a reader", () => {
    render(tree(false));
    expect(screen.getAllByText("Synthetic goal A")).toHaveLength(1);
    expect(screen.getAllByText("Synthetic goal B")).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Synthetic goal A" }).getAttribute("href")).toContain("/vereinsleitung/targets/goal-a");
    expect(screen.getByText("Aktiv")).toBeInTheDocument();
    expect(screen.getByText("Erreicht")).toBeInTheDocument();
    expect(screen.queryByText("Synthetic strategy")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Ziel hinzufügen|Reihenfolge ändern|löschen/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(request).not.toHaveBeenCalled();
  });

  it("creates a new goal inline, scoped to its strategy, and refreshes only after the synthetic response", async () => {
    request.mockResolvedValue({ ok: true, json: async () => ({ target: { id: "synthetic-created" } }) });
    render(tree(true));
    fireEvent.click(screen.getByRole("button", { name: "Ziel hinzufügen" }));
    const input = screen.getByRole("textbox", { name: "Ziel · Titel" });
    expect(input.closest('[data-sce-contextual-create-flow="inline-collapsible"]')).not.toBeNull();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.change(input, { target: { value: "  Synthetic new goal  " } });
    fireEvent.click(screen.getByRole("button", { name: "Erstellen" }));
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith("/api/targets", expect.objectContaining({
      method: "POST", body: JSON.stringify({ title: "Synthetic new goal", strategyId: "synthetic-strategy" }),
    }));
  });
});
