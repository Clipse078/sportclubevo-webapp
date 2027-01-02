import { afterEach, describe, expect, it, vi } from "vitest";
import { formatDate, formatDateShort, formatDateTime, formatTime, formatTodayDate, tenantCalendarDay } from "../formatters";

afterEach(() => vi.useRealTimers());

describe("standard tenant date formatting", () => {
  const dates = ["2026-03-29T00:59:00Z", "2026-03-29T01:01:00Z", "2026-10-25T00:59:00Z", "2026-10-25T01:01:00Z", "2027-01-01T23:30:00Z"];
  const contexts = [
    { locale: "de-CH", timezone: "Europe/Zurich" },
    { locale: "fr-CH", timezone: "America/New_York" },
    { locale: "en-US", timezone: "Asia/Tokyo" },
    { locale: "nl-NL", timezone: "Europe/Amsterdam" },
  ];

  it("keeps exact Intl output across locales, midnight and DST", () => {
    for (const timestamp of dates) for (const { locale, timezone } of contexts) {
      const cfg = { locale, timezone };
      const instant = new Date(timestamp);
      expect(formatDate(timestamp, cfg)).toBe(new Intl.DateTimeFormat(locale, { day: "2-digit", month: "long", year: "numeric", timeZone: timezone }).format(instant));
      expect(formatDateShort(instant, cfg)).toBe(new Intl.DateTimeFormat(locale, { day: "2-digit", month: "2-digit", year: "numeric", timeZone: timezone }).format(instant));
      expect(formatDateTime(instant, cfg)).toBe(new Intl.DateTimeFormat(locale, { hourCycle: "h23", dateStyle: "long", timeStyle: "short", timeZone: timezone }).format(instant));
      expect(formatTime(instant, cfg)).toBe(new Intl.DateTimeFormat(locale, { hourCycle: "h23", hour: "2-digit", minute: "2-digit", timeZone: timezone }).format(instant));
    }
  });

  it("never caches the date being formatted, including today's date", () => {
    vi.useFakeTimers();
    const cfg = contexts[0];
    vi.setSystemTime(new Date("2027-01-01T22:59:00Z"));
    const first = formatTodayDate(cfg);
    vi.setSystemTime(new Date("2027-01-01T23:01:00Z"));
    expect(formatTodayDate(cfg)).not.toBe(first);
    expect(formatTodayDate(cfg)).toBe(new Intl.DateTimeFormat(cfg.locale, {
      weekday: "long", day: "2-digit", month: "long", year: "numeric", timeZone: cfg.timezone,
    }).format(new Date()));
    expect(tenantCalendarDay("2027-01-01T23:01:00Z",cfg) - tenantCalendarDay("2027-01-01T22:59:00Z",cfg)).toBe(1);
  });

  it("preserves custom overrides, platform defaults and ISO fallbacks", () => {
    const instant = new Date(dates[4]);
    const cfg = contexts[0];
    expect(formatDate(instant, cfg, { timeZone:"UTC", month:"short" })).toBe(
      new Intl.DateTimeFormat(cfg.locale, { timeZone:"UTC", month:"short", year:"numeric", day:"2-digit" }).format(instant));
    expect(formatDate(instant, { locale: " ", timezone:null })).toBe(formatDate(instant,cfg));
    const invalid = { locale: "de-CH", timezone: "Europe/Not-A-Place" };
    expect(formatDate(instant, invalid)).toBe("2027-01-01");
    expect(formatDateTime(instant, invalid)).toBe(instant.toISOString());
    expect(formatTime(instant, invalid)).toBe("23:30");
    expect(formatDateShort(instant, invalid)).toBe("2027-01-01");
  });
});
