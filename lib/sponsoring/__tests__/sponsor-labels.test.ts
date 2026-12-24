import { describe, expect, it } from "vitest";
import { collectSponsorLabels, normalizeSponsorLabels, sponsorLabelKey } from "../sponsor-labels";

describe("sponsor labels", () => {
  it("keeps independent event labels and deduplicates spelling/spacing", () => {
    expect(normalizeSponsorLabels(["Cup A 2027 Sponsor", "cup a  2027 sponsor", "Cup B 2027 Sponsor"])).toEqual(["Cup A 2027 Sponsor", "Cup B 2027 Sponsor"]);
  });
  it("reuses the supplied tenant-local canonical spelling", () => {
    expect(normalizeSponsorLabels(["cup a"], ["Cup A"])).toEqual(["Cup A"]);
    expect(normalizeSponsorLabels(["cup a"], ["Cup B"])).toEqual(["cup a"]);
  });
  it("collects distinct labels without coupling them to categories", () => {
    expect(collectSponsorLabels([{ labels: ["Cup A", "Cup B"] }, { labels: ["cup b"] }, {}])).toEqual(["Cup A", "Cup B"]);
    expect(sponsorLabelKey("  CUP A  ")).toBe("cup a");
  });
  it("supports removing all labels and rejects invalid requests", () => {
    expect(normalizeSponsorLabels([])).toEqual([]);
    for (const value of [null, "Cup", [42], [""], ["x".repeat(101)], Array(31).fill("Cup"), ["Cup\nOther"]]) {
      expect(() => normalizeSponsorLabels(value)).toThrow();
    }
  });
});
