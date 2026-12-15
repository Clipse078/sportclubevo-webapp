import { describe, expect, it } from "vitest";
import { formatWaitingListDate, formatWaitingListDateTime } from "../waiting-list-ui";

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
