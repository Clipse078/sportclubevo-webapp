import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const clubDashboardSource = readFileSync(
  join(process.cwd(), "components/admin/dashboard/ClubDashboardView.tsx"),
  "utf8",
);

const clubDashboardDeferredSource = readFileSync(
  join(process.cwd(), "components/admin/dashboard/ClubDashboardCommandCenter.tsx"),
  "utf8",
);

const workspaceSource = readFileSync(
  join(process.cwd(), "components/ui/dashboard/PersonalDashboardWorkspace.tsx"),
  "utf8",
);

const greetingSource = readFileSync(
  join(process.cwd(), "components/ui/dashboard/PersonalDashboardCockpitGreeting.tsx"),
  "utf8",
);

const compactWelcomeSource = readFileSync(
  join(process.cwd(), "components/ui/dashboard/DashboardCompactWelcome.tsx"),
  "utf8",
);

const customizeSource = readFileSync(
  join(process.cwd(), "components/ui/dashboard/PersonalDashboardCustomizeDialog.tsx"),
  "utf8",
);

const identitySource = readFileSync(
  join(process.cwd(), "components/ui/dashboard/PersonalIdentityHeader.tsx"),
  "utf8",
);

describe("SCE-VISUAL-05 — personal dashboard cockpit", () => {
  it("removes personalized hero photograph from dashboard page composition", () => {
    expect(clubDashboardSource).not.toContain("PersonalIdentityHeader");
    expect(clubDashboardSource).not.toContain("backgroundImageUrl={identityBackgroundUrl}");
    expect(clubDashboardSource).toContain("PersonalDashboardCockpitGreeting");
  });

  it("keeps compact personalized greeting with tenant/date context", () => {
    expect(greetingSource).toContain("DashboardCompactWelcome");
    expect(greetingSource).toContain('data-testid="personal-dashboard-greeting"');
    expect(clubDashboardSource).toContain("formatTodayDate");
    expect(clubDashboardSource).toContain("ctx?.name");
  });

  it("does not inject a trailing exclamation mark into the compact greeting", () => {
    expect(compactWelcomeSource).not.toContain('after || "!"');
  });

  const section = (name: string) => readFileSync(
    join(process.cwd(), "components/admin/dashboard/sections/ClubDashboard" + name + "SectionAsync.tsx"),
    "utf8",
  );

  it("reveals the authorized primary sections together with independent shortcuts", () => {
    for (const name of ["Programme", "Tasks", "Attention", "QuickAccess"]) {
      expect(clubDashboardDeferredSource).toContain("loadClubDashboard" + name + "SectionAsyncNode(props)");
    }
    expect(clubDashboardDeferredSource.match(/<Suspense /g)).toHaveLength(1);
    expect(clubDashboardDeferredSource).toContain('mode="workspace"');
    expect(clubDashboardDeferredSource).toContain("sectionContext: toPersonalDashboardSectionContext(input)");
    expect(section("QuickAccess")).toContain('mode="quick-access"');
    expect(section("QuickAccess")).toContain("toPersonalDashboardSectionContext(props)");
  });

  it("wires the day selector to authorized programme groups", () => {
    expect(section("Programme")).toContain("loadPersonalDashboardProgrammeSectionOutcome(");
    expect(section("Programme")).toContain("groups={programme.groups}");
    expect(section("Programme")).toContain("<PersonalDayAgenda");
  });

  it("uses separate outcomes for attention and tasks", () => {
    expect(section("Attention")).toContain("items={attention.items}");
    expect(section("Tasks")).toContain("previewItems={outcome.data.preview}");
    expect(section("Tasks")).toContain("totalCount={outcome.data.count}");
  });

  it("resolves shortcuts with personal permissions", () => {
    expect(section("QuickAccess")).toContain("resolvePersonalQuickAccess({");
    expect(section("QuickAccess")).toContain("permissionKeys: props.permissionKeys");
  });

  it("omits dashboard customize trigger from greeting (DS2-05B-R4)", () => {
    expect(greetingSource).not.toContain("PersonalDashboardCustomizeDialog");
    expect(customizeSource).toContain('data-testid="personal-dashboard-customize-trigger"');
  });

  it("avoids hard-coded FCA/Michael runtime logic", () => {
    expect(clubDashboardSource).not.toMatch(/FC Allschwil|FCA|Michael/);
    expect(workspaceSource).not.toMatch(/FC Allschwil|FCA|Michael/);
  });

  it("does not alter legacy identity hero card on dashboard route", () => {
    expect(identitySource).toContain("backgroundImageUrl");
  });
});