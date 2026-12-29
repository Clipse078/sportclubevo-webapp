import { describe, expect, it } from "vitest";
import { classifyLiveTaskDeadline, resolveLiveTaskDeadlineWindow } from "../live-task-deadline-window";

describe("CR083 tenant-calendar deadline windows", () => {
  it.each([
    ["2026-03-29T12:00:00Z", "2026-03-28T23:00:00.000Z", "2026-03-29T22:00:00.000Z", 23],
    ["2026-10-25T12:00:00Z", "2026-10-24T22:00:00.000Z", "2026-10-25T23:00:00.000Z", 25],
    ["2026-12-28T23:30:00Z", "2026-12-28T23:00:00.000Z", "2026-12-29T23:00:00.000Z", 24],
  ])("uses true Zurich day boundaries at %s", (now, start, end, hours) => {
    const window = resolveLiveTaskDeadlineWindow(new Date(now), "Europe/Zurich");
    expect(window.todayStart.toISOString()).toBe(start);
    expect(window.tomorrowStart.toISOString()).toBe(end);
    expect((window.tomorrowStart.getTime() - window.todayStart.getTime()) / 3600000).toBe(hours);
    const before = (instant: Date) => new Date(instant.getTime() - 1).toISOString();
    expect(classifyLiveTaskDeadline(before(window.todayStart), window)).toBe("OVERDUE");
    expect(classifyLiveTaskDeadline(start, window)).toBe("TODAY");
    expect(classifyLiveTaskDeadline(before(window.tomorrowStart), window)).toBe("TODAY");
    expect(classifyLiveTaskDeadline(end, window)).toBe("TOMORROW");
    expect(classifyLiveTaskDeadline(null, window)).toBe("NONE");
  });

  it("does not use the server or Swiss timezone for another tenant", () => {
    const window = resolveLiveTaskDeadlineWindow(new Date("2026-12-29T02:00:00Z"), "America/New_York");
    expect(window.todayStart.toISOString()).toBe("2026-12-28T05:00:00.000Z");
    expect(window.tomorrowStart.toISOString()).toBe("2026-12-29T05:00:00.000Z");
  });
});
