import { SceWorkspaceChrome } from "@/components/sce/workspace/SceWorkspaceChrome";
import { renderInitialRoute } from "@/components/sce/route-loading/InitialRouteContent";
import { SceModuleRouteLoading } from "@/components/sce/route-loading/SceModuleRouteLoading";
import { SCE_DASHBOARD_SEGMENT_LOADING_MODULE } from "@/lib/sce/route-module-loading";
import { SCE_INITIAL_RENDER_BUDGET_MS } from "@/lib/sce/initial-render-budget";
import { FinanceWorkspaceTabs } from "@/components/admin/finance/FinanceWorkspaceTabs";
import { SeasonProvider } from "@/components/admin/finance/SeasonProvider";
import { currentFinanceSeason } from "@/lib/finance/server/current-finance-season";
import { loadFinanceBudgetPageNode } from "@/app/(admin)/dashboard/finance/budget/WorkspaceView";

export const dynamic = "force-dynamic";

export default async function Page(props: Pick<Parameters<typeof loadFinanceBudgetPageNode>[0], "searchParams">) {
  // The finance season and authorised page resolve together in the same finite
  // initial-render window. Slow work retains the exact neutral loading surface.
  const deadline = performance.now() + SCE_INITIAL_RENDER_BUDGET_MS;
  const view = Promise.all([
    currentFinanceSeason(),
    loadFinanceBudgetPageNode({searchParams:props.searchParams, SceWorkspaceChrome, FinanceWorkspaceTabs}),
  ]).then(([period, content]) => <SeasonProvider {...period}>{content}</SeasonProvider>);
  return renderInitialRoute(view, deadline, <SceModuleRouteLoading module={SCE_DASHBOARD_SEGMENT_LOADING_MODULE} />);
}
