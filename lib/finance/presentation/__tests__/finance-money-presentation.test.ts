import { describe, expect, it } from "vitest";
import {
  FINANCE_MONEY_ISO_SUFFIX_SEPARATOR,
  formatFinanceAutomaticForecastMoneyMinor,
  formatFinanceMoneyMinor,
  formatFinanceMoneyWholeMajorNumber,
  getFinanceMoneyPresentationFormatters,
  iso4217MinorUnitsPerMajor,
  roundAmountMinorToWholeMajorPresentation,
  resolveIso4217FractionDigits,
} from "@/lib/finance/presentation/finance-money-presentation";

function expectedWholeMajorNumber(value: number, locale: string): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(value);
}

describe("FIN-01E R5 finance money presentation", () => {
  describe("locale and currency independence", () => {
    it("de-CH + CHF uses Swiss grouping and explicit CHF suffix", () => {
      expect(formatFinanceMoneyMinor(100_000, "CHF", "de-CH")).toBe(
        `${expectedWholeMajorNumber(1000, "de-CH")}${FINANCE_MONEY_ISO_SUFFIX_SEPARATOR}CHF`,
      );
    });

    it("de-CH + USD keeps Swiss grouping with USD code", () => {
      const formatted = formatFinanceMoneyMinor(100_000, "USD", "de-CH");
      expect(formatted.endsWith(`${FINANCE_MONEY_ISO_SUFFIX_SEPARATOR}USD`)).toBe(true);
      expect(formatted.startsWith(expectedWholeMajorNumber(1000, "de-CH"))).toBe(true);
    });

    it("en-US + USD uses US grouping", () => {
      expect(formatFinanceMoneyMinor(100_000, "USD", "en-US")).toBe(
        `${expectedWholeMajorNumber(1000, "en-US")}${FINANCE_MONEY_ISO_SUFFIX_SEPARATOR}USD`,
      );
    });

    it("en-US + CHF uses US grouping with CHF code", () => {
      expect(formatFinanceMoneyMinor(100_000, "CHF", "en-US")).toBe(
        `${expectedWholeMajorNumber(1000, "en-US")}${FINANCE_MONEY_ISO_SUFFIX_SEPARATOR}CHF`,
      );
    });

    it("de-DE + EUR uses German grouping", () => {
      expect(formatFinanceMoneyMinor(100_000, "EUR", "de-DE")).toBe(
        `${expectedWholeMajorNumber(1000, "de-DE")}${FINANCE_MONEY_ISO_SUFFIX_SEPARATOR}EUR`,
      );
    });

    it("de-DE + CHF uses German grouping with CHF code", () => {
      expect(formatFinanceMoneyMinor(100_000, "CHF", "de-DE")).toBe(
        `${expectedWholeMajorNumber(1000, "de-DE")}${FINANCE_MONEY_ISO_SUFFIX_SEPARATOR}CHF`,
      );
    });
  });

  it("groups large values consistently per locale", () => {
    const minor = 123_456_700;
    const deCh = formatFinanceMoneyMinor(minor, "CHF", "de-CH");
    expect(deCh).toBe(
      `${expectedWholeMajorNumber(1_234_567, "de-CH")}${FINANCE_MONEY_ISO_SUFFIX_SEPARATOR}CHF`,
    );
    const enUs = formatFinanceMoneyMinor(minor, "CHF", "en-US");
    expect(enUs).toBe(
      `${expectedWholeMajorNumber(1_234_567, "en-US")}${FINANCE_MONEY_ISO_SUFFIX_SEPARATOR}CHF`,
    );
  });

  it("formats whole major amounts without trailing fraction digits", () => {
    const value = formatFinanceMoneyMinor(150_000_000, "CHF", "de-CH");
    expect(value).not.toMatch(/[.,]00/);
    expect(value).toContain("CHF");
  });

  it("retains meaningful fractional minor units using ISO fraction digits", () => {
    const jpyDigits =
      new Intl.NumberFormat("en", { style: "currency", currency: "CHF" }).resolvedOptions()
        .maximumFractionDigits ?? 2;
    const formatted = formatFinanceMoneyMinor(125_050, "CHF", "de-CH");
    const major = 1250.5;
    const expectedNumber = new Intl.NumberFormat("de-CH", {
      minimumFractionDigits: jpyDigits,
      maximumFractionDigits: jpyDigits,
    }).format(major);
    expect(formatted).toBe(`${expectedNumber}${FINANCE_MONEY_ISO_SUFFIX_SEPARATOR}CHF`);
  });

  it("handles zero safely", () => {
    expect(formatFinanceMoneyMinor(0, "CHF", "de-CH")).toBe(
      `${expectedWholeMajorNumber(0, "de-CH")}${FINANCE_MONEY_ISO_SUFFIX_SEPARATOR}CHF`,
    );
  });

  it("formats negative amounts when present", () => {
    const formatted = formatFinanceMoneyMinor(-100_000, "CHF", "de-CH");
    expect(formatted).toContain("CHF");
    expect(formatted).toContain(expectedWholeMajorNumber(-1000, "de-CH"));
  });

  it("omits invalid currency codes without NaN leakage", () => {
    expect(formatFinanceMoneyMinor(100_000, "12", "de-CH")).toBe(
      expectedWholeMajorNumber(1000, "de-CH"),
    );
    expect(formatFinanceMoneyMinor(Number.NaN, "CHF", "de-CH")).toBe("");
  });

  it("formats whole-major row numbers without currency", () => {
    expect(formatFinanceMoneyWholeMajorNumber(10_000_000, "de-DE")).toBe("100.000");
    expect(formatFinanceMoneyWholeMajorNumber(10_000_000, "en-US")).toBe("100,000");
  });

  it("reuses memoized Intl formatters", () => {
    const first = getFinanceMoneyPresentationFormatters("EUR", "de-DE");
    const second = getFinanceMoneyPresentationFormatters("EUR", "de-DE");
    expect(first).toBe(second);
    expect(first.wholeMajorNumber).toBe(second.wholeMajorNumber);
  });

  it("reuses runtime currency precision safely across case, locales, zero and three decimals", () => {
    for (const code of ["CHF", "JPY", "KWD", "BHD", "EUR", "USD"]) {
      const expected = new Intl.NumberFormat("en", { style: "currency", currency: code }).resolvedOptions().maximumFractionDigits ?? 2;
      for (const equivalent of [code, code.toLowerCase(), code]) {
        expect(resolveIso4217FractionDigits(equivalent)).toBe(expected);
        expect(iso4217MinorUnitsPerMajor(equivalent)).toBe(10 ** expected);
      }
    }
    expect(resolveIso4217FractionDigits("invalid")).toBe(2);
    expect(resolveIso4217FractionDigits("ZZZ")).toBe(2);
  });

  it("keeps signed management rounding and ISO precision after cache reuse", () => {
    for (const [code, factor] of [["CHF",100],["JPY",1],["KWD",1000]] as const) {
      for (const minor of [0,1,Math.floor(factor/2),factor+Math.floor(factor/2),-factor-Math.floor(factor/2),1234567]) {
        const major=minor/factor;
        const rounded=major>=0 ? Math.round(major) : -Math.round(Math.abs(major));
        const expected=new Intl.NumberFormat("de-CH",{maximumFractionDigits:0}).format(rounded);
        expect(formatFinanceAutomaticForecastMoneyMinor(minor,code,"de-CH")).toBe(`${expected}${FINANCE_MONEY_ISO_SUFFIX_SEPARATOR}${code}`);
        expect(roundAmountMinorToWholeMajorPresentation(minor,code)).toBe(rounded*factor);
      }
    }
  });

  describe("FIN-04B automatic forecast whole-unit presentation", () => {
    it("uses currency-aware minor units per major", () => {
      expect(iso4217MinorUnitsPerMajor("CHF")).toBe(100);
      expect(iso4217MinorUnitsPerMajor("JPY")).toBe(1);
    });

    it("rounds .49 down and .50 up for two-decimal currencies", () => {
      expect(roundAmountMinorToWholeMajorPresentation(236_327_49, "CHF")).toBe(236_327_00);
      expect(roundAmountMinorToWholeMajorPresentation(236_327_50, "CHF")).toBe(236_328_00);
    });

    it("formats without artificial decimal precision", () => {
      const value = formatFinanceAutomaticForecastMoneyMinor(236_327_04, "CHF", "de-CH");
      expect(value).not.toMatch(/[.,]\d{2}\s/);
      expect(value).toContain("236");
      expect(value).toContain("CHF");
    });
  });
});
