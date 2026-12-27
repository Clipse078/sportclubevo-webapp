import { financeWorkspaceSetup } from "./workspace-setup";
import { cache } from "react";
import { loadFinanceReadIdentity, resolveFinanceIdentity } from "./finance-identity";
import { requireFinanceView } from "@/lib/finance/finance-authorization";
import { resolveFinanceOverviewState } from "@/lib/finance/setup/finance-setup-state";
import { resolveFinanceNavigation } from "@/lib/finance/navigation/finance-navigation";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { resolveFinanceFormattingLocale } from "@/lib/finance/presentation/resolve-finance-formatting-locale";

// Mutations and lazy editor reads have no use for navigation/year counts.
export async function loadFinanceActionContext() {
  const { ctx } = await resolveFinanceIdentity("action");
  requireFinanceView(ctx);
  return ctx;
}

async function workspaceContext(identity: Awaited<ReturnType<typeof resolveFinanceIdentity>>) {
  const { session, tenant, ctx } = identity;
  const permissionKeys = ctx.permissionKeys;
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


// One render may compose a hub and its embedded workspace. Only reads share
// identity and setup; server actions always resolve fresh authorization.
export const loadFinanceWorkspaceContext = cache(async () =>
  workspaceContext(await loadFinanceReadIdentity()));
export async function loadFinanceActionWorkspaceContext() {
  return workspaceContext(await resolveFinanceIdentity("action"));
}
