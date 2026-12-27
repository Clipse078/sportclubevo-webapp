/**
 * @vitest-environment jsdom
 */
import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import OrgUnitBuilderWorkspace from "@/components/admin/org/OrgUnitBuilderWorkspace";
import type { OrgUnitCanvasItem } from "@/components/admin/org/OrgUnitCanvasView";
import type { OrgUnitBuilderEnrichmentMap } from "@/lib/org/org-unit-builder-enrichment";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

function mockViewportGeometry() {
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get() {
      if (this.getAttribute?.("data-testid") === "org-unit-canvas-viewport") return 960;
      return 400;
    },
  });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", {
    configurable: true,
    get() {
      if (this.getAttribute?.("data-testid") === "org-unit-canvas-viewport") return 640;
      return 300;
    },
  });
}

function makeUnit(
  id: string,
  name: string,
  parentId: string | null,
  childCount = 0,
): OrgUnitCanvasItem {
  return {
    id,
    parentId,
    sortOrder: 0,
    key: id,
    name,
    type: "DIVISION",
    status: "ACTIVE",
    level: parentId ? 1 : 0,
    description: null,
    archivedAt: null,
    _count: { memberships: 0, children: childCount },
  };
}

const root = makeUnit("root", "Verein", null, 1);
const juniors = makeUnit("juniors", "Junioren", "root");
const enrichment: OrgUnitBuilderEnrichmentMap = {
  root: {
    primaryMemberships: [],
    teamCount: 0,
    staffCount: 0,
    membershipCount: 0,
    staffAssignments: [],
  },
  juniors: {
    primaryMemberships: [],
    teamCount: 0,
    staffCount: 0,
    membershipCount: 0,
    staffAssignments: [],
  },
};

describe("OrgUnit canvas search viewport loop regression", () => {
  beforeEach(() => {
    mockViewportGeometry();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("warns about invalid active paths without giving them child creation or roster shortcuts", () => {
    const orphan=makeUnit("orphan","Verwaiste Einheit","missing");
    const inactive={...makeUnit("inactive","Inaktive Einheit",null),status:"INACTIVE"};
    const inactiveChild=makeUnit("inactive-child","Unter inaktiver Einheit","inactive");
    const units=[root,juniors,orphan,inactive,inactiveChild];
    const parentOptions=[root,juniors].map(({id,name,key,type,level})=>({id,name,key,type,level}));
    render(<OrgUnitBuilderWorkspace tenantId="fixture" orgUnits={units} builderEnrichment={enrichment}
      archivedOrgUnits={[]} showArchived={false} canManage={true} parentOptions={parentOptions}
      rosterSeason="synthetic-season" rosterTeams={[
        {id:"valid",displayName:"Kader Gültig",orgUnits:[{orgUnitId:juniors.id,isPrimary:true,displayOrder:0}]},
        {id:"invalid",displayName:"Kader Verwaist",orgUnits:[{orgUnitId:orphan.id,isPrimary:true,displayOrder:0}]},
        {id:"inactive-team",displayName:"Kader Inaktiv",orgUnits:[{orgUnitId:inactiveChild.id,isPrimary:true,displayOrder:0}]},
      ]}/>);
    expect(screen.getByText(/2 Einheiten haben keine gültige aktive Hierarchie/)).toBeInTheDocument();
    expect(screen.getByRole("button",{name:"Untereinheit erstellen unter Verein"})).toBeInTheDocument();
    expect(screen.queryByRole("button",{name:"Untereinheit erstellen unter Verwaiste Einheit"})).not.toBeInTheDocument();
    expect(screen.queryByRole("button",{name:"Untereinheit erstellen unter Inaktive Einheit"})).not.toBeInTheDocument();
    const search=screen.getByRole("searchbox",{name:"Einheit oder Team suchen"});
    fireEvent.change(search,{target:{value:"Kader Gültig"}});
    expect(screen.getByRole("link",{name:"Kader · Kader Gültig"})).toHaveAttribute("href","/dashboard/org-units?view=kader&season=synthetic-season&team=valid");
    fireEvent.change(search,{target:{value:"Kader Verwaist"}});
    expect(screen.queryByRole("link",{name:"Kader · Kader Verwaist"})).not.toBeInTheDocument();
    fireEvent.change(search,{target:{value:"Kader Inaktiv"}});
    expect(screen.queryByRole("link",{name:"Kader · Kader Inaktiv"})).not.toBeInTheDocument();
  });

  it("moves focus across views without losing the active view before confirmation", () => {
    render(<OrgUnitBuilderWorkspace tenantId="tenant-loop-test" orgUnits={[root, juniors]}
      builderEnrichment={enrichment} archivedOrgUnits={[]} showArchived={false}
      canManage={false} parentOptions={[]} />);
    const tab = (name: string) => screen.getByRole("tab", { name });
    const hierarchy = tab("Hierarchie");
    hierarchy.focus();
    expect(hierarchy.tabIndex).toBe(0);
    expect(tab("Organigramm").tabIndex).toBe(-1);
    fireEvent.keyDown(hierarchy, { key: "ArrowLeft" });
    expect(tab("Liste")).toHaveFocus();
    expect(hierarchy).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(tab("Liste"), { key: "ArrowRight" });
    expect(hierarchy).toHaveFocus();
    fireEvent.keyDown(hierarchy, { key: "End" });
    expect(tab("Liste")).toHaveFocus();
    fireEvent.keyDown(tab("Liste"), { key: "Home" });
    expect(hierarchy).toHaveFocus();
    fireEvent.keyDown(hierarchy, { key: "ArrowRight" });
    const chart = tab("Organigramm");
    expect(chart).toHaveFocus();
    fireEvent.click(chart);
    expect(chart.tabIndex).toBe(0);
    expect(hierarchy.tabIndex).toBe(-1);
    const panel = screen.getByRole("tabpanel", { name: "Organigramm" });
    expect(panel.id).toBe(chart.getAttribute("aria-controls"));
    expect(document.querySelector('input[name="view"]')).toHaveValue("canvas");
  });

  it("does not exceed React update depth when searching after fit-all and with inspector open", async () => {
    const depthErrors: string[] = [];
    const origConsoleError = console.error;
    vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
      const msg = args.map(String).join(" ");
      if (msg.includes("Maximum update depth exceeded")) {
        depthErrors.push(msg);
      }
      origConsoleError(...args);
    });

    render(
      <OrgUnitBuilderWorkspace
        tenantId="tenant-loop-test"
        orgUnits={[root, juniors]}
        builderEnrichment={enrichment}
        archivedOrgUnits={[]}
        showArchived={false}
        canManage={true}
        parentOptions={[]}
      />,
    );
    expect(screen.getByRole("tab", { name: "Hierarchie", selected: true })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Organigramm" }));
    expect(screen.getByRole("tab", { name: "Organigramm", selected: true })).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("org-canvas-fit"));
    await act(async () => {});

    const search = screen.getByTestId("org-canvas-search") as HTMLInputElement;
    fireEvent.change(search, { target: { value: "jun" } });
    await act(async () => {});
    expect(screen.getByTestId("org-unit-node-juniors")).toHaveAttribute("aria-pressed", "true");

    fireEvent.change(search, { target: { value: "juni" } });
    await act(async () => {});
    fireEvent.change(search, { target: { value: "" } });
    await act(async () => {});
    fireEvent.change(search, { target: { value: "jun" } });
    await act(async () => {});

    expect(depthErrors).toEqual([]);
    expect(screen.getByTestId("org-unit-canvas-shell")).toBeInTheDocument();
  });
});