import { expect, it } from "vitest";
import { dayKeyInTimeZone, zonedMinutesFromMidnight } from "../scheduler/time-zone";

it("keeps venue days and minutes independent across zones and daylight saving changes", () => {
  const at = new Date("2026-03-29T00:00:00Z");
  expect(dayKeyInTimeZone(at, "Europe/Zurich")).toBe("2026-03-29");
  expect(dayKeyInTimeZone(at, "America/New_York")).toBe("2026-03-28");
  expect(zonedMinutesFromMidnight(at, "America/New_York")).toBe(1200);
  expect(zonedMinutesFromMidnight(at, "Europe/Zurich")).toBe(60);
  expect(zonedMinutesFromMidnight(new Date(+at + 3600000), "Europe/Zurich")).toBe(180);
  expect(zonedMinutesFromMidnight(new Date(+at - 3600000), "Europe/Zurich")).toBe(0);
  expect(dayKeyInTimeZone(at, "Europe/Zurich")).toBe("2026-03-29");
  expect(() => dayKeyInTimeZone(at, "Invalid/Zone")).toThrow(RangeError);
});
