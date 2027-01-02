import type { ReactNode } from "react";
import { SceModuleRouteLoading } from "@/components/sce/route-loading/SceModuleRouteLoading";
import { renderInitialRoute } from "@/components/sce/route-loading/InitialRouteContent";

/** Keep the exact dashboard loading surface for slow authenticated reads. */
export function renderPersonalDashboardRoute(view:Promise<ReactNode>, deadline:number) {
  return renderInitialRoute(view, deadline, <SceModuleRouteLoading module="dashboard" />);
}
