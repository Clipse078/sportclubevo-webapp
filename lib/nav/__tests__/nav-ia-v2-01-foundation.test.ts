/**
 * SCE-NAV-IA-V2-01 — architecture foundation audit tests (spec baseline).
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PERMISSIONS, type PermissionKey } from "@/lib/permissions/permissions";
import {
  buildCurrentInventoryForPermissions,
  buildTargetMatrixFromInventory,
  computeCompletenessBaseline,
} from "@/lib/nav/nav-ia-v2/build-current-inventory";
import {
  buildOrganisationMigrationRecords,
  CLUB_TARGET_L2_GROUPS,
  PUBLISHING_TARGET_L2_GROUPS,
  ROUTES_REQUIRING_CHANGE,
  TARGET_L1_SCE_ICONS,
} from "@/lib/nav/nav-ia-v2/target-ia-matrix";
import { NAV_IA_V2_DEPTH_CONTRACT } from "@/lib/nav/nav-ia-v2/contracts";
import {
  isExcludedAuthenticatedRoute,
  scanAuthenticatedStaticRoutes,
  summarizeUnregisteredRoutes,
} from "@/lib/nav/nav-ia-v2/scan-authenticated-routes";

const CLUB_ADMIN_KEYS = Object.values(PERMISSIONS) as PermissionKey[];

describe("SCE-NAV-IA-V2-01 foundation", () => {
  it("recalculates club-admin navigation completeness baseline on STAGE", () => {
    const baseline = computeCompletenessBaseline(CLUB_ADMIN_KEYS, "club");
    expect(baseline.visibleDestinations).toBe(61);
    expect(baseline.reachableDestinations).toBe(61);
    expect(baseline.orphanedDestinations).toEqual([]);
    expect(baseline.duplicateDestinations.length).toBeGreaterThan(0);
  });

  it("maps every club-admin visible destination exactly once in the target matrix", () => {
    const inventory = buildCurrentInventoryForPermissions(CLUB_ADMIN_KEYS, "club");
    const matrix = buildTargetMatrixFromInventory(inventory);
    expect(matrix).toHaveLength(inventory.length);
    const keys = matrix.map((row) => row.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(matrix.every((row) => row.routePreserved)).toBe(true);
  });

  it("closes organisation → club migration with REVIEW = 0", () => {
    const inventory = buildCurrentInventoryForPermissions(CLUB_ADMIN_KEYS, "club");
    const migration = buildOrganisationMigrationRecords(inventory);
    expect(migration.length).toBeGreaterThanOrEqual(8);
    const review = migration.filter((row) => row.disposition === "REVIEW");
    expect(review).toEqual([]);
    const toClub = migration.filter((row) => row.disposition === "MOVE_TO_CLUB");
    expect(toClub.length).toBe(migration.length);
  });

  it("defines publishing L2 groups as publication channels (R5.4)", () => {
    const grouped = new Set<string>(PUBLISHING_TARGET_L2_GROUPS.flatMap((g) => [...g.keys]));
    for (const key of ["website", "infoboard", "mobile-app", "website-media"]) {
      expect(grouped.has(key)).toBe(true);
    }
    expect(PUBLISHING_TARGET_L2_GROUPS.some((group) => group.id === "inhalte")).toBe(false);
  });

  it("uses existing SCE V2 publish master for Publishing L1 icon", () => {
    expect(TARGET_L1_SCE_ICONS.publishing).toBe("publish");
  });

  it("keeps routes stable (no mandatory URL changes)", () => {
    expect(ROUTES_REQUIRING_CHANGE).toEqual([]);
  });

  it("exports machine-readable target IA matrix JSON artifact", () => {
    const inventory = buildCurrentInventoryForPermissions(CLUB_ADMIN_KEYS, "club");
    const matrix = buildTargetMatrixFromInventory(inventory);
    const payload = {
      programme: "SCE-NAV-IA-V2-01",
      generatedFrom: "lib/nav/nav-config.ts",
      clubAdminPermissionCount: CLUB_ADMIN_KEYS.length,
      destinations: matrix,
      publishingL2: PUBLISHING_TARGET_L2_GROUPS,
      clubL2: CLUB_TARGET_L2_GROUPS,
      depthContract: NAV_IA_V2_DEPTH_CONTRACT,
    };
    const outPath = join(process.cwd(), "docs/navigation/SCE-NAV-IA-V2-01-target-ia-matrix.json");
    writeFileSync(outPath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
    expect(matrix).toHaveLength(61);
    expect(matrix.map((row) => row.key)).toEqual(
      expect.arrayContaining(["anliegen-meldungen", "tenant-documentation", "datenschutz"]),
    );
  });

  it("distinguishes the tenant redirect from the club management page", () => {
    expect(isExcludedAuthenticatedRoute("/anliegen")).toBe(true);
    expect(isExcludedAuthenticatedRoute("/dashboard/anliegen-meldungen")).toBe(false);
    expect(isExcludedAuthenticatedRoute("/anliegen/new")).toBe(false);
  });

  it("normalizes nested App Router groups without hiding unregistered pages", () => {
    const root = mkdtempSync(join(tmpdir(), "sce-nav-ia-groups-"));
    try {
      for (const relativeDir of [
        "(personal)/dashboard",
        "(finance)/(budget)/dashboard/finance/budget",
        "(new-module)/unregistered",
        "ordinary",
      ]) {
        const dir = join(root, relativeDir);
        mkdirSync(dir, { recursive: true });
        writeFileSync(join(dir, "page.tsx"), "export default function Page() { return null; }");
      }
      const routes = scanAuthenticatedStaticRoutes(root);
      expect(routes).toEqual(["/dashboard", "/dashboard/finance/budget", "/ordinary", "/unregistered"]);
      expect(summarizeUnregisteredRoutes(routes, ["/dashboard", "/ordinary"])).toEqual(["/unregistered"]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
    // The actual relocated authenticated pages remain represented by their exact URLs.
    const actual = scanAuthenticatedStaticRoutes();
    expect(actual).toEqual(expect.arrayContaining(["/dashboard", "/dashboard/finance/budget", "/dashboard/workspace"]));
    expect(actual).not.toContain("/(personal-dashboard)/dashboard");
    expect(actual).not.toContain("/(finance-budget)/dashboard/finance/budget");
    expect(actual).not.toContain("/(workspace-index)/dashboard/workspace");
  });

  it("has no unexpected unregistered authenticated static routes after exclusions", () => {
    const baseline = computeCompletenessBaseline(CLUB_ADMIN_KEYS, "club");
    expect(baseline.unregisteredAuthenticatedRoutes).toEqual([]);
  });
});
