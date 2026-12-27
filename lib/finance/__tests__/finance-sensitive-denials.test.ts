import { describe, expect, it, vi } from "vitest";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import {
  canApproveBudget, canManageActuals, canManageDraftBudget, canManageForecast, canViewFinanceBudgetMeasures,
  canViewFinanceActualMeasures, canViewFinanceForecastMeasures, requireFinanceBudgetManage,
  requireFinanceForecastManage, type FinanceAuthContext,
} from "@/lib/finance/finance-authorization";
import { financeEffectiveAccess } from "@/lib/finance/finance-effective-access";
import { resolveFinanceNavigation } from "@/lib/finance/navigation/finance-navigation";
import {
  canViewFinancePublicationHistory, canDistributeFinancialReports,
  canPublishFinancialReports, canShareFinancialReports, canManagePublicationShares,
  canManageFinancialShares,
} from "@/lib/finance/publishing/finance-publishing-authorization";
import { canManageFinanceCommitments, canApproveFinanceCommitments } from "@/lib/finance/commitment/finance-commitment-authorization";
import { loadApprovedBudgetReportingReadModel } from "@/lib/finance/services/finance-reporting-query-service";
import { loadCurrentForecastOverviewSummary } from "@/lib/finance/services/finance-forecast-query-service";

const standard = [P.FINANCE_VIEW, P.FINANCE_ADMIN, P.FINANCE_BUDGET_MANAGE, P.FINANCE_PUBLICATION_VIEW,
  P.FINANCE_REPORTING_SHARE, P.FINANCE_REPORTING_DISTRIBUTE, P.FINANCE_REPORTING_PUBLISH, P.FINANCE_SHARE_MANAGE,
  P.FINANCE_COMMITMENT_VIEW, P.FINANCE_COMMITMENT_MANAGE, P.FINANCE_COMMITMENT_APPROVE];
const ctx = (...denies: string[]): FinanceAuthContext => ({
  tenantId: "synthetic", userId: "synthetic-user", permissionKeys: new Set(standard), deniedPermissionKeys: new Set(denies),
});
const navigation = (context: FinanceAuthContext) => resolveFinanceNavigation({
  ctx: context, setupConfigured: true, enabledCapabilities: new Set(["OVERVIEW","BUDGETING","ACTUALS","FORECASTING","REPORTING","COMMITMENTS"]),
}).map(row=>row.key);

describe("finance sensitive permission prerequisites and effective review", () => {
  it("preserves legacy general read/admin fallback when no explicit override exists", () => {
    const c = ctx();
    expect([canViewFinanceBudgetMeasures(c),canViewFinanceActualMeasures(c),canViewFinanceForecastMeasures(c),
      canManageDraftBudget(c),canManageActuals(c),canManageForecast(c),canApproveBudget(c)]).toEqual(Array(7).fill(true));
    expect(navigation(c)).toEqual(expect.arrayContaining(["budget","actuals","forecast","commitments"]));
  });
  it("denied budget blocks budget reads/edit/approval and derived forecast, leaves actuals", async () => {
    const c = ctx(P.FINANCE_BUDGET_VIEW);
    expect(canViewFinanceBudgetMeasures(c)).toBe(false);
    expect(canViewFinanceActualMeasures(c)).toBe(true);
    expect(canViewFinanceForecastMeasures(c)).toBe(false);
    expect(canApproveBudget(c)).toBe(false);
    expect(()=>requireFinanceBudgetManage(c)).toThrow();
    expect(()=>requireFinanceForecastManage(c)).toThrow();
    expect(navigation(c)).toContain("actuals");
    expect(navigation(c)).not.toContain("budget");
    expect(navigation(c)).not.toContain("forecast");
    const findUnique = vi.fn();
    const db = {financeConfiguration:{findUnique},financeForecast:{findUnique}};
    await expect(loadApprovedBudgetReportingReadModel(db as never,c,"fictional-year")).rejects.toMatchObject({status:403});
    await expect(loadCurrentForecastOverviewSummary(db as never,c,"fictional-year")).rejects.toMatchObject({status:403});
    expect(findUnique).not.toHaveBeenCalled();
  });
  it("explicit actual denial closes forecast, not budget", () => {
    const c = ctx(P.FINANCE_ACTUAL_VIEW);
    expect(canViewFinanceBudgetMeasures(c)).toBe(true);
    expect(canViewFinanceActualMeasures(c)).toBe(false);
    expect(canViewFinanceForecastMeasures(c)).toBe(false);
    expect(canManageActuals(c)).toBe(false);
  });
  it("explicit manage or approve denials beat inherited admin fallback", () => {
    const c = ctx(P.FINANCE_ACTUAL_MANAGE,P.FINANCE_FORECAST_MANAGE,P.FINANCE_APPROVE);
    expect(canViewFinanceActualMeasures(c)).toBe(true);
    expect(canViewFinanceForecastMeasures(c)).toBe(true);
    expect(canManageActuals(c)).toBe(false);
    expect(canManageForecast(c)).toBe(false);
    expect(canApproveBudget(c)).toBe(false);
  });
  it.each([P.FINANCE_BUDGET_VIEW,P.FINANCE_ACTUAL_VIEW,P.FINANCE_FORECAST_VIEW,P.FINANCE_PUBLICATION_VIEW])("protects immutable snapshots when source is denied: %s", deny => {
    const c = ctx(deny);
    expect([canViewFinancePublicationHistory(c),canPublishFinancialReports(c),canShareFinancialReports(c),canDistributeFinancialReports(c),canManagePublicationShares(c)]).toEqual(Array(5).fill(false));
    expect(canManageFinancialShares(c)).toBe(true); // explicit revoke right remains
  });
  it("denied commitment read blocks manage and approve; explicit root denial blocks all Finance grants", () => {
    expect(canManageFinanceCommitments(ctx(P.FINANCE_COMMITMENT_VIEW))).toBe(false);
    expect(canApproveFinanceCommitments(ctx(P.FINANCE_COMMITMENT_VIEW))).toBe(false);
    expect(navigation(ctx(P.FINANCE_VIEW))).toEqual([]);
  });
  it("distinguishes legacy direct mutation rights from navigable views without changing grants",()=>{
    const legacy=financeEffectiveAccess({tenant:[P.FINANCE_ADMIN,P.FINANCE_STRUCTURE_MANAGE],denied:new Set()});
    expect(legacy).toMatchObject({workspace:false,invoices:false,structure:false,legacyDirectActions:["settings","structure"]});
    const commitments=financeEffectiveAccess({tenant:[P.FINANCE_VIEW,P.FINANCE_COMMITMENT_MANAGE,P.FINANCE_COMMITMENT_SUBMIT,P.FINANCE_COMMITMENT_APPROVE],denied:new Set()});
    expect(commitments).toMatchObject({commitments:false,commitmentsManage:false,commitmentsSubmit:false,commitmentsApprove:false,legacyDirectActions:["commitmentsManage","commitmentsSubmit","commitmentsApprove"]});
    const denied=financeEffectiveAccess({tenant:[P.FINANCE_VIEW,P.FINANCE_ADMIN,P.FINANCE_STRUCTURE_MANAGE,P.FINANCE_COMMITMENT_MANAGE],denied:new Set([P.FINANCE_VIEW])});
    expect(denied.legacyDirectActions).toEqual([]);
    const sourceDenied=financeEffectiveAccess({tenant:[P.FINANCE_VIEW,P.FINANCE_COMMITMENT_MANAGE],denied:new Set([P.FINANCE_COMMITMENT_VIEW])});
    expect(sourceDenied.legacyDirectActions).toEqual([]);
  });
  it("shows the independently granted revoke right without opening source-denied content",()=>{
    const access=financeEffectiveAccess({tenant:[...standard,P.FINANCE_COMMITMENT_SUBMIT],denied:new Set([P.FINANCE_ACTUAL_VIEW])});
    expect(access).toMatchObject({publications:false,publish:false,share:false,distribute:false,revokeShare:true,commitmentsSubmit:true});
    expect(financeEffectiveAccess({tenant:standard,denied:new Set([P.FINANCE_SHARE_MANAGE])}).revokeShare).toBe(false);
    expect(financeEffectiveAccess({tenant:standard,denied:new Set([P.FINANCE_VIEW])}).revokeShare).toBe(false);
  });
  it("access matrix and domain checks use the same resolved policy without granting rights", () => {
    const actual = financeEffectiveAccess({ tenant:[P.FINANCE_VIEW,P.FINANCE_ADMIN], platform:standard, denied:new Set([P.FINANCE_BUDGET_VIEW]) });
    expect(actual).toMatchObject({ workspace:true,budget:false,budgetManage:false,budgetApprove:false,actual:true,actualManage:true,forecast:false,forecastManage:false,publications:false,publish:false,share:false,distribute:false,sourceLimited:true });
  });
});
