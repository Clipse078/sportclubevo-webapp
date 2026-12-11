import { describe, expect, it } from "vitest";
import { planSponsorContractReminders } from "../sponsor-contract-reminder-schedule";

describe("planSponsorContractReminders", () => {
  const endDate = new Date("2028-05-31T00:00:00Z");

  it("deduplicates offsets, orders reminders by date, and clamps to month end", () => {
    expect(planSponsorContractReminders({
      endDate,
      monthsBefore: [3, 12, 3, 6, 9],
      firstEligibleDate: "2027-01-01",
    })).toEqual([
      { monthsBefore: 12, dueDate: "2027-05-31" },
      { monthsBefore: 9, dueDate: "2027-08-31" },
      { monthsBefore: 6, dueDate: "2027-11-30" },
      { monthsBefore: 3, dueDate: "2028-02-29" },
    ]);
  });

  it("includes the first eligible day and omits past offsets", () => {
    expect(planSponsorContractReminders({
      endDate,
      monthsBefore: [3, 6],
      firstEligibleDate: "2028-02-29",
    })).toEqual([{ monthsBefore: 3, dueDate: "2028-02-29" }]);
  });

  it("rejects invalid month offsets", () => {
    for (const offset of [0, -3, 1.5, 121, NaN]) {
      expect(() => planSponsorContractReminders({
        endDate,
        monthsBefore: [offset],
        firstEligibleDate: "2027-01-01",
      })).toThrow(RangeError);
    }
  });
});
