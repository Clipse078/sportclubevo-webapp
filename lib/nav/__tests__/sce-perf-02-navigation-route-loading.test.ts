import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  SCE_DASHBOARD_SEGMENT_LOADING_MODULE,
  SCE_ROUTE_MODULE_LOADING,
} from "@/lib/sce/route-module-loading";
import { buildAppNavigationModelForUser } from "@/lib/nav/app-navigation-model";
import { PERMISSIONS } from "@/lib/permissions/permissions";

const dashboardSegmentLoading = readFileSync(
  join(process.cwd(), "app/(admin)/dashboard/loading.tsx"),
  "utf8",
);

const personalDashboardLoading = readFileSync(
  join(process.cwd(), "components/admin/dashboard/PersonalDashboardRouteContent.tsx"),
  "utf8",
);

const adminLoading = readFileSync(
  join(process.cwd(), "app/(admin)/dashboard/admin/loading.tsx"),
  "utf8",
);

const websiteLoading = readFileSync(
  join(process.cwd(), "app/(admin)/dashboard/website/loading.tsx"),
  "utf8",
);

const moduleLoadingComponent = readFileSync(
  join(process.cwd(), "components/sce/route-loading/SceModuleRouteLoading.tsx"),
  "utf8",
);

const prefetchHook = readFileSync(
  join(process.cwd(), "lib/nav/use-permission-aware-route-prefetch.ts"),
  "utf8",
);

describe("SCE-PERF-02 navigation route loading", () => {
  it("uses neutral parent dashboard segment loading (no cockpit skeleton fallback)", () => {
    expect(SCE_DASHBOARD_SEGMENT_LOADING_MODULE).toBe("neutral");
    expect(dashboardSegmentLoading).toContain("SCE_DASHBOARD_SEGMENT_LOADING_MODULE");
    expect(dashboardSegmentLoading).not.toContain("ClubDashboardCommandCenterSkeleton");
  });

  it("keeps dashboard cockpit skeleton only on personal dashboard route group", () => {
    // The personal index keeps its exact fallback on a bounded explicit boundary.
    // An unconditional loading.tsx would stream a placeholder before fast reads settle.
    expect(existsSync(join(process.cwd(), "app/(admin)/(personal-dashboard)/dashboard/page.tsx"))).toBe(true);
    expect(existsSync(join(process.cwd(), "app/(admin)/dashboard/(personal-dashboard)/page.tsx"))).toBe(false);
    expect(existsSync(join(process.cwd(), "app/(admin)/layout.tsx"))).toBe(true);
    expect(existsSync(join(process.cwd(), "app/(admin)/(personal-dashboard)/dashboard/loading.tsx"))).toBe(false);
    expect(personalDashboardLoading).toContain('module="dashboard"');
    expect(personalDashboardLoading).toContain("renderInitialRoute");
    const boundedBoundary = readFileSync(join(process.cwd(), "components/sce/route-loading/InitialRouteContent.tsx"),"utf8");
    expect(boundedBoundary).toContain("resolveBeforeInitialRenderDeadline");
    expect(boundedBoundary).toContain("<Suspense fallback=");
    expect(moduleLoadingComponent).toContain("PersonalDashboardCommandCenterLoadingSurface");
    expect(moduleLoadingComponent).not.toContain("DashboardCockpitGrid");
    expect(adminLoading).toContain('module="admin"');
    expect(websiteLoading).toContain('module="publishing"');
    expect(adminLoading).not.toContain("ClubDashboardCommandCenterSkeleton");
    expect(websiteLoading).not.toContain("ClubDashboardCommandCenterSkeleton");
  });

  it("defines destination-specific loading copy for admin and publishing modules", () => {
    expect(SCE_ROUTE_MODULE_LOADING.admin.title).toMatch(/Admin/i);
    expect(SCE_ROUTE_MODULE_LOADING.publishing.title).toMatch(/Publizieren/i);
    expect(SCE_ROUTE_MODULE_LOADING.neutral.testId).toBe("sce-module-route-loading-neutral");
  });

  it("prefetch helper only walks permission-filtered navigation model", () => {
    expect(prefetchHook).toContain("model.domains.find(domain => domain.id === openId)");
    expect(prefetchHook).not.toContain("requestIdleCallback");
    expect(prefetchHook).toContain("router.prefetch");

    const clubAdminKeys = [
      PERMISSIONS.USERS_MANAGE_MEMBERSHIPS,
      PERMISSIONS.WEBSITE_MANAGE,
      PERMISSIONS.NEWS_MANAGE,
      PERMISSIONS.TRAININGS_VIEW,
    ] as const;

    const model = buildAppNavigationModelForUser([...clubAdminKeys], "club");
    const hrefs = model.domains.map((d) => d.defaultDestination.href);
    expect(hrefs).toContain("/dashboard/admin");
    expect(hrefs).toContain("/dashboard/website");
  });
});
