/**
 * SCE-NAVBAR-UPGRADE-01-R10 — tenant-first brand hierarchy + season row + L1 state
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { getNavDestinationSceIconName } from "@/lib/nav/nav-destination-sce-icons";

function readRelative(relativePath: string): string {
  return readFileSync(join(process.cwd(), relativePath), "utf8");
}

describe("SCE-NAVBAR-UPGRADE-01-R10 tenant-first navigation shell", () => {
  it("places tenant identity on Row 1 and removes permanent Row 2 platform wordmark (DS2-05B-R2)", () => {
    const shell = readRelative("components/admin/layout/AppShellNavigation.tsx");
    const primaryBlock = shell.match(/variant="primary"[\s\S]*?utilities=\{/)?.[0];
    expect(primaryBlock).toBeTruthy();
    expect(primaryBlock).toContain("tenantContextRail");
    expect(primaryBlock).not.toContain("ScePlatformBrandRail");
    expect(shell).not.toMatch(
      /SceTenantContextRow[\s\S]*ScePlatformBrandRail[\s\S]*sce-global-platform-brand-rail--row2/,
    );

    const drawer = readRelative("components/admin/layout/GlobalNavDrawer.tsx");
    expect(drawer).toContain("global-nav-drawer-platform-footer");
  });

  it("carries the URL season without an unused active-season read in the shared layout", () => {
    const utilities = readRelative("components/sce/navigation/SceGlobalUtilities.tsx");
    expect(utilities).not.toContain("SceGlobalSeasonSwitcher");

    const shell = readRelative("components/admin/layout/AppShellNavigation.tsx");
    expect(shell).not.toContain("SceRow2SeasonContext");
    expect(shell).toContain('searchParams.get("season")');
    expect(shell).toContain("buildNavigationHref(baseHref, selectedSeason)");
    const layout = readRelative("app/(admin)/layout.tsx");
    expect(layout).not.toContain("getActiveSeasonForTenant");
    expect(layout).not.toMatch(/activeSeason(Label|Key)=/);
  });

  it("integrates domain panel beneath the header (R4 Cham layout)", () => {
    const panel = readRelative("components/sce/navigation/SceDomainNavigationPanel.tsx");
    expect(panel).toContain("sce-domain-nav-panel--integrated");
    expect(panel).not.toContain("computePanelGeometry");
  });

  it("maps Vereinsprogramm to a canonical monochrome planning icon", () => {
    expect(getNavDestinationSceIconName("vereinsprogramm")).toBe("calendar");
    expect(getNavDestinationSceIconName("wochenplanner")).toBe("week-planner");
    const planningGlyphs = readRelative(
      "components/design-system/icons/glyphs/planning/index.tsx",
    );
    const calendarBlock =
      planningGlyphs.match(/export function CalendarGlyph[\s\S]*?^}/m)?.[0] ?? "";
    expect(calendarBlock).toContain("monochrome");
    expect(calendarBlock).not.toContain("--sce-icon-accent");
  });

  it("documents tenant-first hierarchy and single strong L1 selection in design system", () => {
    const design = readRelative("docs/design/SCE-DESIGN-SYSTEM.md");
    expect(design).toContain("One strong L1 selection maximum");
    expect(design).toContain("Route-active and panel-open are separate states");
    expect(design).toContain("Row 2 — Platform + season");
    expect(design).toContain("Navigation identity rails **never** determine page content alignment");
  });

  it("uses localized season label prefix via AppShell.seasonLabel", () => {
    const de = JSON.parse(readRelative("messages/de.json")) as {
      AppShell: { seasonLabel: string };
    };
    expect(de.AppShell.seasonLabel).toBe("Saison");
  });
});
