/**
 * SCE-CD-04R4 — Vereinsentwicklung readability, navigation clarity and task workspace labels.
 */

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  buildNavigationDomainsFromSections,
  NAVIGATION_DOMAIN_DEFINITIONS,
} from "@/lib/nav/app-navigation-domains";
import {
  resolveDomainPanelRightColumnEntries,
  resolveDomainSecondaryNavItems,
} from "@/lib/nav/app-navigation-model";
import { getVisibleNavSections } from "@/lib/nav/nav-config";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import {
  CD_NAV_COPY,
  CD_OVERVIEW_SHORTCUT_COPY,
  CD_SPRINT_WORKSPACE_COPY,
  CD_TASK_WORKSPACE_COPY,
} from "@/lib/club-development/product-copy";
import { formatTaskPriorityLabel } from "@/lib/tasks/management-labels";
import { taskWorkspaceContextSectionLabel } from "@/lib/tasks/task-workspace-context-section-labels";
import { TaskContextType } from "@prisma/client";

const ROOT = join(__dirname, "../../..");

function read(rel: string) {
  return readFileSync(join(ROOT, rel), "utf8");
}

const STRATEGIC_WITH_VL = [
  ...Object.values(PERMISSIONS),
] as const;

function clubDomainWithVereinsentwicklung() {
  const sections = getVisibleNavSections([...STRATEGIC_WITH_VL], "club", {
    vereinsleitungWorkspace: true,
  });
  const domains = buildNavigationDomainsFromSections(
    sections,
    NAVIGATION_DOMAIN_DEFINITIONS,
  );
  return domains.find((d) => d.id === "club") ?? null;
}

describe("SCE-CD-04R5 PKG-01 navigation copy", () => {
  it("documents overview shortcuts without claiming Strategiekonzeption completion", () => {
    expect(CD_NAV_COPY.strategyOverview).toBe("Strategie");
    expect(CD_OVERVIEW_SHORTCUT_COPY.strategyDescription).toMatch(/Ausrichtung, Ziele, Kennzahlen/);
    expect(read("components/admin/club-development/ClubDevelopmentOverview.tsx")).toContain(
      "<VereinsentwicklungUebersichtRecordSections",
    );
    expect(read("components/admin/club-development/VereinsentwicklungUebersichtRecordSections.tsx")).toContain(
      'buildStrategieUndZieleHref("strategie", detailParams)',
    );
    expect(read("app/(admin)/vereinsleitung/strategie/page.tsx")).toContain("redirect(");
    expect(read("components/admin/club-development/StrategyOverviewPanel.tsx")).toContain(
      "buildVorhabenUndUmsetzungHref",
    );
    expect(read("app/(admin)/vereinsleitung/vorhaben/page.tsx")).toContain("legacyVorhabenRedirect");
    expect(read("app/(admin)/vereinsleitung/vorhaben-und-umsetzung/page.tsx")).toContain(
      "VorhabenUndUmsetzungWorkspaceClient",
    );
  });
});

describe("SCE-CD-04R4 mega-menu destination clarity", () => {
  it("uses a single direct Vereinsentwicklung destination without legacy L3 duplication", () => {
    const club = clubDomainWithVereinsentwicklung();
    expect(club).toBeTruthy();
    const items = resolveDomainSecondaryNavItems(club!);
    const hub = items.filter((item) => item.headerGroupId === "vereinsentwicklung");
    expect(hub).toHaveLength(1);
    expect(hub[0].href).toBe("/vereinsleitung/club-entwicklung");
    const l3 = resolveDomainPanelRightColumnEntries(club!, hub[0]);
    expect(l3).toEqual([
      { key: "club-entwicklung", label: "Vereinsentwicklung", href: "/vereinsleitung/club-entwicklung" },
      { key: "club-entwicklung-sitzungen", label: "Sitzungen", href: "/vereinsleitung/meetings" },
    ]);
    expect(new Set(l3.map((entry) => entry.href)).size).toBe(l3.length);
  });

  it("keeps a single Organisation destination matching its direct Verein link", () => {
    const club = clubDomainWithVereinsentwicklung();
    const organisation = resolveDomainSecondaryNavItems(club!).find((i) => i.label === "Organisation");
    expect(organisation).toMatchObject({
      key: "organisation",
      href: "/dashboard/org-units",
    });
    expect(resolveDomainPanelRightColumnEntries(club!, organisation!)).toEqual([
      { key: "organisation", href: "/dashboard/org-units", label: "Organisationseinheiten" },
    ]);
  });

  it("styles L3 destination links with interface typography", () => {
    const css = read("app/(admin)/global-app-navigation.css");
    expect(css).toMatch(/\.sce-domain-nav-panel-l3-link[\s\S]*font-family: var\(--font-sans\)/);
    expect(css).toMatch(/\.sce-domain-nav-panel-l3-link[\s\S]*text-transform: none/);
    expect(css).toMatch(/\.sce-domain-nav-panel-section-title[\s\S]*font-family: var\(--font-display\)/);
  });
});

describe("SCE-CD-04R4 sprint workspace and priority presentation", () => {
  it("shortens contextual sprint workspace copy", () => {
    expect(CD_SPRINT_WORKSPACE_COPY.startPhase).toBe("Phase starten");
    expect(CD_SPRINT_WORKSPACE_COPY.removeFromPhase).toBe("Aus Phase entfernen");
    expect(CD_SPRINT_WORKSPACE_COPY.tasksInPhase).toBe("Aufgaben");
  });

  it("localises raw priority enums for planning rows", () => {
    expect(formatTaskPriorityLabel("NORMAL")).toBe("Normal");
    expect(read("lib/club-development/sprints/sprint-planning-memberships.ts")).toContain(
      "formatTaskPriorityLabel",
    );
  });

  it("centralises sprint title on page chrome (phase summary omits duplicate title)", () => {
    const header = read("components/admin/club-development/DevelopmentSprintWorkspaceHeader.tsx");
    expect(header).not.toMatch(/<h1[^>]*>\{title\}/);
    expect(header).toContain("sprint-phase-summary");
    expect(read("app/(admin)/vereinsleitung/sprints/[slug]/page.tsx")).toContain("title={sprint.title}");
    expect(read("components/admin/club-development/DevelopmentSprintBoard.tsx")).not.toContain("sprintTitle");
  });
});

describe("SCE-CD-04R4 dedicated task page", () => {
  it("uses one editable priority control without redundant adjacent label", () => {
    const field = read("components/admin/aufgaben/TaskPriorityField.tsx");
    expect(field).toContain("showAdjacentIcon");
    expect(field).toMatch(/showAdjacentIcon \? <TaskPriorityIconLabel/);
  });

  it("uses contextual section labels and assigned phase copy", () => {
    expect(taskWorkspaceContextSectionLabel(TaskContextType.INITIATIVE)).toBe("Übergeordnete Aufgabe");
    expect(CD_TASK_WORKSPACE_COPY.assignedImplementationPhase).toBe("Zugeordnete Umsetzungsphase");
    expect(read("components/admin/aufgaben/TaskWorkspaceAssociationsSection.tsx")).toContain(
      "CD_SPRINT_STATUS_LABELS",
    );
    expect(read("components/admin/aufgaben/TaskWorkspace.tsx")).toContain("CD_TASK_WORKSPACE_COPY.dueAt");
    expect(read("components/admin/aufgaben/TaskReminderFields.tsx")).toContain("Fällig am");
    expect(read("components/admin/aufgaben/TaskReminderFields.tsx")).not.toMatch(/>Deadline</);
  });

  it("preserves safe returnTo navigation contract", () => {
    expect(read("lib/tasks/task-navigation.ts")).toContain("returnTo");
    expect(read("components/admin/club-development/SprintTaskTitleLink.tsx")).toContain("returnTo");
  });

  it("shows one linked context title without repeating it in the open affordance", () => {
    const workspace = read("components/admin/aufgaben/TaskWorkspace.tsx");
    expect(workspace).toContain('aria-label={sectionLabel+" · "+(context.title ?? context.typeLabel)+" öffnen"}');
    expect(workspace).not.toMatch(/\{context\.title \?\? context\.typeLabel\} öffnen →/);
  });

  it("uses Anbieter-Zuordnung for provider mapping navigation", () => {
    expect(read("lib/nav/nav-config.ts")).toContain('label: "Anbieter-Zuordnung"');
    expect(read("lib/nav/nav-config.ts")).not.toContain("Anbieter-Mapping");
  });
});