import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(rel: string): string {
  return readFileSync(join(root, rel), "utf8");
}

function workspaceView(route: string, component: string): string {
  const wrapper = read(`app/(admin)/dashboard/finance/${route}/page.tsx`);
  expect(wrapper).toContain(`import { ${component} } from "./WorkspaceView"`);
  expect(wrapper).toContain(`<${component} searchParams={props.searchParams}`);
  expect(wrapper).toContain("FinanceWorkspaceTabs={FinanceWorkspaceTabs}");
  return read(`app/(admin)/dashboard/finance/${route}/WorkspaceView.tsx`);
}

describe("FIN-01B finance routes", () => {
  it("declares canonical /dashboard/finance workspace", () => {
    expect(read("app/(admin)/dashboard/finance/page.tsx")).toContain("FINANCE_WORKSPACE_ROUTE_V1");
    expect(read("lib/finance/finance-architecture.ts")).toContain('"/dashboard/finance"');
  });

  it("registers finance in canonical nav config", () => {
    expect(read("lib/nav/nav-config.ts")).toContain('href: "/dashboard/finance"');
    expect(read("lib/nav/nav-config.ts")).toContain("PERMISSIONS.FINANCE_VIEW");
  });

  it("declares FIN-07B commitments workspace route", () => {
    expect(workspaceView("commitments", "FinanceCommitmentsPage")).toContain(
      "FinanceCommitmentWorkspacePanel",
    );
    const panel = read("components/admin/finance/commitment/FinanceCommitmentWorkspacePanel.tsx");
    expect(panel).not.toContain('type="checkbox"');
    expect(read("lib/finance/capability-registry.ts")).toContain("COMMITMENTS");
  });

  it("declares FIN-07C commitment approval inbox route", () => {
    expect(read("app/(admin)/dashboard/finance/commitments/approvals/page.tsx")).toContain(
      "FinanceCommitmentApprovalInboxPanel",
    );
    const panel = read("components/admin/finance/commitment/FinanceCommitmentApprovalInboxPanel.tsx");
    expect(panel).not.toContain('type="checkbox"');
  });

  it("declares FIN-03A actuals workspace route", () => {
    expect(workspaceView("actuals", "FinanceActualsPage")).toContain(
      "FinanceActualsWorkspacePanel",
    );
    expect(read("lib/finance/capability-registry.ts")).toContain("/dashboard/finance/actuals");
    const panel = read("components/admin/finance/FinanceActualsWorkspacePanel.tsx");
    expect(panel).not.toContain('type="checkbox"');
  });

  it("declares FIN-06A publishing foundation route", () => {
    expect(read("app/(admin)/dashboard/finance/publishing/page.tsx")).toContain(
      "FinancePublishingFoundationPanel",
    );
    expect(read("app/(admin)/dashboard/finance/publishing/page.tsx")).not.toContain(
      'type="checkbox"',
    );
  });

  it("declares FIN-01D budget workspace route", () => {
    expect(workspaceView("budget", "FinanceBudgetPage")).toContain(
      "FinanceBudgetWorkspacePanel",
    );
    expect(workspaceView("budget", "FinanceBudgetPage")).toContain(
      "showBudget={workspace.showBudgetNav}",
    );
    expect(workspaceView("budget", "FinanceBudgetPage")).not.toContain(
      "FinanceCapabilityNav",
    );
    const panel = read("components/admin/finance/FinanceBudgetWorkspacePanel.tsx");
    expect(panel).not.toContain('type="checkbox"');
  });

  it("declares FIN-01C financial structure builder route", () => {
    expect(read("app/(admin)/dashboard/finance/structure/page.tsx")).toContain(
      "FinanceStructureBuilderPanel",
    );
    expect(read("lib/finance/capability-registry.ts")).toContain("/dashboard/finance/structure");
  });

  it("uses canonical switch toggles for capability settings (binary control compliance)", () => {
    const panel = read("components/admin/finance/FinanceSettingsPanel.tsx");
    expect(panel).toContain("@/components/ui/SwitchToggle");
    expect(panel).toMatch(/SwitchToggle|SwitchThumb/);
    expect(panel).not.toContain('type="checkbox"');
  });

  it("uses searchable ISO 4217 base currency selector (FIN-01E R3)", () => {
    const panel = read("components/admin/finance/FinanceSettingsPanel.tsx");
    expect(panel).toContain("FinanceBaseCurrencySelector");
    expect(panel).not.toMatch(/name="baseCurrency"/);
  });

  it("formats Finance overview amounts with tenant formatting locale (FIN-01E R5)", () => {
    const overviewPage = read("app/(admin)/dashboard/finance/page.tsx");
    expect(overviewPage).toContain("formattingLocale");
    expect(overviewPage).not.toContain("getLocale");

    const budgetPage = workspaceView("budget", "FinanceBudgetPage");
    expect(budgetPage).toContain("formattingLocale={workspace.formattingLocale}");

    const panel = read("components/admin/finance/FinanceBudgetWorkspacePanel.tsx");
    expect(panel).toContain("formattingLocale:");
    expect(panel).not.toContain("useLocale");
  });
});
