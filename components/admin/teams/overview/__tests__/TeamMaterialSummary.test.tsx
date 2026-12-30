import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import TeamMaterialSummary from "../TeamMaterialSummary";

describe("TeamMaterialSummary", () => {
  it("renders real issued quantities, overdue items, dates and selected-team link", () => {
    const html = renderToStaticMarkup(<TeamMaterialSummary teamId="alpha" material={{ ok: true, group: {
      id: "alpha", name: "F2", isActive: true, quantity: 3, late: 1, soon: 2, undated: 0,
      items: [{ id: "balls", title: "Trainingsball", category: "Sport", location: "Lager", sample: false,
        quantity: 3, late: 1, soon: 2, undated: 0, dates: [["2026-12-29", 1], ["2026-12-31", 2]] }],
    } }} />);
    expect(html).toContain("Trainingsball");
    expect(html).toContain("3 Stk.");
    expect(html).toContain("29.12.2026");
    expect(html).toContain("/dashboard/teams/alpha/material");
    expect(html).toContain("saisonübergreifend");
  });
  it("links the dedicated inventory view to canonical selected-team stock and paginates", () => {
    const items = Array.from({ length: 27 }, (_, i) => ({ id: "item-" + i, title: "Artikel " + i, category: "", location: "", sample: false, quantity: 1, late: 0, soon: 0, undated: 1, dates: [["", 1]] as [string, number][] }));
    const html = renderToStaticMarkup(<TeamMaterialSummary teamId="alpha" detail page={2} material={{ ok: true, group: {
      id: "alpha", name: "F2", isActive: true, quantity: 27, late: 0, soon: 0, undated: 27, items,
    } }} />);
    expect(html).toContain("sicht=teams&amp;team=alpha&amp;item=item-25#ausleihen");
    expect(html).toContain("26–27 von 27");
    expect(html).not.toContain("item=item-0");
    expect(html).toContain("/dashboard/teams/alpha/material?seite=1");
    expect(html).not.toContain("?seite=3");
  });
  it("distinguishes unavailable data from a legitimate empty result", () => {
    const unavailable = renderToStaticMarkup(<TeamMaterialSummary teamId="alpha" material={{ ok: false }} />);
    const empty = renderToStaticMarkup(<TeamMaterialSummary teamId="alpha" material={{ ok: true, group: null }} />);
    expect(unavailable).toContain("aktuell nicht verfügbar");
    expect(unavailable).not.toContain("kein Material");
    expect(empty).toContain("kein Material");
  });
});
