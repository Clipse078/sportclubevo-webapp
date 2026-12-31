import { PERMISSIONS } from "@/lib/permissions/permissions";
import { hasFinanceDenial, hasFinancePermission, type FinanceAuthContext } from "@/lib/finance/finance-authorization";

/** One family/contact authority for contribution previews, fee desk enrichment
 * and named payer lookup. Explicit contact-view DENY always wins. */
export function canReviewMembershipFamily(ctx: FinanceAuthContext): boolean {
  return hasFinancePermission(ctx, PERMISSIONS.PEOPLE_VIEW) &&
    !hasFinanceDenial(ctx, PERMISSIONS.PEOPLE_CONTACT_VIEW) &&
    (hasFinancePermission(ctx, PERMISSIONS.PEOPLE_CONTACT_VIEW) ||
      hasFinancePermission(ctx, PERMISSIONS.PEOPLE_CONTACT_MANAGE));
}
