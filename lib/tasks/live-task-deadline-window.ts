/** CR083: one tenant-calendar window for the live task query and its labels. */
import { zonedTimeToUtc } from "@/lib/training/recurrence";
import { addDaysToLocalDateIso, formatLocalDateIso } from "./recurrence-dates";
import type { DeadlinePresentationKind } from "./management-deadline";

export type LiveTaskDeadlineWindow = {
  todayStart: Date;
  tomorrowStart: Date;
  dayAfterTomorrowStart: Date;
  soonEnd: Date;
};

// Non-personal calendar boundaries only. Small bounded cache per local day
// and timezone; new dates are returned so callers cannot mutate shared state.
const boundaries = new Map<string, readonly [number,number,number,number]>();
export function resolveLiveTaskDeadlineWindow(now: Date, timeZone: string): LiveTaskDeadlineWindow {
  const today = formatLocalDateIso(now, timeZone);
  const key = JSON.stringify([timeZone,today]);
  let cached = boundaries.get(key);
  if (!cached) {
    const start=(days:number)=>zonedTimeToUtc(addDaysToLocalDateIso(today,days),"00:00",timeZone).getTime();
    cached=[start(0),start(1),start(2),start(7)];
    if(boundaries.size>=64) boundaries.delete(boundaries.keys().next().value!);
    boundaries.set(key,cached);
  }
  return {todayStart:new Date(cached[0]),tomorrowStart:new Date(cached[1]),dayAfterTomorrowStart:new Date(cached[2]),soonEnd:new Date(cached[3])};
}

/** Match the exact, half-open SQL day buckets, including across DST. */
export function classifyLiveTaskDeadline(dueAt: string | null, window: LiveTaskDeadlineWindow): DeadlinePresentationKind {
  if (!dueAt) return "NONE";
  const due = new Date(dueAt);
  if (due < window.todayStart) return "OVERDUE";
  if (due < window.tomorrowStart) return "TODAY";
  if (due < window.dayAfterTomorrowStart) return "TOMORROW";
  if (due < window.soonEnd) return "SOON";
  return "FUTURE";
}
