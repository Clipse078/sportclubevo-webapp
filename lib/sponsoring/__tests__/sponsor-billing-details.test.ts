import { describe, expect, it } from "vitest";
import { normalizeSponsorDetails } from "../sponsor-billing-details";

describe("sponsor master billing details", () => {
  it("supports optional fields without replacing omitted values (PATCH)", () => {
    expect(normalizeSponsorDetails({})).toEqual({});
    expect(normalizeSponsorDetails({ invoiceEmail: " " })).toEqual({ invoiceEmail: null });
    expect(normalizeSponsorDetails({ invoiceAddress: null })).toEqual({ invoiceAddress: null });
  });
  it("preserves multiline address and separate invoice email", () => {
    expect(normalizeSponsorDetails({ invoiceAddress: "  Example AG\r\nPO Box 5\n4000 Basel  ", invoiceEmail: " accounts@example.ch ", websiteUrl: "https://example.ch" })).toEqual({
      invoiceAddress: "Example AG\nPO Box 5\n4000 Basel", invoiceEmail: "accounts@example.ch", websiteUrl: "https://example.ch/",
    });
  });
  it("rejects unsafe URLs, malformed email, nonstrings and oversized input", () => {
    for (const value of [
      { websiteUrl: "javascript:alert(1)" }, { websiteUrl: "https://user:pass@example.ch/" },
      { invoiceEmail: "a@example.ch, b@example.ch" }, { invoiceEmail: "not-an-email" }, { invoiceEmail: "a\u0000@example.ch" },
      { invoiceEmail: "a@example.ch\r\nBcc: b@example.ch" }, { invoiceAddress: 3 },
      { invoiceAddress: "x".repeat(1001) }, { invoiceAddress: "a\u0000b" },
    ]) expect(() => normalizeSponsorDetails(value)).toThrow();
  });
});
