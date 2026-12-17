import { financeWorkspaceSetup } from "./workspace-setup";
import { requireFinanceView, type FinanceAuthContext } from "@/lib/finance/finance-authorization";
import { resolveFinanceOverviewState } from "@/lib/finance/setup/finance-setup-state";
import { resolveFinanceNavigation } from "@/lib/finance/navigation/finance-navigation";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { resolveFinanceFormattingLocale } from "@/lib/finance/presentation/resolve-finance-formatting-locale";
import { requireTenantContext } from "@/lib/tenants/active-tenant";

async function financeIdentity() {
  const session = await requireAnyPermission([PERMISSIONS.FINANCE_VIEW]);
  const tenant = await requireTenantContext();
  const userId = session.user!.id;
  const { platform, tenant: tenantPerms } = await getRequestEffectivePermissions(
    userId,
    tenant.id,
  );
  const permissionKeys = new Set<string>([...platform, ...tenantPerms]);

  const ctx: FinanceAuthContext = {
    tenantId: tenant.id,
    userId,
    permissionKeys,
  };

  return { session, tenant, ctx, permissionKeys };
}

// Mutations and lazy editor reads need the same request identity and checks,
// but have no use for navigation, year counts or presentation settings.
export async function loadFinanceActionContext() {
  const { ctx } = await financeIdentity();
  requireFinanceView(ctx);
  return ctx;
}

export async function loadFinanceWorkspaceContext() {
  const { session, tenant, ctx, permissionKeys } = await financeIdentity();
  const { snapshot, enabledCapabilities } = await financeWorkspaceSetup(ctx);
  const overviewState = resolveFinanceOverviewState(snapshot);
  const setupConfigured = snapshot.configuration?.setupStatus === "CONFIGURED";

  const navigation = resolveFinanceNavigation({
    ctx,
    enabledCapabilities,
    setupConfigured,
  });

  const showBudgetNav = navigation.some((item) => item.key === "budget");
  const showActualsNav = navigation.some((item) => item.key === "actuals");
  const showForecastNav = navigation.some((item) => item.key === "forecast");
  const showReportingNav = navigation.some((item) => item.key === "reports");
  const showCommitmentsNav = navigation.some((item) => item.key === "commitments");

  const formattingLocale = resolveFinanceFormattingLocale(tenant);

  return {
    session,
    tenant,
    formattingLocale,
    ctx,
    snapshot,
    overviewState,
    setupConfigured,
    enabledCapabilities,
    navigation,
    showBudgetNav,
    showActualsNav,
    showForecastNav,
    showReportingNav,
    showCommitmentsNav,
    canAdmin: permissionKeys.has(PERMISSIONS.FINANCE_ADMIN),
    canStructure: permissionKeys.has(PERMISSIONS.FINANCE_STRUCTURE_MANAGE),
    canBudgetManage: permissionKeys.has(PERMISSIONS.FINANCE_BUDGET_MANAGE),
    canBudgetApprove:
      permissionKeys.has(PERMISSIONS.FINANCE_APPROVE) ||
      permissionKeys.has(PERMISSIONS.FINANCE_ADMIN),
    canActualView:
      permissionKeys.has(PERMISSIONS.FINANCE_VIEW) ||
      permissionKeys.has(PERMISSIONS.FINANCE_ACTUAL_VIEW),
    canActualManage:
      permissionKeys.has(PERMISSIONS.FINANCE_ACTUAL_MANAGE) ||
      permissionKeys.has(PERMISSIONS.FINANCE_ADMIN),
    canForecastView:
      permissionKeys.has(PERMISSIONS.FINANCE_VIEW) ||
      permissionKeys.has(PERMISSIONS.FINANCE_FORECAST_VIEW),
    canForecastManage:
      permissionKeys.has(PERMISSIONS.FINANCE_FORECAST_MANAGE) ||
      permissionKeys.has(PERMISSIONS.FINANCE_ADMIN),
  };
}
