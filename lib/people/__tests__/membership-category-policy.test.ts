import { describe, expect, it } from "vitest";
import { isLegacyMembershipClass, membershipCategoryPaint, membershipCategoryContrast, MEMBERSHIP_COLOR_PRESETS, parseCategoryInput } from "../membership-category-policy";

describe("tenant membership category colours and names", () => {
  it("normalises equivalent names without altering the chosen display name's spelling", () => {
    const a = parseCategoryInput({ name: "  Kinderfussball   U9 ", colorHex: "#a1b2c3" });
    const b = parseCategoryInput({ name: "kinderfussball U9", colorHex: "#A1B2C3" });
    expect(a).toEqual({ name: "Kinderfussball U9", normalizedName: b?.normalizedName, colorHex: "#A1B2C3" });
  });
  it.each(["", "   ", "x".repeat(81), "Foo\u202eBar"])("rejects invalid name %s", name => {
    expect(parseCategoryInput({ name, colorHex: "#123456" })).toBeNull();
  });
  it.each(["red", "#FFF", "#00112233", "url(https://example.invalid)", "transparent"])("rejects unsafe color %s", colorHex => {
    expect(parseCategoryInput({ name: "Passiv", colorHex })).toBeNull();
  });
  it("allows custom names without changing the stable four legacy compatibility classes", () => {
    for (const name of ["Kinderfussball", "Passivmitglied", "Ehrenmitglied", "Basketball U10", "Badminton Freizeit"]) {
      expect(parseCategoryInput({ name, colorHex: "#123456" })?.name).toBe(name);
    }
    expect(isLegacyMembershipClass("PASSIVE_MEMBER")).toBe(true);
    expect(isLegacyMembershipClass("CUSTOM")).toBe(false);
  });
  it("chooses contrast-safe black or white across the sampled 17^3 RGB grid", () => {
    const linear = (v: number) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    for (let r = 0; r <= 255; r += 15) for (let g = 0; g <= 255; g += 15) for (let b = 0; b <= 255; b += 15) {
      const hex = "#" + [r,g,b].map(value => value.toString(16).padStart(2,"0")).join("");
      const { color } = membershipCategoryPaint(hex);
      const y = 0.2126 * linear(r/255) + 0.7152 * linear(g/255) + 0.0722 * linear(b/255);
      expect(color === "#000000" ? (y+0.05)/0.05 : 1.05/(y+0.05)).toBeGreaterThanOrEqual(4.5);
    }
    expect(membershipCategoryPaint("url(x)").backgroundColor).toBe("#925024");
  });
});

it("provides readable text contrast for presets and arbitrary colours", () => {
  for (const value of [...MEMBERSHIP_COLOR_PRESETS.map(p=>p.value),"#000000","#FFFFFF","#777777","#808080"]) {
    expect(membershipCategoryContrast(value)).toBeGreaterThanOrEqual(4.5);
  }
  expect(membershipCategoryContrast("invalid")).toEqual(membershipCategoryContrast("#925024"));
});
