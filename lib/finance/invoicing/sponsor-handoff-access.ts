import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import { hasFinanceDenial, hasFinancePermission, type FinanceAuthContext } from "@/lib/finance/finance-authorization";

/** Existing Finance admins may triage handed-off requests without a general
 * sponsor grant. An explicit source denial is binding. Issuing a new invoice
 * also requires the existing sponsor debtor read grant. Issued financial
 * records retain their separate Finance authorization. */
export function canReviewSponsorInvoiceHandoff(ctx: FinanceAuthContext) {
  return hasFinancePermission(ctx, P.FINANCE_VIEW) &&
    hasFinancePermission(ctx, P.FINANCE_ADMIN) &&
    !hasFinanceDenial(ctx, P.SPONSORING_VIEW);
}

export function canIssueSponsorInvoiceHandoff(ctx: FinanceAuthContext) {
  return canReviewSponsorInvoiceHandoff(ctx) && ctx.permissionKeys.has(P.SPONSORING_VIEW);
}
