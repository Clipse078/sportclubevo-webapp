import { describe, expect, it } from "vitest";
import { buildCalendarCopy, type CalendarEvent } from "../calendar-copy";

const match: CalendarEvent = {
  title: "FC Therwil – FC Allschwil",
  resourceKey: "event:a", tenantId: "club", timeZone: "Europe/Zurich",
  start: new Date("2026-12-14T10:00:00Z"), end: new Date("2026-12-14T11:30:00Z"),
  url: "https://example.test/dashboard/activity/event/a", location: "Brüel, Platz 1",
};
const uid = (input: CalendarEvent) => buildCalendarCopy(input)!.calendar.replace(/\r\n /g, "").match(/UID:(.*)/)?.[1];

describe("calendar copies", () => {
  it("uses the same instants and match identity in Google and iCalendar", () => {
    const { calendar, google } = buildCalendarCopy(match)!;
    expect(calendar).toContain("DTSTART:20261214T100000Z\r\nDTEND:20261214T113000Z");
    expect(calendar).toContain("SUMMARY:" + match.title);
    expect(calendar).not.toMatch(/ATTENDEE|ORGANIZER|VALARM|METHOD:/);
    const params = new URL(google).searchParams;
    expect(params.get("dates")).toBe("20261214T100000Z/20261214T113000Z");
    expect(params.get("text")).toBe(match.title);
    expect(params.get("location")).toBe(match.location);
  });
  it("keeps the UID stable across schedule changes and isolated by club", () => {
    expect(uid(match)).toBeTruthy();
    expect(uid({ ...match, start: new Date(+match.start + 60000) })).toBe(uid(match));
    expect(uid({ ...match, tenantId: "other" })).not.toBe(uid(match));
  });
  it.each([
    ["2026-03-28T23:00:00Z", "2026-03-29T22:00:00Z", "20260329/20260330"],
    ["2026-10-24T22:00:00Z", "2026-10-25T23:00:00Z", "20261025/20261026"],
  ])("preserves local dates across clock changes on %s", (start, end, dates) => {
    const copy = buildCalendarCopy({ ...match, start: new Date(start), end: new Date(end), allDay: true })!;
    expect(new URL(copy.google).searchParams.get("dates")).toBe(dates);
    expect(copy.calendar).toContain("DTEND;VALUE=DATE:" + dates.split("/")[1]);
  });
  it("escapes text, prevents injected fields and folds long Unicode lines", () => {
    const { calendar } = buildCalendarCopy({ ...match, title: "Juniors; Zürich, " + "⚽".repeat(80) + "\r\nATTENDEE:bad" })!;
    expect(calendar).not.toContain("\r\nATTENDEE");
    expect(calendar).toContain("Juniors\\; Zürich\\,");
    expect(calendar.split("\r\n").every((line) => Buffer.byteLength(line) <= 75)).toBe(true);
    expect(calendar.replace(/\r\n /g, "")).toContain("⚽".repeat(80));
  });
  it("does not invent an end or accept an inverted interval", () => {
    expect(buildCalendarCopy({ ...match, end: null })!.calendar).not.toContain("DTEND");
    expect(buildCalendarCopy({ ...match, end: new Date(0) })).toBeNull();
  });
});
