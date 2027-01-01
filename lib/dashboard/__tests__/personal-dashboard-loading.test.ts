import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("Personal dashboard loading UX", () => {
  it("replaces four-panel cockpit fallback with CD-reference section skeleton", () => {
    const skeleton = read(
      "components/admin/dashboard/PersonalDashboardCommandCenterLoadingSurface.tsx",
    );
    const routeLoading = read("components/sce/route-loading/SceModuleRouteLoading.tsx");

    expect(skeleton).not.toContain("DashboardCockpitGrid");
    expect(skeleton).not.toContain("DashboardCockpitCard");
    expect(skeleton).toContain("SCE_WORKSPACE_SECTION_SHELL_CLASS");
    expect(skeleton).toContain("personal-dashboard-programme-tasks-grid-loading");
    expect(skeleton).toContain("@min-[52rem]:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]");
    for (const [order, section] of [[1, "attention"], [2, "programme"], [3, "tasks"], [4, "quick-access"]]) {
      const target = section === "programme" ? "ProgrammeSkeleton" : section === "quick-access" ? "QuickAccessSkeleton" : `testId="personal-dashboard-${section}-section-loading"`;
      const expected = new RegExp(`order-${order}[^>]*>[^>]*${target}`);
      expect(skeleton).toMatch(expected);
    }
    expect(routeLoading).toContain("PersonalDashboardCommandCenterLoadingSurface");
    expect(routeLoading).not.toContain("ClubDashboardCommandCenterSkeleton");
  });

  it("streams command center as one stable workspace", () => {
    const commandCenter = read("components/admin/dashboard/ClubDashboardCommandCenter.tsx");
    expect(commandCenter).toContain("ClubDashboardAttentionSectionAsync");
    expect(commandCenter).toContain("ClubDashboardProgrammeSectionAsync");
    expect(commandCenter).toContain("ClubDashboardTasksSectionAsync");
    expect(commandCenter).toContain('mode="workspace"');
    expect(commandCenter.match(/<Suspense /g)).toHaveLength(1);
    expect(commandCenter).toContain("Suspense");
    expect(commandCenter).toContain("const [programme, tasks, attention, quickAccess] = await Promise.all(");
    expect(commandCenter).toContain("<ResolvedClubDashboardWorkspace");
    expect(commandCenter).not.toMatch(/<ClubDashboard(?:Attention|Programme|Tasks|QuickAccess)SectionAsync/);
    expect(commandCenter).toContain("prepared.getReady()");
    expect(commandCenter).toContain("ready ? renderClubDashboardWorkspace(ready)");
    const view = read("components/admin/dashboard/ClubDashboardView.tsx");
    expect(view.indexOf("prepareClubDashboardWorkspace({")).toBeLessThan(view.indexOf("const [profile, tWelcome, resolvedActor, workspace]"));
    expect(view).toContain("preparedWorkspace={workspace ?? undefined}");
  });

  it("dedupes work-section fetch between attention and tasks", () => {
    const loaders = read("lib/dashboard/personal-dashboard-section-loaders.ts");
    expect(loaders).toContain("loadPersonalDashboardWorkSectionCached");
    expect(loaders).toContain("readPersonalDashboardCoreCached");
  });

  it("surfaces pending, slow, failure, and retry in the loading path", () => {
    const pending = read("components/admin/dashboard/PersonalDashboardSectionPendingFallback.tsx");
    const retry = read("components/admin/dashboard/PersonalDashboardSectionRetry.tsx");
    const status = read("lib/dashboard/personal-dashboard-section-status.ts");
    const commandCenter = read("components/admin/dashboard/ClubDashboardCommandCenter.tsx");

    expect(commandCenter).toContain("PersonalDashboardSectionPendingFallback");
    expect(pending).toContain("personal-dashboard-section-slow");
    expect(retry).toContain("router.refresh");
    expect(status).toContain('kind: "unavailable"');
    const outcomes = read("lib/dashboard/personal-dashboard-section-outcome.ts");
    expect(outcomes).toContain('kind: "failed"');
    expect(status).toContain("sharedReadModelCore");
  });
});