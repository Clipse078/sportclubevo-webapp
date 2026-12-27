import { FinanceDomainError } from "@/lib/finance/errors";
import { PERMISSIONS, type PermissionKey } from "@/lib/permissions/permissions";

export type FinanceAuthContext = {
  tenantId: string;
  userId: string;
  permissionKeys: ReadonlySet<string>;
  /** Canonical tenant-wide overrides; optional for legacy service callers. */
  deniedPermissionKeys?: ReadonlySet<string>;
};

/** DENY is distinct from a missing grant: compatibility fallback remains for
 * existing users without an override. */
export function hasFinanceDenial(ctx: FinanceAuthContext, ...keys: readonly PermissionKey[]): boolean {
  return keys.some(key => ctx.deniedPermissionKeys?.has(key) === true);
}

export function hasFinancePermission(
  ctx: FinanceAuthContext,
  key: PermissionKey,
): boolean {
  return !hasFinanceDenial(ctx, PERMISSIONS.FINANCE_VIEW, key) && ctx.permissionKeys.has(key);
}

export function requireFinanceView(ctx: FinanceAuthContext): void {
  if (!hasFinancePermission(ctx, PERMISSIONS.FINANCE_VIEW)) {
    throw new FinanceDomainError(
      "FINANCE_FORBIDDEN",
      "Insufficient permission to view organisation finance.",
      403,
    );
  }
}

export function requireFinanceStructureManage(ctx: FinanceAuthContext): void {
  if (!hasFinancePermission(ctx, PERMISSIONS.FINANCE_STRUCTURE_MANAGE)) {
    throw new FinanceDomainError(
      "FINANCE_FORBIDDEN",
      "Insufficient permission to manage finance structure.",
      403,
    );
  }
}

export function requireFinanceAdmin(ctx: FinanceAuthContext): void {
  if (!hasFinancePermission(ctx, PERMISSIONS.FINANCE_ADMIN)) {
    throw new FinanceDomainError(
      "FINANCE_FORBIDDEN",
      "Insufficient permission to administer finance configuration.",
      403,
    );
  }
}

export function canMutateFinanceStructure(ctx: FinanceAuthContext): boolean {
  return hasFinancePermission(ctx, PERMISSIONS.FINANCE_STRUCTURE_MANAGE);
}

export function canViewFinanceBudgetMeasures(ctx: FinanceAuthContext): boolean {
  return (
    !hasFinanceDenial(ctx, PERMISSIONS.FINANCE_BUDGET_VIEW) &&
    (hasFinancePermission(ctx, PERMISSIONS.FINANCE_VIEW) ||
    hasFinancePermission(ctx, PERMISSIONS.FINANCE_BUDGET_VIEW))
  );
}

export function canViewFinanceActualMeasures(ctx: FinanceAuthContext): boolean {
  return (
    !hasFinanceDenial(ctx, PERMISSIONS.FINANCE_ACTUAL_VIEW) &&
    (hasFinancePermission(ctx, PERMISSIONS.FINANCE_VIEW) ||
    hasFinancePermission(ctx, PERMISSIONS.FINANCE_ACTUAL_VIEW))
  );
}

export function canViewFinanceForecastMeasures(ctx: FinanceAuthContext): boolean {
  return (
    // Forecasts contain frozen actuals and approved-budget comparisons.
    // A specific source denial cannot be bypassed through their derived values.
    !hasFinanceDenial(ctx, PERMISSIONS.FINANCE_FORECAST_VIEW, PERMISSIONS.FINANCE_BUDGET_VIEW, PERMISSIONS.FINANCE_ACTUAL_VIEW) &&
    (hasFinancePermission(ctx, PERMISSIONS.FINANCE_VIEW) ||
    hasFinancePermission(ctx, PERMISSIONS.FINANCE_FORECAST_VIEW))
  );
}

export function requireFinanceBudgetView(ctx: FinanceAuthContext): void {
  if (!canViewFinanceBudgetMeasures(ctx)) {
    throw new FinanceDomainError(
      "FINANCE_FORBIDDEN",
      "Insufficient permission to view budgets.",
      403,
    );
  }
}

export function requireFinanceBudgetManage(ctx: FinanceAuthContext): void {
  if (!canManageDraftBudget(ctx)) {
    throw new FinanceDomainError(
      "FINANCE_FORBIDDEN",
      "Insufficient permission to manage draft budgets.",
      403,
    );
  }
}

export function requireFinanceBudgetApprove(ctx: FinanceAuthContext): void {
  if (!canApproveBudget(ctx)) {
    throw new FinanceDomainError(
      "FINANCE_FORBIDDEN",
      "Insufficient permission to approve budgets.",
      403,
    );
  }
}

export function canManageDraftBudget(ctx: FinanceAuthContext): boolean {
  return !hasFinanceDenial(ctx, PERMISSIONS.FINANCE_BUDGET_VIEW) && hasFinancePermission(ctx, PERMISSIONS.FINANCE_BUDGET_MANAGE);
}

export function canApproveBudget(ctx: FinanceAuthContext): boolean {
  return (
    !hasFinanceDenial(ctx, PERMISSIONS.FINANCE_BUDGET_VIEW, PERMISSIONS.FINANCE_APPROVE) &&
    (hasFinancePermission(ctx, PERMISSIONS.FINANCE_APPROVE) ||
    hasFinancePermission(ctx, PERMISSIONS.FINANCE_ADMIN))
  );
}

export function requireFinanceActualView(ctx: FinanceAuthContext): void {
  if (!canViewFinanceActualMeasures(ctx)) {
    throw new FinanceDomainError(
      "FINANCE_FORBIDDEN",
      "Insufficient permission to view actuals.",
      403,
    );
  }
}

export function requireFinanceActualManage(ctx: FinanceAuthContext): void {
  if (!canManageActuals(ctx)) {
    throw new FinanceDomainError(
      "FINANCE_FORBIDDEN",
      "Insufficient permission to manage actuals.",
      403,
    );
  }
}

export function canManageActuals(ctx: FinanceAuthContext): boolean {
  return (
    !hasFinanceDenial(ctx, PERMISSIONS.FINANCE_ACTUAL_VIEW, PERMISSIONS.FINANCE_ACTUAL_MANAGE) &&
    (hasFinancePermission(ctx, PERMISSIONS.FINANCE_ACTUAL_MANAGE) ||
    hasFinancePermission(ctx, PERMISSIONS.FINANCE_ADMIN))
  );
}

export function requireFinanceForecastView(ctx: FinanceAuthContext): void {
  if (!canViewFinanceForecastMeasures(ctx)) {
    throw new FinanceDomainError(
      "FINANCE_FORBIDDEN",
      "Insufficient permission to view forecasts.",
      403,
    );
  }
}

export function requireFinanceForecastManage(ctx: FinanceAuthContext): void {
  if (!canManageForecast(ctx)) {
    throw new FinanceDomainError(
      "FINANCE_FORBIDDEN",
      "Insufficient permission to manage forecasts.",
      403,
    );
  }
}

export function canManageForecast(ctx: FinanceAuthContext): boolean {
  return (
    !hasFinanceDenial(ctx, PERMISSIONS.FINANCE_FORECAST_VIEW, PERMISSIONS.FINANCE_BUDGET_VIEW, PERMISSIONS.FINANCE_ACTUAL_VIEW, PERMISSIONS.FINANCE_FORECAST_MANAGE) &&
    (hasFinancePermission(ctx, PERMISSIONS.FINANCE_FORECAST_MANAGE) ||
    hasFinancePermission(ctx, PERMISSIONS.FINANCE_ADMIN))
  );
}
