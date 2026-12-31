"use client";

import Link from "next/link";
import IntentLink from "@/components/sce/navigation/IntentLink";
import { ChevronDown } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { cn } from "@/lib/cn";
import type { ContextTabId, ContextTabNavigationConfig } from "@/lib/context-tabs/types";
import {
  listKeyboardNavigablePrimaryTabs,
  listVisibleOverflowTabs,
} from "@/lib/context-tabs/registry";
import { useContextDetailTab, useOptionalContextDetailTab, SceContextTabProvider } from "@/lib/context-tabs/use-context-detail-tab";
import { useOptionalContextDirtyNavigation } from "@/lib/context-tabs/ContextDirtyNavigationContext";
import {
  SCE_CONTEXT_TABS_NAV_CLASS,
  sceContextTabClassName,
  sceContextTabOverflowSummaryClassName,
} from "@/lib/design-system/sce-context-tabs-foundation";
import { SCE_ACTIVITY_NAV_TABLIST_CLASS } from "@/lib/sce/workspace/sce-workspace-layout";

type Props<TTabId extends ContextTabId = ContextTabId> = {
  config: ContextTabNavigationConfig<TTabId>;
  ariaLabel?: string;
  testId?: string;
  /** DOM id prefix for tab/tabpanel wiring (activity shells use `activity-tab`). */
  idPrefix?: string;
  /** When true, tabs use buttons (composer overlay local state) instead of URL Links. */
  localNavigation?: boolean;
};

function formatTabLabel(label: string, count?: number | string | null): string {
  if (count === null || count === undefined || count === "") {
    return label;
  }
  return `${label} ${count}`;
}

/**
 * SCE-UI-ROLLOUT-01B — universal contextual detail navigation (evolved from SCE-ACTIVITY-NAV-01).
 * URL state via `?tab=`; single-row primary tabs + Mehr overflow.
 */
export default function SceContextTabs<TTabId extends ContextTabId = ContextTabId>(props: Props<TTabId>) {
  const parent = useOptionalContextDetailTab<TTabId>();
  // Standalone route navigation gets its own provider. Local composer state is
  // preserved when an existing provider is present; no conditional hooks.
  return parent ? <ContextTabsContent {...props} /> : (
    <SceContextTabProvider config={props.config}><ContextTabsContent {...props} /></SceContextTabProvider>
  );
}

function ContextTabsContent<TTabId extends ContextTabId>({
  config,
  ariaLabel = "Kontext",
  testId = "sce-context-tabs",
  idPrefix = "sce-context-tab",
  localNavigation = false,
}: Props<TTabId>) {
  const { activeTab, navigateToTab, hrefForTab } = useContextDetailTab<TTabId>();
  const dirtyNav = useOptionalContextDirtyNavigation();
  const tablistRef = useRef<HTMLDivElement>(null);
  const overflowRef = useRef<HTMLDivElement>(null);
  const [overflowOpen, setOverflowOpen] = useState(false);

  const candidates = listKeyboardNavigablePrimaryTabs(config);
  const secondary = listVisibleOverflowTabs(config);
  const finance = config.contextKind === "FINANCE_WORKSPACE";
  // Finance tabs fan out into distinct data-heavy routes. Warm only user intent,
  // never all visible destinations while critical shell assets are loading.
  const TabLink = finance ? IntentLink : Link;
  const adaptive = finance || config.contextKind === "PERSON_WORKSPACE";
  const fitTabs = adaptive || (config.contextKind === "MATCH" && secondary.length > 0);
  const measureRef = useRef<HTMLDivElement>(null);
  const [fitted, setFitted] = useState<number[] | null>(null);
  const labels = candidates.map((tab) => formatTabLabel(tab.label, tab.count)).join("|");
  const activeIndex = candidates.findIndex((tab) => tab.key === activeTab);

  useEffect(() => {
    const list = tablistRef.current;
    const ruler = measureRef.current;
    if (!fitTabs || !list || !ruler || typeof ResizeObserver === "undefined") return;
    // Keep the active destination visible and reserve space for Mehr.
    const measure = () => {
      let free = list.clientWidth - 2;
      const gap = parseFloat(getComputedStyle(list).columnGap) || 0;
      const widths = Array.from(ruler.children, item => Math.ceil(item.getBoundingClientRect().width));
      if (adaptive && list.parentElement) {
        // Test the entire strip before reserving Mehr so it can disappear on resize.
        const available = list.parentElement.clientWidth - 2;
        const required = widths.reduce((sum, width) => sum + width, 0) + gap * (widths.length - 1);
        if (required <= available) {
          setFitted(null);
          setOverflowOpen(false);
          return;
        }
        // Once mounted the flex list already excludes the actual trigger and gap.
        if (!overflowRef.current) free = available - 96;
      }
      const chosen: number[] = [];
      for (const index of [activeIndex, ...Array.from(ruler.children, (_, i) => i)]) {
        if (index < 0 || chosen.includes(index)) continue;
        const width = widths[index];
        if (width > free && !(adaptive && index === activeIndex)) continue;
        chosen.push(index);
        free -= width + gap;
      }
      setFitted(previous => previous?.join() === chosen.join() ? previous : chosen);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    observer.observe(ruler);
    measure();
    return () => observer.disconnect();
  }, [activeIndex, adaptive, fitTabs, labels]);

  const primaryTabs = fitTabs && fitted
    ? candidates.filter((_, i) => fitted.includes(i))
    : candidates;
  const overflowTabs = fitTabs && fitted
    ? [...candidates.filter((_, i) => !fitted.includes(i)), ...secondary]
    : secondary;
  const overflowActive = overflowTabs.some((tab) => tab.key === activeTab);

  function handleTabClick(event: React.MouseEvent, tabKey: TTabId) {
    const clientOnly = config.clientOnlyTabs && !config.tabRoutes;
    if (clientOnly && (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0)) return;
    if (localNavigation || clientOnly) {
      event.preventDefault();
    }
    if (tabKey === activeTab) {
      return;
    }
    if (dirtyNav?.isDirty || localNavigation || clientOnly) {
      event.preventDefault();
      navigateToTab(tabKey);
    }
  }

  function focusTabAtIndex(index: number) {
    const tab = primaryTabs[index];
    if (!tab) {
      return;
    }
    const tabDomId = `${idPrefix}-${tab.key}`;
    const el = tablistRef.current?.querySelector<HTMLElement>(`#${CSS.escape(tabDomId)}`);
    el?.focus();
  }

  function activateTabAtIndex(index: number) {
    const tab = primaryTabs[index];
    if (!tab || tab.key === activeTab) {
      focusTabAtIndex(index);
      return;
    }
    navigateToTab(tab.key);
    focusTabAtIndex(index);
  }

  useEffect(() => {
    if (!overflowOpen) {
      return;
    }
    function handlePointerDown(event: MouseEvent) {
      if (!overflowRef.current?.contains(event.target as Node)) {
        setOverflowOpen(false);
      }
    }
    function handleEscape(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") {
        setOverflowOpen(false);
        overflowRef.current?.querySelector("button")?.focus();
      }
    }
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [overflowOpen]);

  function handleTablistKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (primaryTabs.length === 0) {
      return;
    }

    const currentIndex = primaryTabs.findIndex((t) => t.key === activeTab);
    const resolvedIndex = currentIndex >= 0 ? currentIndex : 0;

    let nextIndex: number | null = null;

    switch (event.key) {
      case "ArrowRight":
        nextIndex = (resolvedIndex + 1) % primaryTabs.length;
        break;
      case "ArrowLeft":
        nextIndex = (resolvedIndex - 1 + primaryTabs.length) % primaryTabs.length;
        break;
      case "Home":
        nextIndex = 0;
        break;
      case "End":
        nextIndex = primaryTabs.length - 1;
        break;
      default:
        return;
    }

    event.preventDefault();
    activateTabAtIndex(nextIndex);
  }

  return (
    <nav
      aria-label={ariaLabel}
      className={SCE_CONTEXT_TABS_NAV_CLASS}
      data-testid={testId}
    >
      <div
        ref={tablistRef}
        role="tablist"
        aria-label={`${ariaLabel} Bereiche`}
        aria-orientation="horizontal"
        onKeyDown={handleTablistKeyDown}
        className={cn(
          SCE_ACTIVITY_NAV_TABLIST_CLASS,
          "-mb-px flex min-h-[2.75rem] min-w-0 max-w-full flex-1 flex-nowrap items-end gap-1",
        )}
      >
        {primaryTabs.map((tab) => {
          const href = hrefForTab(tab.key);
          const isActive = activeTab === tab.key;
          const tabDomId = `${idPrefix}-${tab.key}`;
          const panelDomId = `${idPrefix}panel-${tab.key}`;
          const tabAriaControls = config.contextKind === "PERSON_WORKSPACE" ? `tabpanel-${tab.key}` : localNavigation ? panelDomId : undefined;

          const tabClassName = cn(sceContextTabClassName(isActive), fitTabs && "inline-flex min-h-11 items-center");

          if (localNavigation) {
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                id={tabDomId}
                tabIndex={isActive ? 0 : -1}
                aria-selected={isActive}
                aria-controls={tabAriaControls}
                data-testid={`${testId}-${tab.key}`}
                onClick={(event) => handleTabClick(event, tab.key)}
                className={tabClassName}
              >
                {formatTabLabel(tab.label, tab.count)}
              </button>
            );
          }

          return (
            <TabLink
              key={tab.key}
              href={href}
              prefetch={config.clientOnlyTabs || (finance && isActive) ? false : undefined}
              role="tab"
              id={tabDomId}
              tabIndex={isActive ? 0 : -1}
              aria-selected={isActive}
              aria-current={isActive ? "page" : undefined}
              aria-controls={tabAriaControls}
              data-testid={`${testId}-${tab.key}`}
              onClick={(event) => handleTabClick(event, tab.key)}
              className={tabClassName}
            >
              {formatTabLabel(tab.label, tab.count)}
            </TabLink>
          );
        })}
      </div>

      {fitTabs && (
        <div aria-hidden="true" className="invisible absolute size-0 overflow-hidden">
          <div ref={measureRef} className="flex w-max whitespace-nowrap">
            {candidates.map((tab) => (
              <span key={tab.key} className={sceContextTabClassName(tab.key === activeTab)}>
                {formatTabLabel(tab.label, tab.count)}
              </span>
            ))}
          </div>
        </div>
      )}
      {overflowTabs.length > 0 ? (
        <div
          ref={overflowRef}
          className="relative mb-px flex shrink-0 items-end self-stretch pb-0"
        >
          <button
            type="button"
            className={cn(sceContextTabOverflowSummaryClassName(overflowActive), fitTabs && "min-h-11 rounded-xl hover:bg-[var(--surface)]")}
            data-testid={`${testId}-mehr`}
            aria-expanded={overflowOpen}
            aria-haspopup="menu"
            onClick={() => setOverflowOpen((open) => !open)}
          >
            Mehr
            <ChevronDown
              className={cn(
                "h-3.5 w-3.5 transition-transform",
                overflowOpen && "rotate-180",
              )}
              aria-hidden="true"
            />
          </button>
          {overflowOpen ? (
            <div
              className="absolute right-0 top-full z-20 mt-1 min-w-[min(11rem,80vw)] max-w-[min(22rem,80vw)] max-h-[60dvh] overflow-y-auto overscroll-contain rounded-xl border border-[var(--border)] bg-[var(--surface)] py-1 shadow-sm"
              role="menu"
            >
              {overflowTabs.map((tab) => {
                const href = hrefForTab(tab.key);
                const isActive = activeTab === tab.key;

                const overflowClassName = cn(
                  "flex w-full min-h-[44px] items-center px-3 py-2 text-left text-sm font-medium whitespace-normal [overflow-wrap:anywhere] motion-safe:transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--sce-primary)]",
                  isActive
                    ? "bg-[var(--surface-2)] font-semibold text-[var(--sce-primary)]"
                    : "text-[var(--text-2)] hover:bg-[var(--surface-2)] hover:text-[var(--foreground)]",
                );

                if (localNavigation) {
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      role="menuitem"
                      data-testid={`${testId}-${tab.key}`}
                      onClick={(event) => {
                        handleTabClick(event, tab.key);
                        setOverflowOpen(false);
                      }}
                      className={overflowClassName}
                    >
                      {formatTabLabel(tab.label, tab.count)}
                    </button>
                  );
                }

                return (
                  <TabLink
                    key={tab.key}
                    href={href}
                    prefetch={config.clientOnlyTabs || (finance && isActive) ? false : undefined}
                    role="menuitem"
                    data-testid={`${testId}-${tab.key}`}
                    onClick={(event) => {
                      handleTabClick(event, tab.key);
                      setOverflowOpen(false);
                    }}
                    className={overflowClassName}
                  >
                    {formatTabLabel(tab.label, tab.count)}
                  </TabLink>
                );
              })}
            </div>
          ) : null}
        </div>
      ) : null}
    </nav>
  );
}
