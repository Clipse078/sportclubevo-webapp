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

export function resolveLiveTaskDeadlineWindow(now: Date, timeZone: string): LiveTaskDeadlineWindow {
  const today = formatLocalDateIso(now, timeZone);
  const start = (days: number) => zonedTimeToUtc(addDaysToLocalDateIso(today, days), "00:00", timeZone);
  return {
    todayStart: start(0),
    tomorrowStart: start(1),
    dayAfterTomorrowStart: start(2),
    soonEnd: start(7),
  };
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
