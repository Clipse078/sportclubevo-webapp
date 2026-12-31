"use client";

/**
 * PLANNING-HUB-02E — daypart (`zeit`) as client presentation state with URL sync.
 * Avoids full App Router navigations that refetch canonical week data.
 */

import { useCallback, useEffect, useState } from "react";
import type { PlanningHubCalendarZeitParam } from "@/lib/planning-hub/planning-dayparts";
import {
  hrefForCalendarZeit,
  mergeCalendarZeitIntoUrlState,
  readCalendarZeitFromSearch,
} from "@/lib/planning-hub/calendar-zeit-url";
import type { PlanningHubUrlState } from "@/lib/planning-hub/planner-url";

type Options = {
  timeZone: string;
};

export function usePlanningHubCalendarZeit(
  serverUrlState: PlanningHubUrlState,
  { timeZone }: Options,
): {
  urlState: PlanningHubUrlState;
  setCalendarZeit: (zeit: PlanningHubCalendarZeitParam) => void;
} {
  const scope = JSON.stringify([
    serverUrlState.week ?? "", serverUrlState.plan, serverUrlState.perspective, serverUrlState.calendarZeit, timeZone,
  ]);
  const [selection, setSelection] = useState({scope, value: serverUrlState.calendarZeit});
  if (selection.scope !== scope) {
    setSelection({scope, value:serverUrlState.calendarZeit});
  }
  const setCalendarZeitState = useCallback((value: PlanningHubCalendarZeitParam | undefined) => {
    setSelection({scope, value});
  }, [scope]);

  useEffect(() => {
    function onPopState() {
      const fromUrl = readCalendarZeitFromSearch(window.location.search, { timeZone });
      setCalendarZeitState(fromUrl);
    }
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [timeZone, setCalendarZeitState]);

  const setCalendarZeit = useCallback(
    (zeit: PlanningHubCalendarZeitParam) => {
      const canonical = zeit === "ganz" ? undefined : zeit;
      setCalendarZeitState(canonical);
      const href = hrefForCalendarZeit(serverUrlState, zeit);
      window.history.pushState({ planningHubZeit: canonical ?? "ganz" }, "", href);
    },
    [serverUrlState, setCalendarZeitState],
  );

  const urlState = mergeCalendarZeitIntoUrlState(serverUrlState, selection.value);

  return { urlState, setCalendarZeit };
}
