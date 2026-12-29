import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CD_STRATEGY_AUTHORING_COPY } from "../product-copy";
import {
  formatStrategyPeriodSummary,
  hasPersistedClubStrategy,
} from "../club-strategy-presentation";

const ROOT = join(__dirname, "../../..");

function read(rel: string) {
  return readFileSync(join(ROOT, rel), "utf8");
}

describe("PKG-05 Strategie presentation", () => {
  it("uses club-facing page title and Sitzungen & Beschlüsse label", () => {
    expect(CD_STRATEGY_AUTHORING_COPY.pageTitle).toBe("Strategie");
    expect(CD_STRATEGY_AUTHORING_COPY.workspacePageDescription).toBe(
      "Gemeinsame Ausrichtung, Ziele und Fortschritt.",
    );
    expect(CD_STRATEGY_AUTHORING_COPY.meetingLinksHeading).toBe("Sitzungen & Beschlüsse");
    expect(CD_STRATEGY_AUTHORING_COPY.progressHint).toMatch(/Zielerreichung/);
    expect(CD_STRATEGY_AUTHORING_COPY.progressHint).toMatch(/Umsetzungsfortschritt/);
  });

  it("distinguishes persisted strategy from empty shell", () => {
    expect(hasPersistedClubStrategy({ id: null })).toBe(false);
    expect(hasPersistedClubStrategy({ id: "row-1" })).toBe(true);
  });

  it("formats period summary for read view", () => {
    expect(
      formatStrategyPeriodSummary({
        periodLabel: "Saison 2026/27",
        periodStartsAt: "2026-07-01T00:00:00.000Z",
        periodEndsAt: "2027-06-30T00:00:00.000Z",
      }),
    ).toMatch(/Saison 2026\/27/);
  });

  it("page shell titles Strategie and authoring panel supports read/edit", () => {
    const workspacePage = read("app/(admin)/vereinsleitung/strategie-und-ziele/page.tsx");
    expect(workspacePage).not.toContain("Strategische Übersicht");
    expect(workspacePage).toContain("connectedWorkspacePageMeta(connectedView)");
    expect(workspacePage).toContain("title={pageMeta.title}");
    expect(workspacePage).not.toContain("lokale Ansichten");

    const panel = read("components/admin/club-development/StrategyAuthoringPanel.tsx");
    expect(panel).toContain('data-testid="strategy-edit-toggle"');
    expect(panel).toContain("hasPersistedClubStrategy");
    expect(panel).toContain('data-testid="strategy-narrative-read"');
    expect(panel).toContain('data-testid="strategy-unsaved"');
    expect(panel).toContain("<StrategyDocumentReferencesSection compact");
    expect(panel).not.toContain("<StrategySupportingMaterialsCard");
    // The authoritative hierarchy and summary are now sibling detail sections,
    // not a second focus list nested inside the narrative editor.
    expect(panel).not.toContain("focusTargetOverviews.map");
    const detail = read("app/(admin)/vereinsleitung/club-entwicklung/page.tsx");
    expect(detail).toContain('<DetailSection title="Ziele">{hierarchy}</DetailSection>');
    expect(detail).toContain("<DevelopmentTree");
    expect(detail).toContain("<DevelopmentDetail system=");
    expect(detail).toContain("<DevelopmentSummaryFields strategy");
    expect(detail).toContain("availableMeetings={[]} availableDecisions={[]}");
    expect(detail).toContain("formatStrategyPeriodSummary(authoring)");
    expect(detail).toContain("StrategyStatus group={group}");
    expect(detail).toContain("goalBranches(strategies,targets)");
    expect(panel).not.toContain("StrategyOverviewPanel");
  });

  it("association and documents default to linked lists outside edit mode", () => {
    const assoc = read("components/admin/club-development/StrategyAssociationLinkEditor.tsx");
    expect(assoc).toContain("editing");
    const docs = read("components/admin/club-development/StrategyDocumentReferencesSection.tsx");
    expect(docs).toContain("manageLinks = canManage && editing");
  });

  it("overview panel keeps outcome and delivery progress distinct", () => {
    const overview = read("components/admin/club-development/StrategyOverviewPanel.tsx");
    expect(overview).toContain("CD_STRATEGY_PROGRESS_COPY.outcomeLabel");
    expect(overview).toContain("CD_STRATEGY_PROGRESS_COPY.deliveryLabel");
    expect(overview).not.toMatch(/Delivery/);
    expect(overview).toContain("StrategyProgressIndicator");
  });
});