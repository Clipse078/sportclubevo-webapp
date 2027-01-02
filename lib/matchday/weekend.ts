import { dateKeyFromDate, zonedTimeToUtc } from "@/lib/training/recurrence";

/** Monday–Thursday looks ahead. During the weekend keep this Friday's
 * fixtures in view until local Monday, including on clock-change Sundays. */
export function homeWeekend(now: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric", month: "2-digit", day: "2-digit", timeZone,
  }).formatToParts(now);
  const value = (key: string) => Number(parts.find(p => p.type === key)?.value);
  const day = new Date(Date.UTC(value("year"), value("month") - 1, value("day")));
  day.setUTCDate(day.getUTCDate() + 4 - (day.getUTCDay() + 6) % 7);
  const from = zonedTimeToUtc(dateKeyFromDate(day), "00:00", timeZone);
  day.setUTCDate(day.getUTCDate() + 3);
  const until = zonedTimeToUtc(dateKeyFromDate(day), "00:00", timeZone);
  return { from, until };
}
