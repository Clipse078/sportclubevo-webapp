"use client";

import { createContext, useContext, type ReactNode } from "react";
import { WeekplannerVisibleTimeRangeProvider } from "@/components/admin/planning-hub/WeekplannerVisibleTimeRangeContext";
import WeekPlannerChrome, { type WeekPlannerChromeProps } from "./WeekPlannerChrome";

type ToolbarData = Pick<WeekPlannerChromeProps,
  "incidents" | "daily" | "week" | "teamOptions" | "facilityOptions" | "incompleteCount" |
  "onReviewConflicts" | "resourceTimelineCatalog"
>;
type RouteOptions = Omit<WeekPlannerChromeProps, keyof ToolbarData>;
const RouteContext = createContext<RouteOptions | null>(null);

// Render controls and data in the same streamed segment. Publishing the toolbar
// after hydration used to push the already-visible day board down on phones.
export function PlannerWeekChromeSlot(data: ToolbarData) {
  const options = useContext(RouteContext);
  if (!options || !data.week) return null;
  return <WeekPlannerChrome {...options} {...data} />;
}

export default function PlannerWeekStreamingRoot({
  children,
  ...options
}: RouteOptions & { children: ReactNode }) {
  return (
    <WeekplannerVisibleTimeRangeProvider>
      <RouteContext.Provider value={options}>
        <div
          className="sce-page-shell sce-page-shell--operational w-full min-w-0 space-y-2"
          data-sce-page-shell
          data-sce-page-width="operational"
          data-testid="planning-hub-workspace"
        >
          {children}
        </div>
      </RouteContext.Provider>
    </WeekplannerVisibleTimeRangeProvider>
  );
}
