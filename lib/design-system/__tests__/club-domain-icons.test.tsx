// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import DevelopmentSprintList from "@/components/admin/club-development/DevelopmentSprintList";

it("uses the approved domain master for process, owner and initiative contexts", () => {
  for (const [path, name] of [
    ["app/(admin)/vereinsleitung/prozesse/page.tsx", "workflow"],
    ["app/(admin)/vereinsleitung/prozesse/[slug]/page.tsx", "people"],
    ["app/(admin)/vereinsleitung/vorhaben-und-umsetzung/page.tsx", "initiative"],
  ]) {
    expect(readFileSync(path, "utf8")).toContain(`<ProductDomainSceIcon name="${name}"`);
  }
});

it("renders the approved planning icon and status tokens without losing links", () => {
  const markup = renderToStaticMarkup(<DevelopmentSprintList sprints={[
    { id: "1", slug: "phase-1", title: "Phase 1", status: "PLANNED", owner: null, goal: null, startsAt: null, endsAt: null },
    { id: "2", slug: "phase-2", title: "Phase 2", status: "ACTIVE", owner: null, goal: null, startsAt: null, endsAt: null },
    { id: "3", slug: "phase-3", title: "Phase 3", status: "COMPLETED", owner: null, goal: null, startsAt: null, endsAt: null },
  ]} />);
  expect(markup).toContain('data-sce-product-domain-icon="planning"');
  expect(markup).not.toContain("data-sce-icon-missing");
  for (const [tone, label] of [["open", "Geplant"], ["success", "Aktiv"], ["success", "Abgeschlossen"]]) {
    expect(markup).toMatch(new RegExp(`data-sce-status-tone="${tone}"[^>]*>${label}</span>`));
  }
  expect(markup).toContain("/vereinsleitung/sprints/phase-1/board");
  expect(markup).not.toContain("/vereinsleitung/sprints/phase-1/rueckblick");
  expect(markup).toContain("/vereinsleitung/sprints/phase-2/rueckblick");
  expect(markup).toContain("/vereinsleitung/sprints/phase-3/rueckblick");
});
