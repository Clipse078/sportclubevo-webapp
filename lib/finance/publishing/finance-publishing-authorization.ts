/**
 * FIN-06A — server-authoritative publishing & sharing permission helpers.
 */

import { FinanceDomainError } from "@/lib/finance/errors";
import type { FinanceAuthContext } from "@/lib/finance/finance-authorization";
import { hasFinanceDenial, hasFinancePermission, requireFinanceView } from "@/lib/finance/finance-authorization";
import { FINANCE_PUBLISHING_PERMISSION_KEYS } from "@/lib/finance/publishing/finance-publishing-sharing-architecture-contract";
import { PERMISSIONS } from "@/lib/permissions/permissions";

/** Compile-time alignment with architecture contract keys. */
const _permissionKeyAlignment: Record<
  keyof typeof FINANCE_PUBLISHING_PERMISSION_KEYS,
  string
> = {
  viewFinancialReports: PERMISSIONS.FINANCE_VIEW,
  viewPublicationHistory: PERMISSIONS.FINANCE_PUBLICATION_VIEW,
  shareFinancialReports: PERMISSIONS.FINANCE_REPORTING_SHARE,
  publishFinancialReports: PERMISSIONS.FINANCE_REPORTING_PUBLISH,
  distributeFinancialReports: PERMISSIONS.FINANCE_REPORTING_DISTRIBUTE,
  manageFinancialShares: PERMISSIONS.FINANCE_SHARE_MANAGE,
};
void _permissionKeyAlignment;

function publicationSourceDenied(ctx: FinanceAuthContext): boolean {
  return hasFinanceDenial(ctx, PERMISSIONS.FINANCE_BUDGET_VIEW, PERMISSIONS.FINANCE_ACTUAL_VIEW, PERMISSIONS.FINANCE_FORECAST_VIEW, PERMISSIONS.FINANCE_PUBLICATION_VIEW);
}

export function canViewFinancePublicationHistory(ctx: FinanceAuthContext): boolean {
  return (
    !publicationSourceDenied(ctx) &&
    hasFinancePermission(ctx, PERMISSIONS.FINANCE_VIEW) &&
    hasFinancePermission(ctx, PERMISSIONS.FINANCE_PUBLICATION_VIEW)
  );
}

export function canShareFinancialReports(ctx: FinanceAuthContext): boolean {
  return !publicationSourceDenied(ctx) && hasFinancePermission(ctx, PERMISSIONS.FINANCE_REPORTING_SHARE);
}

export function canPublishFinancialReports(ctx: FinanceAuthContext): boolean {
  return !publicationSourceDenied(ctx) && hasFinancePermission(ctx, PERMISSIONS.FINANCE_REPORTING_PUBLISH);
}

export function canManageFinancialShares(ctx: FinanceAuthContext): boolean {
  // An explicit revoke grant may close an existing link without reading its content.
  return hasFinancePermission(ctx, PERMISSIONS.FINANCE_SHARE_MANAGE);
}

export function canDistributeFinancialReports(ctx: FinanceAuthContext): boolean {
  return !publicationSourceDenied(ctx) && hasFinancePermission(ctx, PERMISSIONS.FINANCE_REPORTING_DISTRIBUTE);
}

export function requireFinancePublicationFoundationView(ctx: FinanceAuthContext): void {
  requireFinanceView(ctx);
  if (!canViewFinancePublicationHistory(ctx)) {
    throw new FinanceDomainError(
      "FINANCE_FORBIDDEN",
      "Insufficient permission to view financial publications.",
      403,
    );
  }
}

export function requireFinanceReportingShare(ctx: FinanceAuthContext): void {
  if (!canShareFinancialReports(ctx)) {
    throw new FinanceDomainError(
      "FINANCE_FORBIDDEN",
      "Insufficient permission to share financial reports.",
      403,
    );
  }
}

export function requireFinanceReportingPublish(ctx: FinanceAuthContext): void {
  if (!canPublishFinancialReports(ctx)) {
    throw new FinanceDomainError(
      "FINANCE_FORBIDDEN",
      "Insufficient permission to publish financial reports.",
      403,
    );
  }
}

export function requireFinanceShareManage(ctx: FinanceAuthContext): void {
  if (!canManageFinancialShares(ctx)) {
    throw new FinanceDomainError(
      "FINANCE_FORBIDDEN",
      "Insufficient permission to manage financial shares.",
      403,
    );
  }
}

export function canManagePublicationShares(ctx: FinanceAuthContext): boolean {
  return !publicationSourceDenied(ctx) && !hasFinanceDenial(ctx, PERMISSIONS.FINANCE_SHARE_MANAGE) &&
    (canShareFinancialReports(ctx) || canManageFinancialShares(ctx));
}

export function requireFinancePublicationShareCreate(ctx: FinanceAuthContext): void {
  requireFinanceReportingShare(ctx);
}

export function requireFinanceReportingDistribute(ctx: FinanceAuthContext): void {
  if (!canDistributeFinancialReports(ctx)) {
    throw new FinanceDomainError(
      "FINANCE_FORBIDDEN",
      "Insufficient permission to distribute financial publications.",
      403,
    );
  }
}

export function requireFinancePublicationDistributionView(ctx: FinanceAuthContext): void {
  requireFinancePublicationFoundationView(ctx);
  if (!canDistributeFinancialReports(ctx) && !canPublishFinancialReports(ctx)) {
    throw new FinanceDomainError(
      "FINANCE_FORBIDDEN",
      "Insufficient permission to view publication distribution history.",
      403,
    );
  }
}

export function requireFinancePublicationShareManagement(ctx: FinanceAuthContext): void {
  if (!canManagePublicationShares(ctx)) {
    throw new FinanceDomainError(
      "FINANCE_FORBIDDEN",
      "Insufficient permission to manage publication shares.",
      403,
    );
  }
}
