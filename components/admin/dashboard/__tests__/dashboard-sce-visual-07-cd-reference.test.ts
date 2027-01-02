import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (relativePath: string) =>
  readFileSync(join(process.cwd(), relativePath), "utf8");

describe("SCE-VISUAL-07 — /dashboard ClubDevelopmentOverview reference", () => {
  it("uses shared workspace section shell on personal dashboard surfaces", () => {
    const workspace = read("components/ui/dashboard/PersonalDashboardWorkspace.tsx");
    const quickAccess = read("components/ui/dashboard/PersonalQuickAccess.tsx");

    expect(workspace).toContain("SceWorkspaceSectionShell");
    expect(workspace).toContain('data-sce-dashboard-layout="cd-reference"');
    expect(workspace).not.toContain("DashboardCockpitCard");
    expect(workspace).not.toContain("DashboardCockpitGrid");
    expect(quickAccess).toContain("SceWorkspaceSectionShell");
    expect(quickAccess).toContain('title={t("title")}');
  });

  it("pairs agenda with tasks and priorities with shortcuts", () => {
    const center = read("components/admin/dashboard/ClubDashboardCommandCenter.tsx");
    expect(center).toContain('data-sce-dashboard-layout="personal-day"');
    // Primary loaders resolve concurrently; the fourth slot constructs its
    // own Suspense boundary. Verify the real trace locations and column order.
    const concurrent = center.match(/const \[programme, tasks, attention, quickAccess\] = await Promise\.all\(\[([\s\S]*?)\]\);/);
    expect(concurrent).not.toBeNull();
    expect([...concurrent![1].matchAll(/runWithSceHotfixLogin01Trace\("([^"]+)", \(\) => (\w+)\(props\)\)/g)].map(([, step, loader]) => [step, loader])).toEqual([
      ["workspace-programme", "loadClubDashboardProgrammeSectionAsyncNode"],
      ["workspace-tasks", "loadClubDashboardTasksSectionAsyncNode"],
      ["workspace-attention", "loadClubDashboardAttentionSectionAsyncNode"],
      ["workspace-quickaccess", "loadClubDashboardQuickAccessSectionAsyncNode"],
    ]);
    expect(concurrent![1]).toContain("loadClubDashboardQuickAccessSectionAsyncNode(props)");
    const shortcuts = read("components/admin/dashboard/sections/ClubDashboardQuickAccessSectionAsync.tsx");
    expect(shortcuts).toContain('<Suspense fallback={<PersonalDashboardSectionPendingFallback mode="quick-access" />}');
    expect(shortcuts).toContain('<DashboardShortcuts {...props} />');
    expect(shortcuts).toContain('runWithSceHotfixLogin01Trace("quickaccess-content", () => loadShortcutContent(props))');
    const columns = [...center.matchAll(/<div className="contents [^"]+">\s*<div className="([^"]+)">\s*\{(\w+)\}\s*<\/div>\s*<div className="([^"]+)">\s*\{(\w+)\}\s*<\/div>\s*<\/div>/g)];
    expect(columns.map(([, firstClass, first, secondClass, second]) => ({ first, second, firstOrder: firstClass.match(/\border-\d\b/)?.[0], secondOrder: secondClass.match(/\border-\d\b/)?.[0] }))).toEqual([
      { first: "programme", second: "tasks", firstOrder: "order-2", secondOrder: "order-3" },
      { first: "attention", second: "quickAccess", firstOrder: "order-1", secondOrder: "order-4" },
    ]);
  });

  it("uses dashboard page width on /dashboard", () => {
    const page = read("app/(admin)/(personal-dashboard)/dashboard/page.tsx");
    const view = read("components/admin/dashboard/ClubDashboardView.tsx");
    expect(page).toContain("<PageShell fullWidth>");
    expect(page).not.toContain('widthMode="dashboard"');
    expect(view).toContain('data-sce-page-width="dashboard"');
  });

  it("surfaces welcome intro copy without hero photograph", () => {
    const view = read("components/admin/dashboard/ClubDashboardView.tsx");
    const greeting = read("components/ui/dashboard/PersonalDashboardCockpitGreeting.tsx");
    expect(view).toContain('getTranslations("PersonalDashboard.welcome")');
    expect(view).toContain("introLine={introLine}");
    expect(greeting).toContain("introLine");
    expect(view).not.toContain("PersonalIdentityHeader");
  });

  it("keeps permission-aware data loading and task gating", () => {
    const commandCenter = read("components/admin/dashboard/ClubDashboardCommandCenter.tsx");
    expect(commandCenter).toContain("ClubDashboardTasksSectionAsync");
    const attentionSection = read(
      "components/admin/dashboard/sections/ClubDashboardAttentionSectionAsync.tsx",
    );
    expect(attentionSection).toContain("embeddedInSectionShell");
    expect(attentionSection).toContain("viewAllHref");
  });

  it("uses SCE record rows for embedded task preview", () => {
    const tasks = read("components/ui/dashboard/PersonalTasksPreview.tsx");
    expect(tasks).toContain("SCE_WORKSPACE_RECORD_ROW_CLASS");
    expect(tasks).toContain("SceWorkspaceEmptyState");
  });

  it("exposes generalized workspace surface tokens without forking Vereinsentwicklung styles", () => {
    const styles = read("lib/sce/sce-workspace-surface-styles.ts");
    expect(styles).toContain("sce-club-development-surface-styles");
    expect(styles).toContain("SCE_WORKSPACE_RECORD_ROW_CLASS");
  });
});