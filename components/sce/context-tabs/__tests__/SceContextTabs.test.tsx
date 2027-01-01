/**
 * @vitest-environment jsdom
 */

import "@testing-library/jest-dom/vitest";
import { readFileSync } from "node:fs";
import { act, render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { buildFinanceTabNavigationConfig } from "@/lib/finance/finance-tab-config";
import { usePathname, useSearchParams, useRouter } from "next/navigation";
import SceContextTabs from "../SceContextTabs";
import { buildActivityTabNavigationConfig } from "@/lib/activity-navigation/configs";
import { SceContextDirtyGuardProvider } from "@/lib/context-tabs/ContextDirtyNavigationContext";
import { SceContextTabProvider, SceLocalContextTabProvider } from "@/lib/context-tabs/use-context-detail-tab";
import { SCE_ACTIVITY_NAV_TABLIST_CLASS } from "@/lib/sce/workspace/sce-workspace-layout";

const push = vi.fn();

vi.mock("next/navigation", () => ({
  usePathname: vi.fn(() => "/dashboard/matchcenter/m1"),
  useSearchParams: vi.fn(() => new URLSearchParams("tab=uebersicht")),
  useRouter: vi.fn(() => ({ push })),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

function renderMatchNav(tab = "uebersicht", clientOnlyTabs = false) {
  vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams(`tab=${tab}`) as ReturnType<
    typeof useSearchParams
  >);

  const config = buildActivityTabNavigationConfig({
    kind: "MATCH",
    matchSquadAvailable: true,
  });

  config.clientOnlyTabs = clientOnlyTabs;
  return render(
    <SceContextDirtyGuardProvider>
      <SceContextTabProvider config={config}>
        <SceContextTabs config={config} testId="ctx-nav" idPrefix="activity-tab" />
      </SceContextTabProvider>
    </SceContextDirtyGuardProvider>,
  );
}

it("uses intent-only route links, without eager prefetch of visible context tabs", () => {
  const source = readFileSync("components/sce/context-tabs/SceContextTabs.tsx", "utf8");
  expect(source).toContain('import Link from "@/components/sce/navigation/IntentLink"');
  expect(source.match(/prefetch=\{config.clientOnlyTabs \? false : undefined\}/g)).toHaveLength(2);
});

describe("SCE-UI-ROLLOUT-01B — SceContextTabs", () => {
  it("preserves local composer state without reading the URL router", () => {
    const config = buildActivityTabNavigationConfig({kind:"MATCH", matchSquadAvailable:true});
    const first = config.defaultTab;
    render(<SceLocalContextTabProvider config={config}><SceContextTabs config={config} localNavigation /></SceLocalContextTabProvider>);
    const active = screen.getByRole("tab", {selected:true});
    expect(active).toHaveAttribute("id", `sce-context-tab-${first}`);
    const other = screen.getAllByRole("tab").find(tab => tab !== active)!;
    fireEvent.click(other);
    expect(other).toHaveAttribute("aria-selected","true");
    expect(usePathname).not.toHaveBeenCalled();
    expect(useSearchParams).not.toHaveBeenCalled();
    expect(useRouter).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it("renders a standalone URL-backed tab strip using its own provider", () => {
    vi.mocked(usePathname).mockReturnValue("/dashboard/matchcenter/m1");
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams("tab=uebersicht") as ReturnType<typeof useSearchParams>);
    const config=buildActivityTabNavigationConfig({kind:"MATCH",matchSquadAvailable:true});
    render(<SceContextTabs config={config} />);
    expect(screen.getByRole("tab",{name:"Übersicht"})).toHaveAttribute("aria-selected","true");
    const other=screen.getAllByRole("tab").find(tab=>tab.getAttribute("aria-selected")==="false")!;
    expect(other.getAttribute("href")).toContain("/dashboard/matchcenter/m1?tab=");
    expect(usePathname).toHaveBeenCalled();
  });


  it("fits permitted Finance routes around the current tab and removes Mehr when all fit", () => {
    let resize = () => {};
    vi.stubGlobal("ResizeObserver", class {
      constructor(callback: () => void) { resize = callback; }
      observe() {}
      disconnect() {}
    });
    vi.mocked(usePathname).mockReturnValue("/dashboard/finance/settings");
    try {
      const config = buildFinanceTabNavigationConfig({
        showInvoices: true, showSettings: true, showBudget: false, showActuals: false,
        showForecast: false, showCommitments: false, showStructure: false,
        labels: { overview: "Übersicht", structure: "Struktur", budget: "Budget", actuals: "Ist",
          forecast: "Prognose", commitments: "Ausgaben", settings: "Einstellungen", invoices: "Rechnungen" },
      });
      const { unmount } = render(
        <SceContextTabProvider config={config}><SceContextTabs config={config} /></SceContextTabProvider>,
      );
      const list = screen.getByRole("tablist");
      const nav = list.parentElement!;
      Object.defineProperty(nav, "clientWidth", { configurable: true, value: 310 });
      Object.defineProperty(list, "clientWidth", { value: 210 });
      const ruler = nav.querySelector('[aria-hidden="true"] > div')!;
      for (const item of Array.from(ruler.children)) {
        vi.spyOn(item, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 100, 44));
      }
      act(() => resize());
      expect(screen.getByRole("tab", { name: "Einstellungen" })).toHaveAttribute("aria-selected", "true");
      fireEvent.click(screen.getByRole("button", { name: "Mehr" }));
      expect(screen.getByRole("menuitem", { name: "Banking" })).toHaveAttribute("href", "/dashboard/finance/banking");
      expect(screen.queryByText("Ausgaben")).toBeNull();
      Object.defineProperty(nav, "clientWidth", { value: 410 });
      act(() => resize());
      expect(screen.getAllByRole("tab")).toHaveLength(4);
      expect(screen.queryByRole("button", { name: "Mehr" })).toBeNull();
      unmount();
    } finally {
      vi.mocked(usePathname).mockReturnValue("/dashboard/matchcenter/m1");
      vi.unstubAllGlobals();
    }
  });

  it("keeps the active match tab visible and returns overflow items on resize", () => {
    let resize = () => {};
    vi.stubGlobal("ResizeObserver", class {
      constructor(callback: () => void) { resize = callback; }
      observe() {}
      disconnect() {}
    });
    try {
      const { unmount } = renderMatchNav("kommunikation");
      const list = screen.getByRole("tablist");
      Object.defineProperty(list, "clientWidth", { configurable: true, value: 210 });
      const ruler = list.parentElement!.querySelector('[aria-hidden="true"] > div')!;
      for (const item of Array.from(ruler.children)) {
        vi.spyOn(item, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 100, 44));
      }
      act(() => resize());
      expect(screen.getByRole("tab", { name: "Kommunikation" })).toHaveAttribute("aria-selected", "true");
      expect(screen.getAllByRole("tab")).toHaveLength(2);
      fireEvent.click(screen.getByTestId("ctx-nav-mehr"));
      expect(screen.getByRole("menuitem", { name: "Aufgebot" })).toBeVisible();
      fireEvent.keyDown(document, { key: "Escape" });
      expect(screen.getByTestId("ctx-nav-mehr")).toHaveFocus();
      Object.defineProperty(list, "clientWidth", { value: 700 });
      act(() => resize());
      expect(screen.getAllByRole("tab")).toHaveLength(5);
      unmount();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("renders tablist with nowrap scroll contract", () => {
    const { container } = renderMatchNav();
    const tablist = container.querySelector('[role="tablist"]');
    expect(tablist?.className).toContain(SCE_ACTIVITY_NAV_TABLIST_CLASS);
    expect(tablist?.className).toContain("flex-nowrap");
  });

  it("ArrowRight activates the next primary tab via router navigation", () => {
    renderMatchNav("uebersicht");
    const tablist = screen.getByRole("tablist");
    fireEvent.keyDown(tablist, { key: "ArrowRight" });
    expect(push).toHaveBeenCalledWith("/dashboard/matchcenter/m1?tab=aufgebot");
  });

  it("Home selects first primary tab", () => {
    renderMatchNav("teilnahme");
    fireEvent.keyDown(screen.getByRole("tablist"), { key: "Home" });
    expect(push).toHaveBeenCalledWith("/dashboard/matchcenter/m1?tab=uebersicht");
  });

  it("End selects last primary tab", () => {
    renderMatchNav("uebersicht");
    fireEvent.keyDown(screen.getByRole("tablist"), { key: "End" });
    expect(push).toHaveBeenCalledWith("/dashboard/matchcenter/m1?tab=kommunikation");
  });

  it("switches opted-in match panels through browser history with no route request", () => {
    const history = vi.spyOn(window.history, "pushState").mockImplementation(() => {});
    try {
      renderMatchNav("uebersicht", true);
      fireEvent.click(screen.getByTestId("ctx-nav-aufgebot"));
      expect(history).toHaveBeenCalledWith(null, "", "/dashboard/matchcenter/m1?tab=aufgebot");
      expect(push).not.toHaveBeenCalled();
    } finally {
      history.mockRestore();
    }
  });

  it("uses roving tabindex on tabs", () => {
    renderMatchNav("uebersicht");
    expect(screen.getByTestId("ctx-nav-uebersicht")).toHaveAttribute("tabindex", "0");
    expect(screen.getByTestId("ctx-nav-aufgebot")).toHaveAttribute("tabindex", "-1");
  });
});
