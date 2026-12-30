// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { TaskDocumentReferencesSection } from "@/components/admin/aufgaben/TaskDocumentReferencesSection";
import StrategyDocumentReferencesSection from "../StrategyDocumentReferencesSection";
import type { WorkspaceVersionReferencePresentation } from "@/lib/workspace/reference/workspace-version-reference-presentation";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/app/(admin)/dashboard/aufgaben/actions", () => ({
  linkTaskDocumentAction: vi.fn(),
  listTaskDocumentVersionsForLinkAction: vi.fn(),
  searchTaskDocumentLinkCandidatesAction: vi.fn(),
  unlinkTaskDocumentReferenceAction: vi.fn(),
}));
vi.mock("@/components/admin/aufgaben/WorkspaceDocumentVersionReferencePicker", () => ({
  WorkspaceDocumentVersionReferencePicker: () => null,
}));
afterEach(cleanup);

const presentation: WorkspaceVersionReferencePresentation = {
  accessible: true, referenceId: "fixture-ref", documentId: "fixture-doc", versionId: "fixture-version",
  versionNumber: 2, documentTitle: "Privates Dokument", documentLifecycle: "ACTIVE",
  canonicalWorkspaceUrl: "/workspace/documents/fixture-doc?versionId=fixture-version",
};
const clean = { referenceId: "fixture-ref", linkedAt: "2026-12-29T00:00:00Z", presentation };
const blocked = { referenceId: "blocked", linkedAt: "2026-12-29T00:00:00Z",
  presentation: { accessible: false as const, referenceId: "blocked" } };
const kind = "SUPPORTING" as const;

it("task detail uses the parent-bound download and masks blocked references", () => {
  render(<TaskDocumentReferencesSection taskId="fixture-task" references={[clean, blocked]} canLink={false} />);
  const link = screen.getByRole("link", { name: "Datei herunterladen: Privates Dokument, Version 2" });
  expect(link).toHaveAttribute("href", "/api/tasks/fixture-task/document-references?reference=fixture-ref");
  expect(link).toHaveClass("min-h-11");
  expect(screen.getByText("Dokument nicht verfügbar")).toBeVisible();
  expect(screen.getAllByRole("link")).toHaveLength(1);
  expect(screen.queryByRole("button", { name: "Verknüpfung entfernen" })).toBeNull();
});

it("strategy detail uses the same guarded download and makes missing parent noninteractive", () => {
  const references = [{ ...clean, kind }, { ...blocked, kind }];
  const view = render(<StrategyDocumentReferencesSection clubStrategyId="fixture-strategy" references={references} canManage={false} />);
  const link = screen.getByRole("link", { name: "Datei herunterladen: Privates Dokument, Version 2" });
  expect(link).toHaveAttribute("href", "/api/club-development/club-strategy/document-references?mode=download&clubStrategyId=fixture-strategy&referenceId=fixture-ref");
  expect(link).toHaveClass("min-h-11");
  expect(screen.getByText("Dokument nicht verfügbar")).toBeVisible();
  expect(screen.getAllByRole("link")).toHaveLength(1);
  view.rerender(<StrategyDocumentReferencesSection clubStrategyId={null} references={references} canManage={false} />);
  expect(screen.queryByRole("link")).toBeNull();
});
