import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const panel = readFileSync(
  join(process.cwd(), "components/admin/finance/FinanceBudgetWorkspacePanel.tsx"),
  "utf8",
);

describe("FIN-01D budget workspace UX", () => {
  it("uses prerequisite nudges without checkboxes", () => {
    expect(panel).toContain("noYearTitle");
    expect(panel).toContain("noAccountsTitle");
    expect(panel).not.toContain('type="checkbox"');
  });

  it("uses approval confirmation dialog rather than toggle", () => {
    expect(panel).toContain("approveDialogTitle");
    expect(panel).toContain("approveBudgetAction");
    expect(panel).toContain("approveBlockedPendingSave");
  });

  it("labels planned amount inputs for accessibility", () => {
    expect(panel).toContain("aria-label");
    expect(panel).toContain("plannedAmountLabel");
  });

  it("separates local draft updates from blur persistence", () => {
    expect(panel).toContain("onLocalDraftChange");
    expect(panel).toContain("onPersist");
    expect(panel).toContain("normalizeBudgetAmountInput");
  });

  it("requires a selected financial year before showing budget workspace", () => {
    expect(panel).toContain("selectYearHint");
    expect(panel).toContain("yearSelected");
  });

  it("surfaces tenant base currency context beside the financial year", () => {
    expect(panel).toContain("currencyLabel");
    expect(panel).toContain("data-budget-currency");
    expect(panel).toContain("baseCurrency");
    expect(panel).toContain("formatBudgetPlanningWholeMajorNumber");
    expect(panel).toContain("formatBudgetPlanningMinor");
    expect(panel).toContain("FINANCE_CURRENCY_CONTEXT_CLASS");
    expect(panel).toContain("SceToolbarSelect");
  });

  it("uses shared dark finance surface primitives", () => {
    expect(panel).toContain("FINANCE_SECTION_SURFACE_CLASS");
    expect(panel).toContain("FINANCE_SUMMARY_SURFACE_CLASS");
    expect(panel).toContain("data-budget-summary=\"result\"");
  });

  it("FIN-02A surfaces readiness, baseline, and revision without checkboxes", () => {
    expect(panel).toContain("readinessTitle");
    expect(panel).toContain("governanceBaselineTitle");
    expect(panel).toContain("rebaselineDialogTitle");
    expect(panel).toContain("currentBaselineBadge");
    expect(panel).toContain("startWorkingRevisionAction");
    expect(panel).not.toContain('type="checkbox"');
  });

  it("FIN-02A R2 surfaces calm workspace persistence feedback without per-line toasts", () => {
    expect(panel).toContain("deriveBudgetWorkspacePersistencePhase");
    expect(panel).toContain("Finance.budget.persistence");
    expect(panel).toContain("data-budget-persistence");
    expect(panel).toContain("onPersistencePhaseChange");
    expect(panel).not.toMatch(/toast/i);
  });

  it("FIN-02A R2 labels working-revision totals separately from governance baseline", () => {
    expect(panel).toContain("workingRevisionTotalsScope");
    expect(panel).toContain("data-budget-editable-scope");
    expect(panel).toContain('"working-revision"');
  });

  it("FIN-02C uses create dialog with segmented choice (no checkboxes)", () => {
    expect(panel).toContain("createAnnualBudgetAction");
    expect(panel).toContain("createDialogTitle");
    expect(panel).toContain("SceSegmentedControl");
    expect(panel).toContain("createModeEmpty");
    expect(panel).toContain("createModeCopy");
    expect(panel).not.toContain('type="checkbox"');
  });

  it("FIN-02C R1 binds income and expense section headings to snapshot financeYearName", () => {
    expect(panel).toContain('incomeSectionWithYear", { year: props.snapshot.financeYearName }');
    expect(panel).toContain('expenseSectionWithYear", { year: props.snapshot.financeYearName }');
    expect(panel).not.toContain('title={t("incomeSection")}');
    expect(panel).not.toContain('title={t("expenseSection")}');
    expect(panel).not.toContain("toLocaleDateString(props.snapshot.financeYear");
    expect(panel).not.toContain("startDate");
    expect(panel).toContain("break-words");
    expect(panel).toContain('key={`${selectedYearId}:${snapshot.versionId}:${readOnly ? "read" : "edit"}`}');
  });

  it("FIN-02C R1 preserves tenant-defined year names verbatim via translation year param", () => {
    const de = readFileSync(join(process.cwd(), "messages/de.json"), "utf8");
    expect(de).toContain('"incomeSectionWithYear": "Einnahmen · {year}"');
    expect(de).toContain('"expenseSectionWithYear": "Ausgaben · {year}"');
  });
});

it("bounds the initial account table while computing the chart from every draft row", () => {
  expect(panel).toContain("props.rows.slice(0, limit)");
  expect(panel).toContain("setLimit(n => n + 25)");
  expect(panel).toContain("rows={props.snapshot.rows.filter");
});

it("uses server totals for read-only views and sparse draft overrides for editors",()=>{
  expect(panel).toContain("props.readOnly ? props.snapshot.totals : budgetTotalsFromDraft");
  expect(panel).toContain("useState<BudgetDraftAmounts>({})");
  expect(panel).not.toContain("buildBudgetDraftAmounts(props.snapshot.rows)");
});
