"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import type { WeekplannerWeek } from "@/lib/weekplanner/types";
import type { PlanningConflictIncident } from "@/lib/planning-hub/conflict-attention";
import { WeekplannerVisibleTimeRangeProvider } from "@/components/admin/planning-hub/WeekplannerVisibleTimeRangeContext";
import WeekPlannerChrome, { type WeekPlannerChromeProps } from "./WeekPlannerChrome";
import type { FacilityGroup } from "@/components/admin/training/FacilityResourceSelector";

export type PlannerWeekChromeBridgePayload = {
  daily?: WeekPlannerChromeProps["daily"];
  week?: WeekplannerWeek;
  teamOptions?: { value: string; label: string }[];
  facilityOptions?: { value: string; label: string }[];
  incompleteCount?: number;
  onReviewConflicts?: (incidents: PlanningConflictIncident[]) => void;
  resourceTimelineCatalog?: { PITCH_HALL: FacilityGroup[]; DRESSING_ROOM: FacilityGroup[] };
};

const BridgeContext = createContext<Dispatch<SetStateAction<PlannerWeekChromeBridgePayload>> | null>(
  null,
);

export function usePlannerWeekChromeBridge(payload: PlannerWeekChromeBridgePayload) {
  const setBridge = useContext(BridgeContext);

  useEffect(() => {
    if (!setBridge) return;
    setBridge((prev) => ({
      ...prev,
      ...payload,
    }));
  }, [
    setBridge,
    payload.week?.param,
    payload.teamOptions,
    payload.facilityOptions,
    payload.incompleteCount,
    payload.onReviewConflicts,
  ]);
}

type PlannerWeekStreamingRootProps = Omit<
  WeekPlannerChromeProps,
  "week" | "teamOptions" | "facilityOptions" | "incompleteCount" | "onReviewConflicts"
> & {
  children: ReactNode;
  hidePlanningPageHeader?: boolean;
};

export default function PlannerWeekStreamingRoot({
  children,
  hidePlanningPageHeader = false,
  ...chromeProps
}: PlannerWeekStreamingRootProps) {
  const [bridge, setBridge] = useState<PlannerWeekChromeBridgePayload>({});

  const mergedChrome: WeekPlannerChromeProps = {
    ...chromeProps,
    daily: bridge.daily,
    week: bridge.week,
    teamOptions: bridge.teamOptions ?? [],
    facilityOptions: bridge.facilityOptions ?? [],
    incompleteCount: bridge.incompleteCount ?? 0,
    onReviewConflicts: bridge.onReviewConflicts,
    resourceTimelineCatalog: bridge.resourceTimelineCatalog,
  };

  const plannerReady = Boolean(bridge.week);

  return (
    <WeekplannerVisibleTimeRangeProvider>
      <BridgeContext.Provider value={setBridge}>
        <div
          className="sce-page-shell sce-page-shell--operational w-full min-w-0 space-y-2"
          data-sce-page-shell
          data-sce-page-width="operational"
          data-testid="planning-hub-workspace"
        >
          {plannerReady ? (
            <WeekPlannerChrome {...mergedChrome} hidePlanningPageHeader={hidePlanningPageHeader} />
          ) : null}
          {children}
        </div>
      </BridgeContext.Provider>
    </WeekplannerVisibleTimeRangeProvider>
  );
}

export function usePublishPlannerWeekChrome() {
  const setBridge = useContext(BridgeContext);
  return useCallback(
    (patch: PlannerWeekChromeBridgePayload) => {
      setBridge?.((prev) => ({ ...prev, ...patch }));
    },
    [setBridge],
  );
}
