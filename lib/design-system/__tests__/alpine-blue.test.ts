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

describe("Alpine Blue white edition", () => {
  it.each([
    ["primary-nav-active-on-chrome", "--sce-color-nav-active", "--sce-app-chrome"],
    ["primary-cta-on-white-edition", "--sce-action-ink", "--sce-action-fill"],
    ["primary-cta-hover-on-white-edition", "--sce-action-ink", "--sce-action-hover"],
    ["dashboard-highlight-on-alpine", "--sce-stadium-highlight", "--sce-stadium"],
    ["dashboard-context-on-alpine", "--sce-stadium-context", "--sce-stadium"],
    ["metadata-on-dense-surface", "--muted", "--surface-3"],
  ])("keeps %s in sync with the rendered palette", (id, ink, surface) => {
    const foreground = colour(ink);
    const background = colour(surface);
    expect(SCE_DS2_06_CONTRAST_PAIRS.find(pair => pair.id === id)).toMatchObject({
      foreground, background,
    });
    expect(contrastRatio(foreground, background)).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps white labels readable on cobalt and orange limited to dark labels", () => {
    expect(contrastRatio("#ffffff", colour("--sce-primary"))).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(colour("--sce-action-ink"), colour("--sce-action-fill"))).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(colour("--sce-color-focus"), colour("--surface"))).toBeGreaterThanOrEqual(3);
  });
});
