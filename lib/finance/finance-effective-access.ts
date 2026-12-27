import {
  canApproveBudget, canManageActuals, canManageDraftBudget, canManageForecast,
  canMutateFinanceStructure, canViewFinanceActualMeasures, canViewFinanceBudgetMeasures,
  canViewFinanceForecastMeasures, hasFinancePermission, type FinanceAuthContext,
} from "./finance-authorization";
import {
  canApproveFinanceCommitments, canManageFinanceCommitments, canSubmitFinanceCommitments, canViewFinanceCommitments, canReadFinanceCommitmentPolicy, canManageFinanceCommitmentPolicy,
} from "./commitment/finance-commitment-authorization";
import {
  canDistributeFinancialReports, canManageFinancialShares, canPublishFinancialReports,
  canShareFinancialReports, canViewFinancePublicationHistory,
} from "./publishing/finance-publishing-authorization";
import { canReviewSponsorInvoiceHandoff, canIssueSponsorInvoiceHandoff } from "./invoicing/sponsor-handoff-access";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";

/** Mirrors the authenticated route and domain gates, not simply stored keys.
 * No capability enablement, per-record access or delivery is implied. */
export function financeEffectiveAccess(sources: {
  platform?: readonly string[];
  tenant: readonly string[];
  denied: ReadonlySet<string>;
}) {
  const ctx: FinanceAuthContext = {
    tenantId: "", userId: "",
    permissionKeys: new Set([...(sources.platform ?? []), ...sources.tenant].filter(key => !sources.denied.has(key))),
    deniedPermissionKeys: sources.denied,
  };
  const workspace = hasFinancePermission(ctx, P.FINANCE_VIEW);
  const budget = workspace && canViewFinanceBudgetMeasures(ctx);
  const actual = workspace && canViewFinanceActualMeasures(ctx);
  const forecast = workspace && canViewFinanceForecastMeasures(ctx);
  const commitments = workspace && canViewFinanceCommitments(ctx);
  const publications = workspace && canViewFinancePublicationHistory(ctx);
  // Retain existing direct action grants for migration/reconciliation, but do
  // not report them as navigable read access. Explicit DENY still wins.
  const legacyDirectActions = [
    ...(!workspace && hasFinancePermission(ctx,P.FINANCE_ADMIN) ? ["settings" as const] : []),
    ...(!workspace && canMutateFinanceStructure(ctx) ? ["structure" as const] : []),
    ...(workspace && !commitments && canManageFinanceCommitments(ctx) ? ["commitmentsManage" as const] : []),
    ...(workspace && !commitments && canSubmitFinanceCommitments(ctx) ? ["commitmentsSubmit" as const] : []),
    ...(workspace && !commitments && canApproveFinanceCommitments(ctx) ? ["commitmentsApprove" as const] : []),
  ];
  return {
    workspace,
    legacyDirectActions,
    budget,
    budgetManage: budget && canManageDraftBudget(ctx),
    budgetApprove: budget && canApproveBudget(ctx),
    actual,
    actualManage: actual && canManageActuals(ctx),
    forecast,
    forecastManage: forecast && canManageForecast(ctx),
    commitments,
    commitmentsManage: commitments && canManageFinanceCommitments(ctx),
    commitmentsApprove: commitments && canApproveFinanceCommitments(ctx),
    commitmentsSubmit: commitments && canSubmitFinanceCommitments(ctx),
    commitmentPolicyRead: canReadFinanceCommitmentPolicy(ctx),
    commitmentPolicyManage: workspace && canManageFinanceCommitmentPolicy(ctx),
    invoices: workspace && hasFinancePermission(ctx, P.FINANCE_ADMIN),
    sponsorInvoiceReview: canReviewSponsorInvoiceHandoff(ctx),
    sponsorInvoiceIssue: canIssueSponsorInvoiceHandoff(ctx),
    structure: workspace && canMutateFinanceStructure(ctx),
    publications,
    publish: workspace && canPublishFinancialReports(ctx),
    share: publications && canShareFinancialReports(ctx),
    distribute: publications && canDistributeFinancialReports(ctx),
    revokeShare: workspace && canManageFinancialShares(ctx),
    sourceLimited: [P.FINANCE_BUDGET_VIEW, P.FINANCE_ACTUAL_VIEW, P.FINANCE_FORECAST_VIEW]
      .some(key => sources.denied.has(key)),
  };
}
