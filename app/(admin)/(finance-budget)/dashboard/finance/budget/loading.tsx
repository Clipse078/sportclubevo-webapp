import { SceModuleRouteLoading } from "@/components/sce/route-loading/SceModuleRouteLoading";
import { SCE_DASHBOARD_SEGMENT_LOADING_MODULE } from "@/lib/sce/route-module-loading";

/** Preserve the neutral navigational fallback without the async finance layout. */
export default function FinanceBudgetLoading() {
  return <SceModuleRouteLoading module={SCE_DASHBOARD_SEGMENT_LOADING_MODULE} />;
}
