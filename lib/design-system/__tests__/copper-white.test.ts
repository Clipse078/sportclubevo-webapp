import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "../sce-white-edition-contrast";
import { SCE_DS2_06_CONTRAST_PAIRS } from "../sce-ds2-06-contrast-pairs";

const css = readFileSync(join(process.cwd(), "app/globals.css"), "utf8");
const white = css.split('[data-sce-theme="white"] {')[1].split("}")[0];

function colour(property: string): string {
  const declaration = white.match(new RegExp(property + ":\\s*([^;]+);"))?.[1];
  if (!declaration) throw new Error("Missing white theme token " + property);
  const alias = /^var\((--[\w-]+)\)$/.exec(declaration);
  return alias ? colour(alias[1]) : declaration;
}

describe("Copper White edition", () => {
  it.each([
    ["primary-nav-active-on-chrome", "--sce-color-nav-active", "--sce-app-chrome"],
    ["primary-cta-on-white-edition", "--sce-action-ink", "--sce-action-fill"],
    ["primary-cta-hover-on-white-edition", "--sce-action-ink", "--sce-action-hover"],
    ["selection-row-on-copper-light", "--sce-primary", "--sce-color-surface-selected"],
    ["account-avatar-initials-on-fallback", "--surface", "--sce-account-avatar-fallback"],
    ["workspace-header-on-canvas", "--foreground", "--background"],
    ["metadata-on-dense-surface", "--muted", "--surface-3"],
  ])("keeps %s in sync with the rendered palette", (id, ink, surface) => {
    const foreground = colour(ink);
    const background = colour(surface);
    expect(SCE_DS2_06_CONTRAST_PAIRS.find(pair => pair.id === id)).toMatchObject({
      foreground, background,
    });
    expect(contrastRatio(foreground, background)).toBeGreaterThanOrEqual(4.5);
  });

  it("uses the Copper White study palette across old and new modules", () => {
    expect(colour("--background")).toBe("#ffffff");
    expect(colour("--sce-app-background")).toBe("#ffffff");
    expect(colour("--foreground")).toBe("#18304a");
    for (const token of ["--blue", "--blue-mid", "--color-brand-blue", "--brand-primary", "--focus-ring"]) {
      expect(colour(token)).toBe("#a3501a");
    }
    expect(colour("--blue-hover")).toBe(colour("--sce-action-hover"));
    expect(colour("--blue-light")).toBe(colour("--sce-color-surface-selected"));
    expect(contrastRatio(colour("--foreground"), colour("--background"))).toBeGreaterThan(13);
  });

  it("keeps primary actions independent of club colours", () => {
    expect(colour("--sce-action-fill")).toBe("#a3501a");
    expect(colour("--sce-action-ink")).toBe("#ffffff");
    expect(contrastRatio(colour("--sce-action-ink"), colour("--sce-action-fill"))).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(colour("--sce-color-focus"), colour("--surface"))).toBeGreaterThanOrEqual(3);
  });
});
