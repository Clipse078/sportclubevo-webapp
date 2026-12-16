import { describe, expect, it } from "vitest";
import {
  budgetDraftInputFromMinor,
  formatBudgetPlanningMinor,
  formatBudgetPlanningWholeMajorNumber,
  getBudgetPlanningFormatters,
  parseBudgetInputToMinor,
  parseBudgetWholeMajorUnits,
  wholeMajorUnitsToMinor,
} from "@/lib/finance/budget/budget-amount-presentation";

describe("FIN-01D budget amount presentation", () => {
  it("parses plain whole-unit input to minor storage", () => {
    expect(parseBudgetInputToMinor("100000")).toBe(10_000_000);
    expect(parseBudgetInputToMinor("25000")).toBe(2_500_000);
    expect(wholeMajorUnitsToMinor(parseBudgetWholeMajorUnits("1500")!)).toBe(150_000);
  });

  it("formats whole-unit budget display with locale and ISO currency code", () => {
    const chf = formatBudgetPlanningMinor(12_500_000, "CHF", "de-CH");
    expect(chf).toMatch(/125.?000/);
    expect(chf).toMatch(/CHF$/);
    expect(chf).not.toMatch(/125,?000\.00/);

    const eur = formatBudgetPlanningMinor(2_500_000, "EUR", "de-DE");
    expect(eur).toMatch(/EUR$/);
    expect(eur).toMatch(/25.?000/);
  });

  it("does not hardcode CHF when currency is absent", () => {
    expect(formatBudgetPlanningMinor(1_000_000, null, "en-US")).toBe("10,000");
    expect(formatBudgetPlanningMinor(1_000_000, "GBP", "en-GB")).toMatch(/GBP/);
  });

  it("formats row whole-major numbers without currency noise", () => {
    expect(formatBudgetPlanningWholeMajorNumber(10_000_000, "de-DE")).toBe("100.000");
    expect(formatBudgetPlanningWholeMajorNumber(10_000_000, "en-US")).toBe("100,000");
  });

  it("reuses memoized Intl formatters for the same locale and currency", () => {
    const first = getBudgetPlanningFormatters("EUR", "de-DE");
    const second = getBudgetPlanningFormatters("EUR", "de-DE");
    expect(first).toBe(second);
    expect(first.wholeMajorNumber).toBe(second.wholeMajorNumber);
  });

  it("derives editing strings from minor storage without decimals", () => {
    expect(budgetDraftInputFromMinor(10_000_000)).toBe("100000");
    expect(budgetDraftInputFromMinor(null)).toBe("");
  });
});

describe("whole-unit paste safety", () => {
  it.each(["1’250", "1'250", "1 250", "1 250", " 1250 "])("accepts %s", raw => {
    expect(parseBudgetInputToMinor(raw)).toBe(125000);
  });
  it.each(["1’250.50", "1250,50", "-99", "10e3", "1'23", "CHF 42", "21’474’837", ""])("rejects %s without changing its magnitude", raw => {
    expect(parseBudgetInputToMinor(raw)).toBeNull();
  });
  it("accepts zero and the largest storable whole-unit value", () => {
    expect(parseBudgetInputToMinor("0")).toBe(0);
    expect(parseBudgetInputToMinor("21’474’836")).toBe(2147483600);
  });
});
