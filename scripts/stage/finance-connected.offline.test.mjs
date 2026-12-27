// Existing runtime readers, no hosted database, no invoice/payment/banking or
// communication actions. The fixture only writes to its own memory database.
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { createConnectedFinanceFixture, connectedFinanceTenant as a, foreignFinanceTenant as b, currentYear, previousYear } from "./finance-connected-fixture.mjs";
import { loadBudgetWorkspaceSnapshot } from "../../lib/finance/services/finance-budget-query-service";
import { loadActualsWorkspaceSnapshot } from "../../lib/finance/services/finance-actual-query-service";
import { loadCurrentForecastOverviewSummary, loadForecastWorkspaceSnapshot } from "../../lib/finance/services/finance-forecast-query-service";
import { loadApprovedBudgetReportingReadModel } from "../../lib/finance/services/finance-reporting-query-service";
import { loadFinanceManagementOverviewReadModel, loadFinanceManagementPnlWorkspace, loadPeriodActivity } from "../../lib/finance/services/finance-management-reporting-query-service";
import { loadFinanceStructureSnapshot } from "../../lib/finance/services/finance-structure-query-service";
import { loadFinanceSetupSnapshot } from "../../lib/finance/services/finance-configuration-service";
import { PERMISSIONS as P } from "../../lib/permissions/permissions";

// Query services accept our explicit fixture client. Refuse any accidental
// use of request auth or the application's global database/audit write path.
vi.mock("@/auth", () => ({ auth: () => { throw new Error("Unexpected request auth in offline fixture"); } }));
vi.mock("@/lib/db/prisma", () => ({
  prisma: new Proxy({}, { get: () => { throw new Error("Unexpected global Prisma access in offline fixture"); } }),
}));

const context = (tenantId = a, denied = []) => ({
  tenantId, userId: "fictional-reader", permissionKeys: new Set([P.FINANCE_VIEW]),
  deniedPermissionKeys: new Set(denied),
});
const result = (incomeMinor, expenseMinor) => ({ incomeMinor, expenseMinor, resultMinor: incomeMinor - expenseMinor });
const planning = ({ incomeMinor, expenseMinor, resultMinor }) => ({ totalIncomeMinor: incomeMinor, totalExpenseMinor: expenseMinor, resultMinor });
const approved = result(150000, 90000);
const draft = result(170000, 100000);
const forecast = result(170000, 95000);
const actual = result(97000, 43000);
const ytd = result(75000, 38000);
const scale = (value, factor) => result(value.incomeMinor * factor, value.expenseMinor * factor);
const annual = financeYearId => ({ financeYearId, actualGrain: "ANNUAL_FULL_YEAR" });
const actualInput = requestedYearId => ({ requestedYearId, measurementMode: "FULL_YEAR", referenceDate: new Date("2026-12-31T00:00:00Z") });
let fixture, db;
beforeAll(async () => { fixture = await createConnectedFinanceFixture(); db = fixture.db; });
afterAll(async () => fixture?.close());

describe("connected management finance baseline", () => {
  test("default year, currency and structure agree across setup and planning readers", async () => {
    const ctx = context();
    const [setup, structure, budget, actuals, future, overview] = await Promise.all([
      loadFinanceSetupSnapshot(db, ctx), loadFinanceStructureSnapshot(db, ctx),
      loadBudgetWorkspaceSnapshot(db, ctx, null), loadActualsWorkspaceSnapshot(db, ctx, actualInput(null)),
      loadForecastWorkspaceSnapshot(db, ctx, null), loadFinanceManagementOverviewReadModel(db, ctx, annual(null)),
    ]);
    expect(setup).toMatchObject({ configuration: { currentFinanceYearId: currentYear(a), baseCurrency: "CHF" }, financeYearCount: 2 });
    expect(structure.groups).toHaveLength(3);
    expect(structure.accounts).toHaveLength(4);
    expect(structure.accounts.every(account => account.tenantId === a)).toBe(true);
    for (const state of [budget, actuals.snapshot, future]) expect(state).toMatchObject({ selectedYearId: currentYear(a), baseCurrency: "CHF" });
    expect(overview).toMatchObject({ financeYearId: currentYear(a), baseCurrency: "CHF" });
  });

  test("draft budget is editable context, not the approved report or forecast basis", async () => {
    const ctx = context();
    const yearId = currentYear(a);
    const budget = (await loadBudgetWorkspaceSnapshot(db, ctx, yearId)).snapshot;
    const report = await loadApprovedBudgetReportingReadModel(db, ctx, yearId);
    const fc = (await loadForecastWorkspaceSnapshot(db, ctx, yearId)).snapshot;
    const expectedBaseline = yearId + "-budget-v1";
    expect(budget).toMatchObject({
      status: "WORKING_REVISION", versionId: yearId + "-budget-v2", totals: planning(draft),
      approvedBaseline: { versionId: expectedBaseline, totals: planning(approved) },
    });
    expect(report).toMatchObject({ approvedBudgetVersionId: expectedBaseline, summary: approved });
    expect(fc).toMatchObject({
      versionId: yearId + "-forecast-v2", totals: planning(forecast), approvedBaselineTotals: planning(approved),
    });
    expect(await loadCurrentForecastOverviewSummary(db, ctx, yearId)).toMatchObject({
      ...forecast, versionNumber: 2, resultDeltaVsBudgetMinor: forecast.resultMinor - approved.resultMinor,
    });
  });

  test("annual actuals, overview, P&L and monthly activity reconcile in minor units", async () => {
    const ctx = context();
    const yearId = currentYear(a);
    const [actuals, overview, combined] = await Promise.all([
      loadActualsWorkspaceSnapshot(db, ctx, actualInput(yearId)),
      loadFinanceManagementOverviewReadModel(db, ctx, annual(yearId)),
      loadFinanceManagementPnlWorkspace(db, ctx, annual(yearId)),
    ]);
    expect(actuals.snapshot.entries).toHaveLength(10);
    expect(actuals.snapshot.variance).toMatchObject({ actualSummary: actual, budgetSummary: approved });
    expect(overview).toMatchObject({ approvedBudget: { summary: approved }, actual: { summary: actual },
      currentForecast: { summary: forecast } });
    expect(combined.model.managementResult).toMatchObject({
      approvedBudget: { amountMinor: approved.resultMinor }, actual: { amountMinor: actual.resultMinor },
      currentForecast: { amountMinor: forecast.resultMinor },
    });
    const activity = combined.activity;
    expect(activity).toEqual(await loadPeriodActivity(db, ctx, yearId));
    const monthly = activity.data.series;
    expect(monthly).toHaveLength(12);
    expect(monthly.filter(m => m.current === null).map(m => m.key)).toEqual(["2026-04", "2026-05", "2026-08", "2026-09", "2026-10"]);
    expect(monthly.reduce((total, m) => total + (m.current?.incomeMinor ?? 0), 0)).toBe(actual.incomeMinor);
    expect(monthly.reduce((total, m) => total + (m.current?.expenseMinor ?? 0), 0)).toBe(actual.expenseMinor);
    expect(monthly.find(m => m.key === "2026-07").current).toMatchObject(result(10000, -2000));
    expect(monthly.find(m => m.key === "2026-12").current).toMatchObject(result(0, 7000));
  });

  test("repeated reads do not post, duplicate or modify any source", async () => {
    const ctx = context();
    const yearId = currentYear(a);
    const counts = async () => ({
      measured: await db.financeActualEntry.count({ where: { tenantId: a } }),
      budgetVersions: await db.financeBudgetVersion.count({ where: { budget: { tenantId: a } } }),
      forecastVersions: await db.financeForecastVersion.count({ where: { forecast: { tenantId: a } } }),
      invoices: await db.clubInvoice.count(),
      invoiceEvents: await db.clubInvoiceEvent.count(),
    });
    const before = await counts();
    expect(before).toEqual({ measured: 20, budgetVersions: 3, forecastVersions: 4, invoices: 0, invoiceEvents: 0 });
    const first = await loadFinanceManagementOverviewReadModel(db, ctx, annual(yearId));
    expect(await loadFinanceManagementOverviewReadModel(db, ctx, annual(yearId))).toEqual(first);
    expect(await counts()).toEqual(before);
  });

  test("forecast cutoff includes 30 June, excludes 1 July; full-year activity remains separate", async () => {
    const ctx = context();
    const yearId = currentYear(a);
    const overview = await loadFinanceManagementOverviewReadModel(db, ctx, { financeYearId: yearId });
    const actuals = await loadActualsWorkspaceSnapshot(db, ctx, {
      requestedYearId: yearId, measurementMode: "YTD", referenceDate: new Date("2026-06-30T00:00:00Z"),
    });
    expect(overview.actualCutoffDate.toISOString()).toBe("2026-06-30T00:00:00.000Z");
    expect(overview.actual).toMatchObject({ summary: ytd, grain: "YTD" });
    expect(actuals.snapshot.variance.actualSummary).toEqual(ytd);
    expect(actuals.snapshot.entries.every(entry => entry.effectiveDate <= new Date("2026-06-30T00:00:00Z"))).toBe(true);
    expect(overview.currentForecast.summary).toEqual(forecast);
    expect((await loadPeriodActivity(db, ctx, yearId)).data.series.find(m => m.key === "2026-07").current.incomeMinor).toBe(10000);
  });

  test.each([[a, 2, "CHF"], [b, 20, "EUR"]])("closed previous year stays distinct for %s", async (tenant, multiplier, currency) => {
    const ctx = context(tenant);
    const yearId = previousYear(tenant);
    const [overview, actuals, report, budget, fc] = await Promise.all([
      loadFinanceManagementOverviewReadModel(db, ctx, annual(yearId)),
      loadActualsWorkspaceSnapshot(db, ctx, actualInput(yearId)),
      loadApprovedBudgetReportingReadModel(db, ctx, yearId),
      loadBudgetWorkspaceSnapshot(db, ctx, yearId),
      loadForecastWorkspaceSnapshot(db, ctx, yearId),
    ]);
    expect(overview).toMatchObject({ financeYearId: yearId, baseCurrency: currency, actual: { summary: scale(actual, multiplier) },
      approvedBudget: { summary: scale(approved, multiplier) }, currentForecast: { summary: scale(forecast, multiplier) } });
    expect(actuals.snapshot).toMatchObject({ selectedYearId: yearId, baseCurrency: currency, variance: { actualSummary: scale(actual, multiplier) } });
    expect(report).toMatchObject({ financeYearId: yearId, baseCurrency: currency, summary: scale(approved, multiplier) });
    expect(budget.snapshot).toMatchObject({ status: "APPROVED", totals: planning(scale(approved, multiplier)) });
    expect(fc.snapshot).toMatchObject({ totals: planning(scale(forecast, multiplier)) });
  });

  test("foreign explicit year never silently falls back to the current tenant's year", async () => {
    const ctx = context();
    const foreignYear = currentYear(b);
    const [budget, actuals, fc, overview, report, activity] = await Promise.all([
      loadBudgetWorkspaceSnapshot(db, ctx, foreignYear),
      loadActualsWorkspaceSnapshot(db, ctx, actualInput(foreignYear)),
      loadForecastWorkspaceSnapshot(db, ctx, foreignYear),
      loadFinanceManagementOverviewReadModel(db, ctx, annual(foreignYear)),
      loadApprovedBudgetReportingReadModel(db, ctx, foreignYear),
      loadPeriodActivity(db, ctx, foreignYear),
    ]);
    expect(budget).toMatchObject({ selectedYearId: null, snapshot: null });
    expect(actuals.snapshot).toMatchObject({ selectedYearId: null, entries: [] });
    expect(fc).toMatchObject({ selectedYearId: null, snapshot: null });
    expect(overview.availability).toBe("NO_FINANCE_YEAR");
    expect(report.availability).toBe("NO_FINANCE_YEAR");
    expect(activity).toBeNull();
    expect(await loadCurrentForecastOverviewSummary(db, ctx, foreignYear)).toBeNull();
  });

  test.each([P.FINANCE_BUDGET_VIEW, P.FINANCE_ACTUAL_VIEW, P.FINANCE_FORECAST_VIEW])("explicit %s denial does not leak a derived measure", async denied => {
    const ctx = context(a, [denied]);
    const yearId = currentYear(a);
    const [overview, combined] = await Promise.all([
      loadFinanceManagementOverviewReadModel(db, ctx, annual(yearId)), loadFinanceManagementPnlWorkspace(db, ctx, annual(yearId)),
    ]);
    // Forecast derives from both other measures, so a deny of either suppresses it too.
    expect(overview.currentForecast).toMatchObject({ availability: "NOT_VISIBLE", summary: null });
    expect(combined.model.managementResult.currentForecast).toMatchObject({ availability: "NOT_VISIBLE", amountMinor: null });
    await expect(loadForecastWorkspaceSnapshot(db, ctx, yearId)).rejects.toMatchObject({ status: 403 });
    if (denied === P.FINANCE_BUDGET_VIEW) {
      expect(overview.approvedBudget).toMatchObject({ availability: "NOT_VISIBLE", summary: null });
      expect(overview.actual.summary).toEqual(actual);
      await expect(loadBudgetWorkspaceSnapshot(db, ctx, yearId)).rejects.toMatchObject({ status: 403 });
      await expect(loadApprovedBudgetReportingReadModel(db, ctx, yearId)).rejects.toMatchObject({ status: 403 });
      expect((await loadActualsWorkspaceSnapshot(db, ctx, actualInput(yearId))).snapshot.variance.budgetSummary).toBeNull();
    }
    if (denied === P.FINANCE_ACTUAL_VIEW) {
      expect(overview.actual).toMatchObject({ availability: "NOT_VISIBLE", summary: null });
      expect(overview.approvedBudget.summary).toEqual(approved);
      expect(combined.activity).toBeNull();
      await expect(loadActualsWorkspaceSnapshot(db, ctx, actualInput(yearId))).rejects.toMatchObject({ status: 403 });
      expect(await loadPeriodActivity(db, ctx, yearId)).toBeNull();
    }
  });
});
