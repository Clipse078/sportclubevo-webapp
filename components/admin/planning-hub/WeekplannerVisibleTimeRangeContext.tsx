"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  defaultWeekplannerVisibleTimeRange,
  parseStoredWeekplannerVisibleTimeRange,
  WEEKPLANNER_VISIBLE_TIME_RANGE_STORAGE_KEY,
  persistWeekplannerVisibleTimeRange,
  readStoredWeekplannerVisibleTimeRange,
  snapMinutesToGrid,
  toVisibleTimeRange,
  validateWeekplannerVisibleTimeRange,
  type WeekplannerVisibleTimeRangePreference,
} from "@/lib/planning-hub/weekplanner-visible-time-range";
import type { VisibleTimeRange } from "@/lib/planning-hub/scheduler/time-scale";

type WeekplannerVisibleTimeRangeContextValue = {
  preference: WeekplannerVisibleTimeRangePreference;
  visibleRange: VisibleTimeRange;
  draft: WeekplannerVisibleTimeRangePreference;
  setDraftStartMinutes: (minutes: number) => void;
  setDraftEndMinutes: (minutes: number) => void;
  saveDraft: () => string | null;
  validationError: string | null;
};

const WeekplannerVisibleTimeRangeContext =
  createContext<WeekplannerVisibleTimeRangeContextValue | null>(null);

const TIME_RANGE_CHANGED = "sce-weekplanner-time-range-changed";

function subscribePreference(notify: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === WEEKPLANNER_VISIBLE_TIME_RANGE_STORAGE_KEY) notify();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(TIME_RANGE_CHANGED, notify);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(TIME_RANGE_CHANGED, notify);
  };
}
function getPreferenceSnapshot() {
  return JSON.stringify(readStoredWeekplannerVisibleTimeRange());
}
function getServerPreferenceSnapshot() {
  return JSON.stringify(defaultWeekplannerVisibleTimeRange());
}

export function WeekplannerVisibleTimeRangeProvider({ children }: { children: ReactNode }) {
  const snapshot = useSyncExternalStore(subscribePreference, getPreferenceSnapshot, getServerPreferenceSnapshot);
  const preference = useMemo(() => parseStoredWeekplannerVisibleTimeRange(snapshot), [snapshot]);
  const [draftOverride, setDraftOverride] = useState<WeekplannerVisibleTimeRangePreference | null>(null);
  const draft = draftOverride ?? preference;
  const [validationError, setValidationError] = useState<string | null>(null);
  const visibleRange = useMemo(() => toVisibleTimeRange(preference), [preference]);

  const setDraftStartMinutes = useCallback((startMinutes: number) => {
    setDraftOverride((prev) => ({ ...(prev ?? preference), startMinutes }));
    setValidationError(null);
  }, [preference]);

  const setDraftEndMinutes = useCallback((endMinutes: number) => {
    setDraftOverride((prev) => ({ ...(prev ?? preference), endMinutes }));
    setValidationError(null);
  }, [preference]);

  const saveDraft = useCallback(() => {
    const startMinutes = snapMinutesToGrid(draft.startMinutes);
    const endMinutes = snapMinutesToGrid(draft.endMinutes);
    const error = validateWeekplannerVisibleTimeRange(startMinutes, endMinutes);
    if (error) {
      setValidationError(error);
      return error;
    }
    try {
      persistWeekplannerVisibleTimeRange({ startMinutes, endMinutes });
    } catch {
      const message = "Zeitraum konnte nicht gespeichert werden.";
      setValidationError(message);
      return message;
    }
    window.dispatchEvent(new Event(TIME_RANGE_CHANGED));
    setDraftOverride(null);
    setValidationError(null);
    return null;
  }, [draft]);

  const value = useMemo(
    () => ({
      preference,
      visibleRange,
      draft,
      setDraftStartMinutes,
      setDraftEndMinutes,
      saveDraft,
      validationError,
    }),
    [
      preference,
      visibleRange,
      draft,
      setDraftStartMinutes,
      setDraftEndMinutes,
      saveDraft,
      validationError,
    ],
  );

  return (
    <WeekplannerVisibleTimeRangeContext.Provider value={value}>
      {children}
    </WeekplannerVisibleTimeRangeContext.Provider>
  );
}

export function useWeekplannerVisibleTimeRange(): WeekplannerVisibleTimeRangeContextValue {
  const ctx = useContext(WeekplannerVisibleTimeRangeContext);
  if (!ctx) {
    throw new Error(
      "useWeekplannerVisibleTimeRange must be used within WeekplannerVisibleTimeRangeProvider",
    );
  }
  return ctx;
}
