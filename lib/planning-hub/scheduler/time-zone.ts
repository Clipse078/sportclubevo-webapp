// Cache only formatting rules. Calendar dates and DST offsets still come from each instant.
const rules = new Map<string, Intl.DateTimeFormat>();
function formatter(timeZone: string, mode: "day" | "clock") {
  const key = mode + ":" + timeZone;
  const existing = rules.get(key);
  if (existing) return existing;
  const format = mode === "clock"
    ? new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hour12: false })
    : new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
  if (rules.size >= 32) rules.delete(rules.keys().next().value!);
  rules.set(key, format);
  return format;
}

/** Minutes from local midnight for `date` in `timeZone` (0–1439). */
export function zonedMinutesFromMidnight(date: Date, timeZone: string): number {
  const parts = formatter(timeZone, "clock").formatToParts(date);
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
  return hour * 60 + minute;
}

export function dayKeyInTimeZone(date: Date, timeZone: string): string {
  return formatter(timeZone, "day").format(date);
}
