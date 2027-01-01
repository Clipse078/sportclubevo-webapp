import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import BudgetRoute from "@/app/(admin)/(finance-budget)/dashboard/finance/budget/page";

const { season, budget, provider, chrome, tabs } = vi.hoisted(() => ({
  season: vi.fn(),
  budget: vi.fn(),
  provider: vi.fn(),
  chrome: vi.fn(),
  tabs: vi.fn(),
}));
vi.mock("@/lib/finance/server/current-finance-season", () => ({ currentFinanceSeason: season }));
vi.mock("@/app/(admin)/dashboard/finance/budget/WorkspaceView", () => ({ loadFinanceBudgetPageNode: budget }));
vi.mock("@/components/admin/finance/SeasonProvider", () => ({ SeasonProvider: provider }));
vi.mock("@/components/sce/workspace/SceWorkspaceChrome", () => ({ SceWorkspaceChrome: chrome }));
vi.mock("@/components/admin/finance/FinanceWorkspaceTabs", () => ({ FinanceWorkspaceTabs: tabs }));

beforeEach(() => vi.resetAllMocks());
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const panel = readFileSync(
  join(process.cwd(), "components/admin/finance/FinanceBudgetWorkspacePanel.tsx"),
  "utf8",
);
const actions = readFileSync(
  join(process.cwd(), "app/(admin)/dashboard/finance/budget/actions.ts"),
  "utf8",
);

describe("FIN-01D budget editing performance contract", () => {
  it("keeps keystrokes local-first without router refresh per line save", () => {
    expect(panel).toContain("onLocalDraftChange");
    expect(panel).toContain("onPersist");
    expect(panel).not.toMatch(/onChange=\{[^}]*saveBudgetLineAction/);
    expect(panel).not.toMatch(/onChange=\{[^}]*router\.refresh/);
    const saveCalls = panel.match(/saveBudgetLineAction/g) ?? [];
    expect(saveCalls.length).toBeGreaterThanOrEqual(1);
    expect(panel).toContain("flushPendingLineSaves");
    expect(panel).not.toMatch(/disabled=\{workspacePending\}[\s\S]{0,120}type="text"/);
  });

  it("derives totals from local draft state", () => {
    expect(panel).toContain("budgetTotalsFromDraft");
    expect(panel).toContain("formatBudgetPlanningMinor");
    expect(panel).not.toContain("toFixed(2)");
  });

  it("uses financial year placeholder instead of implicit first year", () => {
    expect(panel).toContain("yearPlaceholder");
    expect(panel).toContain('value={selectedYearId ?? ""}');
    const route = readFileSync(join(process.cwd(), "app/(admin)/(finance-budget)/dashboard/finance/budget/page.tsx"), "utf8");
    expect(route).toContain("loadFinanceBudgetPageNode({searchParams:props.searchParams, SceWorkspaceChrome, FinanceWorkspaceTabs})");
    expect(route).not.toContain("<FinanceBudgetPage");
    expect(route).toContain("const [period, content] = await Promise.all([");
    expect(route).toContain("currentFinanceSeason()");
    expect(route).toContain("<SeasonProvider {...period}>{content}</SeasonProvider>");
    expect(existsSync(join(process.cwd(), "app/(admin)/(finance-budget)/dashboard/finance/budget/loading.tsx"))).toBe(false);
    expect(route).toContain("renderInitialRoute(view, deadline, <SceModuleRouteLoading module={SCE_DASHBOARD_SEGMENT_LOADING_MODULE} />)");
    const budgetPage = readFileSync(
      join(process.cwd(), "app/(admin)/dashboard/finance/budget/WorkspaceView.tsx"),
      "utf8",
    );
    expect(budgetPage).toContain("selectedYearId={selectedYearId}");
    expect(budgetPage).toContain("baseCurrency={baseCurrency}");
    expect(budgetPage).not.toContain("years[0]");
  });

  it("still revalidates budget route only at server action boundary", () => {
    expect(actions).toContain('revalidatePath("/dashboard/finance/budget")');
  });
});

describe("finance budget route's single authorised render", () => {
  it("starts both reads, then renders the unchanged season context and exact content", async () => {
    const period = { season: { start: "2026-07-01", end: "2027-06-30" }, zone: "Europe/Zurich", day: "2027-01-01" };
    const content = createElement("main", null, "Budget");
    let resolveSeason!: (value: typeof period) => void;
    let resolveBudget!: (value: typeof content) => void;
    season.mockImplementation(() => new Promise<typeof period>(resolve => { resolveSeason = resolve; }));
    budget.mockImplementation(() => new Promise<typeof content>(resolve => { resolveBudget = resolve; }));
    const searchParams = Promise.resolve({ yearId: "active" });
    const result = BudgetRoute({ searchParams });
    expect(season).toHaveBeenCalledOnce();
    expect(budget).toHaveBeenCalledWith({searchParams, SceWorkspaceChrome: chrome, FinanceWorkspaceTabs: tabs});
    resolveBudget(content);
    resolveSeason(period);
    const node = await result;
    expect(node.type).toBe(provider);
    expect(node.props).toEqual({...period, children:content});
  });

  it("does not return content when either authorised reader rejects", async () => {
    season.mockResolvedValue({ season: {}, zone: "Europe/Zurich", day: "2027-01-01" });
    budget.mockRejectedValueOnce(new Error("budget forbidden")).mockResolvedValueOnce(createElement("main"));
    await expect(BudgetRoute({searchParams:Promise.resolve({})})).rejects.toThrow("budget forbidden");
    season.mockRejectedValueOnce(new Error("season forbidden"));
    await expect(BudgetRoute({searchParams:Promise.resolve({})})).rejects.toThrow("season forbidden");
  });
});
