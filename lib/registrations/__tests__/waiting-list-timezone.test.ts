import { describe, expect, it } from "vitest";
import { waitingListDuration, formatWaitingListDate, formatWaitingListDateTime } from "../waiting-list-ui";

describe("waiting list rendering at the club's midnight", () => {
  const instant = "2026-12-15T23:05:00Z";
  it("uses the Swiss default for both server and browser", () => {
    expect(formatWaitingListDate(instant)).toBe("16.12.2026");
    expect(formatWaitingListDateTime(instant)).toBe("16.12.2026 · 00:05");
  });
  it("honours another tenant timezone and missing timestamps", () => {
    expect(formatWaitingListDateTime(instant, "Europe/London")).toBe("15.12.2026 · 23:05");
    expect(formatWaitingListDateTime(null)).toBe("—");
  });
});

it("counts club calendar days even for waits shorter than 24 hours", () => {
  const now = new Date("2026-12-15T23:05:00Z");
  const added = "2026-12-15T22:59:00Z";
  expect(waitingListDuration(added, undefined, now)).toBe("Gestern");
  expect(waitingListDuration(added, "Europe/London", now)).toBe("Heute");
  expect(waitingListDuration("bad", undefined, now)).toBe("—");
  expect(waitingListDuration("2026-12-18T10:00:00Z", undefined, now)).toBe("—");
});

it("counts days across spring-forward and autumn clock changes", () => {
  expect(waitingListDuration("2026-03-28T23:05:00Z", "Europe/Zurich", new Date("2026-03-29T22:05:00Z"))).toBe("Gestern");
  expect(waitingListDuration("2026-10-24T22:01:00Z", "Europe/Zurich", new Date("2026-10-25T22:45:00Z"))).toBe("Heute");
});
