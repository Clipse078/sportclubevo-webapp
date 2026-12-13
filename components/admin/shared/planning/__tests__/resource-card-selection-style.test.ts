import { describe, expect, it } from "vitest";
import {
  RESOURCE_CARD_SELECTED_CLASSES,
  RESOURCE_CARD_SELECTED_SUMMARY_CLASSES,
} from "../resource-card-selection-style";

describe("resource-card-selection-style — 02F2", () => {
  it("selected pitch classes inherit the theme and use the green pitch accent", () => {
    expect(RESOURCE_CARD_SELECTED_CLASSES).toContain("bg-[var(--surface)]");
    expect(RESOURCE_CARD_SELECTED_CLASSES).not.toMatch(/\bbg-white\b/);
    expect(RESOURCE_CARD_SELECTED_CLASSES).not.toContain("bg-blue-50");
    expect(RESOURCE_CARD_SELECTED_CLASSES).toContain("border-emerald-500/45");
  });

  it("selected summary uses the active surface", () => {
    expect(RESOURCE_CARD_SELECTED_SUMMARY_CLASSES).toContain("bg-[var(--surface)]");
    expect(RESOURCE_CARD_SELECTED_SUMMARY_CLASSES).not.toContain("bg-blue-50");
  });
});
