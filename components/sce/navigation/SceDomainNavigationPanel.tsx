"use client";

import Link from "@/components/sce/navigation/IntentLink";
import { NavDestinationSceIcon } from "@/components/nav/NavDestinationSceIcon";
import type { MouseEvent, RefObject } from "react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronRight } from "lucide-react";
import type { NavigationDomain } from "@/lib/nav/app-navigation-domains";
import type { DomainSecondaryNavItem } from "@/lib/nav/app-navigation-model";
import {
  resolveDomainNavigationPanelInitialL2Key,
  resolveDomainNavigationPanelUsesHierarchy,
  resolveDomainPanelRightColumnEntries,
} from "@/lib/nav/app-navigation-model";
import type { NavItemChild } from "@/lib/nav/nav-config";
import {
  computeDomainNavOverlayGeometry,
  domainNavOverlayStyle,
  resolveDomainNavOverlayAnchorBottom,
  resolveDomainNavOverlayTheme,
} from "@/lib/nav/sce-domain-nav-overlay-geometry";
import { SCE_FLOATING_LAYER_APP_CLASS } from "@/lib/ui/sce-overlay-layering";
import { cn } from "@/lib/cn";

export type SceDomainNavigationPanelProps = {
  panelId: string;
  open: boolean;
  headerRef: RefObject<HTMLElement | null>;
  domain: NavigationDomain;
  domainHeading: string;
  items: DomainSecondaryNavItem[];
  initialL2Key: string | null;
  resolveHref: (href: string) => string;
  isL2Active: (item: DomainSecondaryNavItem) => boolean;
  isL3Active: (child: NavItemChild) => boolean;
  onNavigateSibling: (
    event: MouseEvent<HTMLAnchorElement>,
    child: NavItemChild,
  ) => void;
  onClose: () => void;
};

function useStableDomainNavOverlay(
  open: boolean,
  headerRef: RefObject<HTMLElement | null>,
  panelRef: RefObject<HTMLDivElement | null>,
) {
  useLayoutEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    if (!panel) return;

    const applyGeometry = () => {
      const header = headerRef.current;
      const theme = resolveDomainNavOverlayTheme(header);
      if (theme) {
        panel.setAttribute("data-sce-theme", theme);
      } else {
        panel.removeAttribute("data-sce-theme");
      }
      const geometry = computeDomainNavOverlayGeometry(
        resolveDomainNavOverlayAnchorBottom(header),
        window.innerHeight,
      );
      const style = domainNavOverlayStyle(geometry);
      panel.style.top = style.top;
      panel.style.setProperty(
        "--sce-domain-nav-overlay-max-height",
        style["--sce-domain-nav-overlay-max-height"],
      );
    };

    applyGeometry();
    window.addEventListener("resize", applyGeometry);
    const visualViewport = window.visualViewport;
    visualViewport?.addEventListener("resize", applyGeometry);
    return () => {
      window.removeEventListener("resize", applyGeometry);
      visualViewport?.removeEventListener("resize", applyGeometry);
    };
  }, [headerRef, open, panelRef]);
}

/**
 * SCE-DS2-05B-R7 — portalled Cham-style domain navigation overlay.
 * SCE-DS2-05B-R10 — title, categories, and destinations share one centered frame.
 * Direct destinations skip disclosure. The domain title remains available to screen readers.
 * Anchored below the primary header row; out of document flow.
 */
export function SceDomainNavigationPanel({
  panelId,
  open,
  headerRef,
  domain,
  domainHeading,
  items,
  initialL2Key,
  resolveHref,
  isL2Active,
  isL3Active,
  onNavigateSibling,
  onClose,
}: SceDomainNavigationPanelProps) {
  const hierarchical = resolveDomainNavigationPanelUsesHierarchy(domain, items);
  const autoL2Key = useMemo(
    () =>
      initialL2Key ??
      resolveDomainNavigationPanelInitialL2Key(domain, items, {
        activeDomainId: domain.id,
        activeDestinationKey: null,
        activeChildKey: null,
      }),
    [domain, initialL2Key, items],
  );
  const scope = JSON.stringify([domain.id,autoL2Key]);
  const [selection, setSelection] = useState({ scope, key: autoL2Key });
  if (selection.scope !== scope) setSelection({ scope, key: autoL2Key });
  const selectedL2Key = selection.scope === scope ? selection.key : autoL2Key;
  const panelRef = useRef<HTMLDivElement>(null);
  useStableDomainNavOverlay(open, headerRef, panelRef);


  const entries = useMemo(() => new Map(items.map(item => [
    item.key, hierarchical ? resolveDomainPanelRightColumnEntries(domain,item) : [],
  ])), [domain,items,hierarchical]);
  const selectedItem = useMemo(
    () => items.find(item=>item.key===selectedL2Key && (entries.get(item.key)?.length??0)>1) ?? null,
    [items, selectedL2Key, entries],
  );

  const rightColumnEntries = useMemo(() => {
    if (!hierarchical || !selectedItem) return [];
    return entries.get(selectedItem.key) ?? [];
  }, [entries, hierarchical, selectedItem]);

  if (!open || items.length === 0 || typeof document === "undefined") {
    return null;
  }

  const showRightColumn = hierarchical && rightColumnEntries.length > 0;

  const panel = (
    <div
      ref={panelRef}
      id={panelId}
      role="navigation"
      aria-label={domainHeading}
      data-testid="sce-domain-nav-panel"
      data-sce-domain-nav-panel-mode={hierarchical ? "hierarchical" : "simple"}
      data-sce-domain-nav-overlay=""
      className={cn(
        "sce-domain-nav-panel",
        "sce-domain-nav-panel--integrated",
        "sce-domain-nav-panel--overlay",
        SCE_FLOATING_LAYER_APP_CLASS,
        "sce-domain-nav-panel--three-column",
        hierarchical && "sce-domain-nav-panel--hierarchical",
      )}
    >
      <div
        className="sce-domain-nav-panel-cham-body"
        data-testid="sce-domain-nav-panel-scroll"
      >
        <div
          className="sce-domain-nav-panel-cham-frame"
          data-testid="sce-domain-nav-panel-frame"
          data-sce-domain-nav-grid="title-l2-l3"
          data-sce-domain-nav-l3={showRightColumn ? "populated" : "empty"}
        >
          <h2
            className="sce-domain-nav-panel-section-title"
            data-testid="sce-domain-nav-panel-title"
          >
            {domainHeading}
          </h2>

          <div className="sce-domain-nav-panel-l2" data-sce-domain-nav-column="2">
            <ul className="sce-domain-nav-panel-list">
              {items.map((item) => {
                const destinations=entries.get(item.key)??[];
                const hasL3 = destinations.length>1;
                const direct=destinations.length===1?destinations[0]:null;
                const active = isL2Active(item);
                const selected =
                  hierarchical && hasL3 && selectedItem?.key === item.key;
                if (hierarchical && hasL3) {
                  return (
                    <li key={item.key}>
                      <button
                        type="button"
                        className={cn(
                          "sce-domain-nav-panel-l2-control",
                          active && "sce-domain-nav-panel-l2-control--active",
                          selected &&
                            "sce-domain-nav-panel-l2-control--selected",
                        )}
                        data-nav-destination={item.key}
                        aria-expanded={selected}
                        aria-controls={selected ? panelId+"-destinations" : undefined}
                        onPointerEnter={event=>{
                          if(showRightColumn && event.pointerType==="mouse" && !panelRef.current?.querySelector(".sce-domain-nav-panel-l3 :focus"))
                            setSelection({scope,key:item.key});
                        }}
                        onKeyDown={event=>{
                          if(event.key!=="ArrowRight")return;
                          event.preventDefault();
                          setSelection({scope,key:item.key});
                          requestAnimationFrame(()=>panelRef.current?.querySelector<HTMLAnchorElement>(".sce-domain-nav-panel-l3 a")?.focus());
                        }}
                        onClick={() => setSelection({scope,key:item.key})}
                      >
                        <span className="sce-domain-nav-panel-l2-label inline-flex min-w-0 items-center gap-2">
                          <NavDestinationSceIcon navItemKey={item.key} size={20} />
                          {item.label}
                        </span>
                        <ChevronRight
                          className="sce-domain-nav-panel-l2-chevron h-4 w-4"
                          aria-hidden="true"
                        />
                      </button>
                    </li>
                  );
                }

                return (
                  <li key={item.key}>
                    <Link
                      href={resolveHref(direct?.href??item.href)}
                      className={cn(
                        "sce-domain-nav-panel-l2-link",
                        active && "sce-domain-nav-panel-l2-link--active",
                      )}
                      aria-current={active ? "page" : undefined}
                      data-nav-destination={item.key}
                      onClick={(event) => {
                        onNavigateSibling(event, direct??{
                          key: item.key,
                          label: item.label,
                          href: item.href,
                        });
                        onClose();
                      }}
                    >
                      <span className="sce-domain-nav-panel-l2-label inline-flex min-w-0 items-center gap-2">
                          <NavDestinationSceIcon navItemKey={item.key} size={20} />
                        {item.label}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>

          {showRightColumn && selectedItem ? (
            <div
              className="sce-domain-nav-panel-l3"
              id={panelId+"-destinations"}
              onKeyDown={event=>{
                if(event.key==="ArrowLeft"){
                  event.preventDefault();
                  panelRef.current?.querySelector<HTMLButtonElement>('button[aria-expanded="true"]')?.focus();
                }
              }}
              data-sce-domain-nav-column="3"
              aria-label={selectedItem.label}
            >
              <ul className="sce-domain-nav-panel-list">
                {rightColumnEntries.map((child) => {
                  const active = isL3Active(child);
                  return (
                    <li key={child.key}>
                      <Link
                        href={resolveHref(child.href)}
                        className={cn(
                          "sce-domain-nav-panel-l3-link",
                          active && "sce-domain-nav-panel-l3-link--active",
                        )}
                        aria-current={active ? "page" : undefined}
                        data-nav-context-destination={child.key}
                        onClick={(event) => {
                          onNavigateSibling(event, child);
                          onClose();
                        }}
                      >
                        {child.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );

  return createPortal(panel, document.body);
}
