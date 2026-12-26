/**
 * @vitest-environment jsdom
 *
 * SCE-DESIGN-04C — Nav icon registry coverage tests
 */

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, it, expect } from "vitest";
import { NAV_ICON_KEYS } from "@/lib/motion/nav-icon-keys";
import {
  COPPER_FLOW_ICON_KEYS,
  getAllSidebarNavIconKeys,
  getAllSidebarNavLabels,
  getNavIconKey,
} from "@/lib/motion/nav-icon-registry";
import { NAV_ICON_COMPONENTS } from "@/components/ui/motion/nav-icons";

describe("nav-icon-registry (SCE-DESIGN-04C)", () => {
  it("maps every sidebar nav label to a registered icon key", () => {
    const labels = getAllSidebarNavLabels();
    expect(labels.length).toBeGreaterThan(0);

    for (const label of labels) {
      expect(() => getNavIconKey(label)).not.toThrow();
    }
  });

  it("has a bespoke icon component for every registry key", () => {
    for (const key of NAV_ICON_KEYS) {
      expect(NAV_ICON_COMPONENTS[key]).toBeDefined();
      expect(typeof NAV_ICON_COMPONENTS[key]).toBe("function");
    }
  });

  it("covers all sidebar labels without duplicates missing from NAV_ICON_KEYS usage", () => {
    const iconKeys = new Set(getAllSidebarNavIconKeys());
    expect(iconKeys.size).toBe(getAllSidebarNavLabels().length);

    for (const key of iconKeys) {
      expect(NAV_ICON_KEYS).toContain(key);
    }
  });

  it.each([
    "Vereinsprogramm", "Mobile App", "Anliegen & Meldungen", "Dokumentation",
    "Kommunikation Übersicht", "Mitteilungen", "Kampagnen", "Datenschutzerklärungen",
  ])("renders approved vector artwork for %s in compact navigation", (label) => {
    const key = getNavIconKey(label);
    const html = renderToStaticMarkup(createElement(NAV_ICON_COMPONENTS[key], { size: "child" }));
    expect(html).toContain(`data-nav-icon="${key}"`);
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain("sce-glint");
    expect(html).not.toContain("data-sce-icon-missing");
  });

  it("maps Personen & Zugänge to the benutzer animated icon", () => {
    expect(getNavIconKey("Personen & Zugänge")).toBe("benutzer");
  });

  it("maps Commercial billing nav labels to dedicated animated icons", () => {
    expect(getNavIconKey("Commercial")).toBe("commercial");
    expect(getNavIconKey("Commercial Billing Übersicht")).toBe("commercial-billing-uebersicht");
    expect(getNavIconKey("Commercial Billing Rechnungen")).toBe("commercial-billing-rechnungen");
  });

  it.each(["toString", "__proto__", "constructor"])("rejects inherited keys such as %s", (label) => {
    expect(() => getNavIconKey(label)).toThrow("Missing animated icon");
  });

  it("throws for genuinely unknown sidebar labels", () => {
    expect(() => getNavIconKey("Not A Real Nav Item")).toThrow(
      '[nav-icon-registry] Missing animated icon for sidebar label: "Not A Real Nav Item"',
    );
  });

  it("defines copper-flow only for semantically appropriate icons", () => {
    expect(COPPER_FLOW_ICON_KEYS.has("website")).toBe(true);
    expect(COPPER_FLOW_ICON_KEYS.has("kommunikation")).toBe(true);
    expect(COPPER_FLOW_ICON_KEYS.has("zielgruppen")).toBe(false);
  });
});
