/**
 * SCE-VISUAL-03 / SCE-VISUAL-03R1 — canonical authenticated app navigation model.
 *
 * Permission-filtered NAV_SECTIONS destinations are grouped into semantic domains
 * for every responsive presentation (desktop primary row, contextual row, overflow, mobile).
 */

import type { NavItemChild } from "@/lib/nav/nav-config";
import { getVisibleNavSections } from "@/lib/nav/nav-config";
import type { NavCapabilityContext } from "@/lib/nav/nav-config";
import {
  buildNavigationDomainsFromSections,
  type NavigationDestination,
  type NavigationDomain,
  type AppNavigationDomainId,
  type NavPresentationPriority,
  NAVIGATION_DOMAIN_DEFINITIONS,
} from "@/lib/nav/app-navigation-domains";
import type { NavHeaderL2GroupDefinition } from "@/lib/nav/nav-ia-v2/target-ia-matrix";
import type { NavSection } from "@/lib/nav/nav-config";
import type { PermissionKey } from "@/lib/permissions/permissions";
import type { WorkspaceContext } from "@/lib/workspace/workspace-context";
import {
  pathnameMatchesVereinsentwicklungNavHref,
  resolveVereinsentwicklungConnectedNavChildKey,
} from "@/lib/club-development/vereinsentwicklung-nav-path-aliases";

export type { NavPresentationPriority };

/** @deprecated Prefer {@link NavigationDomain} in new shell code. */
export type AppNavigationPrimaryItem = {
  key: string;
  label: string;
  href: string;
  priority: NavPresentationPriority;
  children?: NavItemChild[];
  carrySeason?: boolean;
};

export type AppNavigationModel = {
  domains: NavigationDomain[];
  /** Flattened destinations (permission-filtered); useful for route resolution tests. */
  destinations: NavigationDestination[];
};

export type DomainSecondaryNavItem = {
  key: string;
  label: string;
  href: string;
  carrySeason?: boolean;
  /** Promoted from a single hub destination (e.g. Planung → Wochenplaner…). */
  fromHubPromotion?: boolean;
  /** V2 header L2 group (Club / Publishing contextual row). */
  headerGroupId?: string;
  /** Nav-config keys represented by this header row entry (active-state resolution). */
  headerGroupNavKeys?: readonly string[];
};

export type ActiveAppNavigation = {
  activeDomainId: AppNavigationDomainId | null;
  activeDomain: NavigationDomain | null;
  activeDestinationKey: string | null;
  activeDestination: NavigationDestination | null;
  activeChildKey: string | null;
  /** Level-2 row: modules belonging to the active domain. */
  domainSecondaryItems: DomainSecondaryNavItem[];
  /** Level-3 row: module-local tabs for the active destination (when applicable). */
  moduleLocalChildren: NavItemChild[];
  /** @deprecated Use moduleLocalChildren */
  contextualChildren: NavItemChild[];
  /** @deprecated Use activeDomainId */
  activePrimaryKey: string | null;
  /** @deprecated Use activeDomain */
  activePrimary: AppNavigationPrimaryItem | null;
};

/** Domain with one top-level nav item whose children are the domain modules (Planung). */
export function isSingleHubNavigationDomain(domain: NavigationDomain): boolean {
  return (
    domain.destinations.length === 1 &&
    (domain.destinations[0]?.children?.length ?? 0) > 0
  );
}

/** Canonical nav-config keys for legacy / matrix aliases (e.g. meetings → Sitzungen child). */
const CLUB_NAV_KEY_ALIASES: Record<string, string> = {
  meetings: "club-entwicklung-sitzungen",
};

function resolveNavKeyHrefInDomain(
  domain: NavigationDomain,
  navKey: string,
): { href: string; carrySeason?: boolean; itemKey: string } | null {
  const canonicalKey = CLUB_NAV_KEY_ALIASES[navKey] ?? navKey;
  const topLevel = domain.destinations.find((dest) => dest.key === canonicalKey);
  if (topLevel) {
    return {
      href: topLevel.href,
      carrySeason: topLevel.carrySeason,
      itemKey: navKey in CLUB_NAV_KEY_ALIASES ? navKey : topLevel.key,
    };
  }
  for (const dest of domain.destinations) {
    const child = dest.children?.find((c) => c.key === canonicalKey);
    if (child) {
      return {
        href: child.href,
        carrySeason: dest.carrySeason,
        itemKey: navKey in CLUB_NAV_KEY_ALIASES ? navKey : child.key,
      };
    }
  }
  return null;
}

function collectAuthorizedGroupNavKeys(
  domain: NavigationDomain,
  group: NavHeaderL2GroupDefinition,
): string[] {
  const keys = group.keys ?? [];
  return keys.filter((key) => resolveNavKeyHrefInDomain(domain, key) !== null);
}

function resolveHeaderItemsFromL2Groups(domain: NavigationDomain): DomainSecondaryNavItem[] {
  const groups = domain.l2GroupMetadata ?? [];
  const items: DomainSecondaryNavItem[] = [];

  for (const group of groups) {
    if (group.headerVisible === false) continue;
    const authorizedKeys = collectAuthorizedGroupNavKeys(domain, group);
    if (authorizedKeys.length === 0) continue;

    const representativeKey =
      authorizedKeys.find((key) => resolveNavKeyHrefInDomain(domain, key) !== null) ?? null;
    if (!representativeKey) continue;
    const resolved = resolveNavKeyHrefInDomain(domain, representativeKey)!;

    items.push({
      key: resolved.itemKey,
      label: group.label,
      href: resolved.href,
      carrySeason: resolved.carrySeason,
      headerGroupId: group.id,
      headerGroupNavKeys: authorizedKeys,
    });
  }

  return items;
}

/** Permission-filtered header Row 2 items for the active domain (V2 contextual navigation). */
export function resolveDomainSecondaryNavItems(
  domain: NavigationDomain | null,
): DomainSecondaryNavItem[] {
  if (!domain) return [];

  if (domain.id === "dashboard") {
    return [];
  }

  if (isSingleHubNavigationDomain(domain)) {
    const hub = domain.destinations[0]!;
    return (hub.children ?? []).map((child) => ({
      key: child.key,
      label: child.label,
      href: child.href,
      fromHubPromotion: true,
    }));
  }

  if (domain.l2GroupMetadata?.length) {
    return resolveHeaderItemsFromL2Groups(domain);
  }

  return domain.destinations
    .filter((dest) => dest.visibility?.header !== false)
    .map((dest) => ({
      key: dest.key,
      label: dest.label,
      href: dest.href,
      carrySeason: dest.carrySeason,
    }));
}

/** Desktop Row 1 excludes the dashboard/home domain; home is reached via brand + tenant identity. */
export function resolveDesktopPrimaryNavigationDomains(
  domains: readonly NavigationDomain[],
  workspaceContext: WorkspaceContext = "club",
): NavigationDomain[] {
  if (workspaceContext === "platform") {
    return [...domains];
  }
  return domains.filter((domain) => domain.id !== "dashboard");
}

function resolveFlatHeaderGroupNavChildren(
  domain: NavigationDomain,
  item: DomainSecondaryNavItem,
): NavItemChild[] {
  if (!item.headerGroupNavKeys?.length) return [];
  const children: NavItemChild[] = [];
  for (const navKey of item.headerGroupNavKeys) {
    const resolved = resolveNavKeyHrefInDomain(domain, navKey);
    if (!resolved) continue;
    const canonicalKey = CLUB_NAV_KEY_ALIASES[navKey] ?? navKey;
    const dest =
      domain.destinations.find((entry) => entry.key === canonicalKey) ??
      domain.destinations.find((entry) => entry.key === navKey);
    children.push({
      key: navKey,
      label: dest?.label ?? navKey,
      href: resolved.href,
    });
  }
  return children;
}

function areFlatHeaderGroupModuleChildren(
  item: DomainSecondaryNavItem,
  children: readonly NavItemChild[],
): boolean {
  if (!item.headerGroupNavKeys?.length || children.length === 0) return false;
  return children.every((child) => item.headerGroupNavKeys!.includes(child.key));
}

/** Canonical L3 destinations for a Row 2 item (permission-filtered via nav-config children on the model). */
export function resolveSecondaryNavItemModuleLocalChildren(
  domain: NavigationDomain,
  item: DomainSecondaryNavItem,
): NavItemChild[] {
  if (isSingleHubNavigationDomain(domain)) {
    return [];
  }

  const topLevel = domain.destinations.find((dest) => dest.key === item.key);
  if (topLevel?.children?.length) {
    return topLevel.children;
  }

  if (item.headerGroupNavKeys?.length) {
    for (const navKey of item.headerGroupNavKeys) {
      const groupedDest = domain.destinations.find((dest) => dest.key === navKey);
      if (groupedDest?.children?.length) {
        return groupedDest.children;
      }
    }

    const flatChildren = resolveFlatHeaderGroupNavChildren(domain, item);
    if (flatChildren.length > 0) {
      return flatChildren;
    }

    if (domain.id === "publishing" && topLevel) {
      return [
        {
          key: topLevel.key,
          label: topLevel.label,
          href: topLevel.href,
        },
      ];
    }
  }

  return [];
}

/** Whether the domain panel has L3 destinations. The desktop frame stays three columns either way. */
export function resolveDomainNavigationPanelUsesHierarchy(
  domain: NavigationDomain,
  items: readonly DomainSecondaryNavItem[],
): boolean {
  return items.some((item) => resolveSecondaryNavItemModuleLocalChildren(domain, item).length > 0);
}

/** Initial L2 focus when opening the domain navigation panel for the active route. */
export function resolveDomainNavigationPanelInitialL2Key(
  domain: NavigationDomain,
  items: readonly DomainSecondaryNavItem[],
  active: Pick<
    ActiveAppNavigation,
    "activeDomainId" | "activeDestinationKey" | "activeChildKey"
  >,
): string | null {
  if (items.length === 0) return null;

  if (active.activeDomainId === domain.id) {
    const activeKey = active.activeDestinationKey;
    if (activeKey) {
      const matched = items.find(
        (item) =>
          item.key === activeKey ||
          item.headerGroupNavKeys?.includes(activeKey) ||
          (active.activeChildKey != null &&
            resolveSecondaryNavItemModuleLocalChildren(domain, item).some(
              (child) => child.key === active.activeChildKey,
            )),
      );
      if (matched) return matched.key;
    }
  }

  const firstWithChildren = items.find(
    (item) => resolveSecondaryNavItemModuleLocalChildren(domain, item).length > 0,
  );
  return firstWithChildren?.key ?? items[0]!.key;
}

function dedupeNavChildrenByHref(children: NavItemChild[]): NavItemChild[] {
  const seen = new Set<string>();
  return children.filter((child) => {
    if (seen.has(child.href)) return false;
    seen.add(child.href);
    return true;
  });
}

function resolveDomainPanelOverviewLabel(item: DomainSecondaryNavItem): string {
  if (item.headerGroupId === "administration") {
    return "Übersicht";
  }
  return `${item.label} Übersicht`;
}

/** Right-column entries for hierarchical panel mode (overview + module-local children). */
export function resolveDomainPanelRightColumnEntries(
  domain: NavigationDomain,
  item: DomainSecondaryNavItem,
): NavItemChild[] {
  const children = resolveSecondaryNavItemModuleLocalChildren(domain, item);
  if (children.length === 0) return [];

  const flatGroupChildren = areFlatHeaderGroupModuleChildren(item, children);
  const hasChildForHubHref = children.some((child) => child.href === item.href);
  const entries =
    flatGroupChildren || hasChildForHubHref
      ? children
      : [
          {
            key: `${item.key}__domain-panel-overview`,
            label: resolveDomainPanelOverviewLabel(item),
            href: item.href,
          },
          ...children,
        ];

  return dedupeNavChildrenByHref(entries);
}

export type ExplorerDomainModule = DomainSecondaryNavItem & {
  children: NavItemChild[];
  explorerGroupId?: string;
  explorerGroupLabel?: string;
};

export type ExplorerDomainGroup = {
  id: string;
  label: string;
  modules: ExplorerDomainModule[];
};

function resolveExplorerModuleForNavKey(
  domain: NavigationDomain,
  navKey: string,
): ExplorerDomainModule | null {
  const topLevel = domain.destinations.find((dest) => dest.key === navKey);
  if (topLevel) {
    return {
      key: topLevel.key,
      label: topLevel.label,
      href: topLevel.href,
      carrySeason: topLevel.carrySeason,
      children: topLevel.children ?? [],
    };
  }

  for (const dest of domain.destinations) {
    const child = dest.children?.find((entry) => entry.key === navKey);
    if (child) {
      return {
        key: dest.key,
        label: dest.label,
        href: dest.href,
        carrySeason: dest.carrySeason,
        children: dest.children ?? [],
      };
    }
  }

  return null;
}

/** L2-grouped explorer pane for Club / Publishing (includes header-hidden groups). */
export function resolveExplorerDomainGroups(
  domain: NavigationDomain | null,
): ExplorerDomainGroup[] | null {
  if (!domain?.l2GroupMetadata?.length) return null;

  const groups: ExplorerDomainGroup[] = [];
  for (const group of domain.l2GroupMetadata) {
    const authorizedKeys = collectAuthorizedGroupNavKeys(domain, group);
    if (authorizedKeys.length === 0) continue;

    const seenModuleKeys = new Set<string>();
    const modules: ExplorerDomainModule[] = [];
    for (const navKey of authorizedKeys) {
      const moduleEntry = resolveExplorerModuleForNavKey(domain, navKey);
      if (!moduleEntry || seenModuleKeys.has(moduleEntry.key)) continue;
      seenModuleKeys.add(moduleEntry.key);
      modules.push({
        ...moduleEntry,
        explorerGroupId: group.id,
        explorerGroupLabel: group.label,
      });
    }

    if (modules.length > 0) {
      groups.push({ id: group.id, label: group.label, modules });
    }
  }

  return groups.length > 0 ? groups : null;
}

/** Full module list for App Explorer (unfiltered by header Row 2 subset). */
export function resolveDomainExplorerModuleItems(
  domain: NavigationDomain | null,
): DomainSecondaryNavItem[] {
  if (!domain) return [];
  const grouped = resolveExplorerDomainGroups(domain);
  if (grouped) {
    return grouped.flatMap((group) => group.modules);
  }
  if (isSingleHubNavigationDomain(domain)) {
    const hub = domain.destinations[0]!;
    return (hub.children ?? []).map((child) => ({
      key: child.key,
      label: child.label,
      href: child.href,
      fromHubPromotion: true,
    }));
  }
  return domain.destinations.map((dest) => ({
    key: dest.key,
    label: dest.label,
    href: dest.href,
    carrySeason: dest.carrySeason,
  }));
}

export type SemanticNavigationDestinationRecord = {
  domainId: AppNavigationDomainId;
  domainLabel: string;
  groupId: string | null;
  groupLabel: string | null;
  destinationKey: string;
  label: string;
  href: string;
  iconKey: string | null;
  headerVisible: boolean;
  explorerVisible: boolean;
  sortOrder: number;
};

/** Serializable destination metadata for non-JSX clients (mobile readiness). */
export function buildSemanticNavigationDestinationCatalog(
  model: AppNavigationModel,
  domainLabel: (domain: NavigationDomain) => string,
): SemanticNavigationDestinationRecord[] {
  const records: SemanticNavigationDestinationRecord[] = [];
  let sortOrder = 0;

  for (const domain of model.domains) {
    const label = domainLabel(domain);
    const groups = resolveExplorerDomainGroups(domain);
    if (groups) {
      for (const group of groups) {
        for (const moduleEntry of group.modules) {
          records.push({
            domainId: domain.id,
            domainLabel: label,
            groupId: group.id,
            groupLabel: group.label,
            destinationKey: moduleEntry.key,
            label: moduleEntry.label,
            href: moduleEntry.href,
            iconKey: moduleEntry.key,
            headerVisible: domain.l2GroupMetadata?.find((entry) => entry.id === group.id)?.headerVisible !== false,
            explorerVisible: true,
            sortOrder: sortOrder++,
          });
          for (const child of moduleEntry.children) {
            records.push({
              domainId: domain.id,
              domainLabel: label,
              groupId: group.id,
              groupLabel: group.label,
              destinationKey: child.key,
              label: child.label,
              href: child.href,
              iconKey: child.key,
              headerVisible: false,
              explorerVisible: true,
              sortOrder: sortOrder++,
            });
          }
        }
      }
      continue;
    }

    for (const moduleEntry of resolveDomainExplorerModuleItems(domain)) {
      const destination = domain.destinations.find((dest) => dest.key === moduleEntry.key);
      records.push({
        domainId: domain.id,
        domainLabel: label,
        groupId: null,
        groupLabel: null,
        destinationKey: moduleEntry.key,
        label: moduleEntry.label,
        href: moduleEntry.href,
        iconKey: moduleEntry.key,
        headerVisible: destination?.visibility?.header !== false,
        explorerVisible: destination?.visibility?.explorer !== false,
        sortOrder: sortOrder++,
      });
      for (const child of destination?.children ?? []) {
        records.push({
          domainId: domain.id,
          domainLabel: label,
          groupId: null,
          groupLabel: null,
          destinationKey: child.key,
          label: child.label,
          href: child.href,
          iconKey: child.key,
          headerVisible: false,
          explorerVisible: true,
          sortOrder: sortOrder++,
        });
      }
    }
  }

  return records;
}

function scoreSecondaryNavItemMatch(
  pathname: string,
  domain: NavigationDomain,
  item: DomainSecondaryNavItem,
  activeDestinationKey: string | null,
  activeChildKey: string | null,
  order: number,
): NavigationHrefMatchRank | null {
  if (item.fromHubPromotion) {
    return rankNavigationHrefMatch(pathname, item.href, false, order);
  }

  if (item.headerGroupNavKeys?.length) {
    let best: NavigationHrefMatchRank | null = null;
    for (const [keyOrder, navKey] of item.headerGroupNavKeys.entries()) {
      const resolved = resolveNavKeyHrefInDomain(domain, navKey);
      if (!resolved) continue;

      let rank =
        rankNavigationHrefMatch(pathname, resolved.href, false, order * 100 + keyOrder) ??
        null;

      if (navKey === activeDestinationKey || navKey === activeChildKey) {
        const activeBoost: NavigationHrefMatchRank = {
          exact: rank?.exact ?? pathname === resolved.href,
          hrefLength: Math.max(rank?.hrefLength ?? resolved.href.length, resolved.href.length),
          order: order * 100 + keyOrder,
        };
        rank = activeBoost;
      }

      if (rank && (!best || compareNavigationHrefMatchRank(rank, best) > 0)) {
        best = rank;
      }
    }
    return best;
  }

  const destination = domain.destinations.find((dest) => dest.key === item.key);
  if (!destination) return null;

  let best =
    rankNavigationHrefMatch(pathname, destination.href, false, order) ??
    (activeDestinationKey === destination.key
      ? { exact: true, hrefLength: destination.href.length, order }
      : null);

  for (const [childOrder, child] of (destination.children ?? []).entries()) {
    const childRank = rankNavigationHrefMatch(
      pathname,
      child.href,
      child.matchExact,
      order * 100 + childOrder,
    );
    if (childRank && (!best || compareNavigationHrefMatchRank(childRank, best) > 0)) {
      best = childRank;
    }
  }

  return best;
}

/** At most one Row-2 sibling should receive primary active styling for a pathname. */
export function resolvePrimaryActiveSecondaryItemKey(
  pathname: string,
  domain: NavigationDomain,
  items: readonly DomainSecondaryNavItem[],
  activeDestinationKey: string | null,
  activeChildKey: string | null,
): string | null {
  let winner: { key: string; rank: NavigationHrefMatchRank } | null = null;
  for (const [order, item] of items.entries()) {
    const rank = scoreSecondaryNavItemMatch(
      pathname,
      domain,
      item,
      activeDestinationKey,
      activeChildKey,
      order,
    );
    if (!rank) continue;
    if (!winner || compareNavigationHrefMatchRank(rank, winner.rank) > 0) {
      winner = { key: item.key, rank };
    }
  }
  return winner?.key ?? null;
}

export function isDomainHeaderSecondaryItemActive(
  pathname: string,
  domain: NavigationDomain,
  item: DomainSecondaryNavItem,
  activeDestinationKey: string | null,
  activeChildKey: string | null = null,
  secondaryItems: readonly DomainSecondaryNavItem[] | null = null,
): boolean {
  const rowItems = secondaryItems ?? resolveDomainSecondaryNavItems(domain);
  const winnerKey = resolvePrimaryActiveSecondaryItemKey(
    pathname,
    domain,
    rowItems,
    activeDestinationKey,
    activeChildKey,
  );
  if (winnerKey) {
    return item.key === winnerKey;
  }

  if (item.fromHubPromotion) {
    return isNavigationChildActive(pathname, {
      key: item.key,
      label: item.label,
      href: item.href,
    });
  }

  return false;
}

function domainSecondaryItemHasRouteActiveModuleLocalChild(
  pathname: string,
  domain: NavigationDomain,
  item: DomainSecondaryNavItem,
  activeChildKey: string | null,
): boolean {
  const panelChildren = resolveSecondaryNavItemModuleLocalChildren(domain, item);
  if (panelChildren.length === 0) return false;
  return panelChildren.some((child) =>
    isModuleLocalChildPrimaryActive(pathname, child, panelChildren, activeChildKey),
  );
}

/**
 * Domain panel L2 route-active state: direct L2 match or active L3 descendant (active ancestor).
 * Browsed/open panel branch must not influence this — callers pass route-derived keys only.
 */
export function isDomainPanelSecondaryItemRouteActive(
  pathname: string,
  domain: NavigationDomain,
  item: DomainSecondaryNavItem,
  activeDestinationKey: string | null,
  activeChildKey: string | null = null,
  secondaryItems: readonly DomainSecondaryNavItem[] | null = null,
): boolean {
  const rowItems = secondaryItems ?? resolveDomainSecondaryNavItems(domain);

  if (domainSecondaryItemHasRouteActiveModuleLocalChild(pathname, domain, item, activeChildKey)) {
    return true;
  }

  if (
    !isDomainHeaderSecondaryItemActive(
      pathname,
      domain,
      item,
      activeDestinationKey,
      activeChildKey,
      rowItems,
    )
  ) {
    return false;
  }

  const siblingOwnsActiveL3 = rowItems.some(
    (other) =>
      other.key !== item.key &&
      domainSecondaryItemHasRouteActiveModuleLocalChild(
        pathname,
        domain,
        other,
        activeChildKey,
      ),
  );
  return !siblingOwnsActiveL3;
}

export function resolveModuleLocalNavItems(
  domain: NavigationDomain | null,
  activeDestination: NavigationDestination | null,
): NavItemChild[] {
  if (!domain || !activeDestination?.children?.length) return [];
  if (isSingleHubNavigationDomain(domain)) return [];
  return activeDestination.children;
}

export function getDomainNavPriority(domainId: AppNavigationDomainId): NavPresentationPriority {
  return NAVIGATION_DOMAIN_DEFINITIONS[domainId]?.priority ?? 3;
}

/** @deprecated Use getDomainNavPriority */
export function getPrimaryNavPriority(navItemKey: string): NavPresentationPriority {
  if (navItemKey === "dashboard" || navItemKey === "planung" || navItemKey === "platform-dashboard") {
    return 1;
  }
  if (
    navItemKey === "communication" ||
    navItemKey === "platform-clubs" ||
    navItemKey === "platform-access" ||
    navItemKey === "platform-commercial"
  ) {
    return 2;
  }
  return 3;
}

export function buildAppNavigationModel(
  sections: NavSection[],
  workspaceContext: WorkspaceContext = "club",
): AppNavigationModel {
  const domains = buildNavigationDomainsFromSections(sections, workspaceContext);
  const destinations = domains.flatMap((d) => d.destinations);
  return { domains, destinations };
}

export function buildAppNavigationModelForUser(
  permissionKeys: PermissionKey[],
  workspaceContext: WorkspaceContext = "club",
  capabilities?: NavCapabilityContext,
): AppNavigationModel {
  return buildAppNavigationModel(
    getVisibleNavSections(permissionKeys, workspaceContext, capabilities),
    workspaceContext,
  );
}

export function isNavigationHrefActive(
  pathname: string,
  href: string,
  search?: URLSearchParams | string | null,
): boolean {
  return pathnameMatchesVereinsentwicklungNavHref(pathname, href, search);
}

/** Relative strength of a pathname ↔ href match (higher wins among siblings). */
export type NavigationHrefMatchRank = {
  exact: boolean;
  hrefLength: number;
  /** Stable tie-break when href length and exactness tie (lower = preferred). */
  order: number;
};

export function rankNavigationHrefMatch(
  pathname: string,
  href: string,
  matchExact?: boolean,
  order = 0,
  search?: URLSearchParams | string | null,
): NavigationHrefMatchRank | null {
  const hrefPath = href.includes("?") ? href.slice(0, href.indexOf("?")) : href;
  if (href === "/dashboard/mitglieder?datenschutz=1") {
    const params = typeof search === "string" ? new URLSearchParams(search) : search;
    const view = params?.get("datenschutz");
    return pathname === hrefPath && (view === "1" || view === "vorlage")
      ? { exact: true, hrefLength: href.length, order } : null;
  }
  if (matchExact) {
    return pathname === hrefPath ? { exact: true, hrefLength: href.length, order } : null;
  }
  if (pathname === hrefPath) {
    const exact = !href.includes("?") || pathnameMatchesVereinsentwicklungNavHref(pathname, href, search);
    return { exact, hrefLength: href.length, order };
  }
  if (href === "/dashboard") return null;
  if (pathnameMatchesVereinsentwicklungNavHref(pathname, href, search)) {
    const exact = pathname === hrefPath;
    return { exact, hrefLength: href.length, order };
  }
  return null;
}

function compareNavigationHrefMatchRank(
  a: NavigationHrefMatchRank,
  b: NavigationHrefMatchRank,
): number {
  if (a.exact !== b.exact) return a.exact ? 1 : -1;
  if (a.hrefLength !== b.hrefLength) return a.hrefLength - b.hrefLength;
  return a.order - b.order;
}

function pickBestNavigationHrefMatch(
  pathname: string,
  candidates: ReadonlyArray<{ href: string; matchExact?: boolean; order: number; token: string }>,
  search?: URLSearchParams | string | null,
): string | null {
  let best: { rank: NavigationHrefMatchRank; token: string } | null = null;
  for (const candidate of candidates) {
    const rank = rankNavigationHrefMatch(
      pathname,
      candidate.href,
      candidate.matchExact,
      candidate.order,
      search,
    );
    if (!rank) continue;
    if (!best || compareNavigationHrefMatchRank(rank, best.rank) > 0) {
      best = { rank, token: candidate.token };
    }
  }
  return best?.token ?? null;
}

function resolveNestedModuleLocalChildKey(
  pathname: string,
  children: readonly NavItemChild[],
): string | null {
  for (const child of children) {
    if (!child.matchExact) continue;
    if (pathname === child.href) continue;
    if (!pathname.startsWith(`${child.href}/`)) continue;

    const ownedBySibling = children.some(
      (other) =>
        other.key !== child.key &&
        (pathname === other.href || pathname.startsWith(`${other.href}/`)),
    );
    if (!ownedBySibling) {
      return child.key;
    }
  }
  return null;
}

export function resolvePrimaryActiveModuleLocalChildKey(
  pathname: string,
  children: readonly NavItemChild[],
  preferredChildKey: string | null = null,
  search?: URLSearchParams | string | null,
): string | null {
  if (children.length === 0) return null;

  const locationSearch =
    search instanceof URLSearchParams
      ? search
      : new URLSearchParams(typeof search === "string" ? search.replace(/^\?/, "") : "");
  const connectedKey = resolveVereinsentwicklungConnectedNavChildKey(pathname, locationSearch);
  if (connectedKey && children.some((c) => c.key === connectedKey)) {
    return connectedKey;
  }

  const bestKey = pickBestNavigationHrefMatch(
    pathname,
    children.map((child, order) => ({
      href: child.href,
      matchExact: child.matchExact,
      order,
      token: child.key,
    })),
    search,
  );
  if (bestKey) return bestKey;
  const nestedKey = resolveNestedModuleLocalChildKey(pathname, children);
  if (nestedKey) return nestedKey;
  return preferredChildKey;
}

export function isModuleLocalChildPrimaryActive(
  pathname: string,
  child: NavItemChild,
  siblings: readonly NavItemChild[],
  preferredChildKey: string | null = null,
  search?: URLSearchParams | string | null,
): boolean {
  const winner = resolvePrimaryActiveModuleLocalChildKey(pathname, siblings, preferredChildKey, search);
  return winner === child.key;
}

export function isNavigationChildActive(
  pathname: string,
  child: NavItemChild,
  search?: URLSearchParams | string | null,
): boolean {
  if (child.matchExact) {
    const childPath = child.href.includes("?") ? child.href.slice(0, child.href.indexOf("?")) : child.href;
    return pathname === childPath;
  }
  return isNavigationHrefActive(pathname, child.href, search);
}

function domainToLegacyPrimary(domain: NavigationDomain): AppNavigationPrimaryItem {
  const dest = domain.defaultDestination;
  return {
    key: domain.id,
    label: domain.fallbackLabel,
    href: dest.href,
    priority: domain.priority,
    children: dest.children,
    carrySeason: dest.carrySeason,
  };
}

function resolveActiveDestination(
  pathname: string,
  domain: NavigationDomain,
  search?: URLSearchParams | string | null,
): { destination: NavigationDestination; childKey: string | null } | null {
  type DestinationCandidate = {
    destination: NavigationDestination;
    rank: NavigationHrefMatchRank;
    childKey: string | null;
  };

  const candidates: DestinationCandidate[] = [];

  for (const [destOrder, destination] of domain.destinations.entries()) {
    const destRank = rankNavigationHrefMatch(pathname, destination.href, false, destOrder, search);
    const childKey = destination.children?.length
      ? resolvePrimaryActiveModuleLocalChildKey(pathname, destination.children, undefined, search)
      : null;

    if (childKey) {
      const child = destination.children!.find((c) => c.key === childKey)!;
      const childRank = rankNavigationHrefMatch(
        pathname,
        child.href,
        child.matchExact,
        destOrder,
        search,
      );
      if (childRank) {
        candidates.push({ destination, rank: childRank, childKey });
        continue;
      }
    }

    if (destRank) {
      candidates.push({ destination, rank: destRank, childKey: null });
    }
  }

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => compareNavigationHrefMatchRank(b.rank, a.rank));
  const best = candidates[0]!;
  return { destination: best.destination, childKey: best.childKey };
}

export function resolveActiveAppNavigation(
  pathname: string,
  model: AppNavigationModel,
  search?: URLSearchParams | string | null,
): ActiveAppNavigation {
  let activeDomain: NavigationDomain | null = null;
  let activeDestination: NavigationDestination | null = null;
  let activeChildKey: string | null = null;
  let bestOverallRank: NavigationHrefMatchRank | null = null;

  for (const domain of model.domains) {
    const match = resolveActiveDestination(pathname, domain, search);
    if (!match) continue;

    const child = match.childKey
      ? match.destination.children?.find((entry) => entry.key === match.childKey)
      : null;
    const matchedHref = child?.href ?? match.destination.href;
    const rank = rankNavigationHrefMatch(
      pathname,
      matchedHref,
      child?.matchExact,
      0,
      search,
    );
    if (!rank) continue;
    if (!bestOverallRank || compareNavigationHrefMatchRank(rank, bestOverallRank) > 0) {
      bestOverallRank = rank;
      activeDomain = domain;
      activeDestination = match.destination;
      activeChildKey = match.childKey;
    }
  }

  const domainSecondaryItems = resolveDomainSecondaryNavItems(activeDomain);
  const moduleLocalChildren = resolveModuleLocalNavItems(activeDomain, activeDestination);

  const legacyPrimary = activeDomain ? domainToLegacyPrimary(activeDomain) : null;

  return {
    activeDomainId: activeDomain?.id ?? null,
    activeDomain,
    activeDestinationKey: activeDestination?.key ?? null,
    activeDestination,
    activeChildKey,
    domainSecondaryItems,
    moduleLocalChildren,
    contextualChildren: moduleLocalChildren,
    activePrimaryKey: activeDomain?.id ?? null,
    activePrimary: legacyPrimary,
  };
}

export type CanonicalNavLeaf = {
  key: string;
  label: string;
  href: string;
  parentKey: string | null;
};

/** Every permission-visible navigable href from canonical NAV_SECTIONS (AdminSidebar parity). */
export function flattenVisibleCanonicalNavLeaves(sections: NavSection[]): CanonicalNavLeaf[] {
  const leaves: CanonicalNavLeaf[] = [];
  for (const section of sections) {
    for (const item of section.items) {
      leaves.push({ key: item.key, label: item.label, href: item.href, parentKey: null });
      for (const child of item.children ?? []) {
        leaves.push({
          key: child.key,
          label: child.label,
          href: child.href,
          parentKey: item.key,
        });
      }
    }
  }
  return leaves;
}

function collectReachableKeysFromModel(model: AppNavigationModel): Set<string> {
  const keys = new Set<string>();
  for (const domain of model.domains) {
    keys.add(domain.id);
    for (const secondary of resolveDomainSecondaryNavItems(domain)) {
      keys.add(secondary.key);
    }
    for (const dest of domain.destinations) {
      keys.add(dest.key);
      for (const child of dest.children ?? []) {
        keys.add(child.key);
      }
    }
  }
  return keys;
}

export type NavigationCompletenessReport = {
  canonicalVisibleDestinations: number;
  reachableDestinations: number;
  orphanedDestinations: string[];
};

/**
 * Ensures every permission-visible canonical nav leaf remains reachable through the domain model
 * (primary domains, domain secondary row, module-local children, or global menu tree).
 */
export function auditNavigationCompleteness(
  sections: NavSection[],
  model: AppNavigationModel,
): NavigationCompletenessReport {
  const leaves = flattenVisibleCanonicalNavLeaves(sections);
  const reachable = collectReachableKeysFromModel(model);
  const orphaned = leaves.filter((leaf) => !reachable.has(leaf.key)).map((leaf) => leaf.key);
  return {
    canonicalVisibleDestinations: leaves.length,
    reachableDestinations: leaves.length - orphaned.length,
    orphanedDestinations: orphaned,
  };
}

export type PrimaryDomainPresentation = {
  inlineDomains: NavigationDomain[];
  overflowDomains: NavigationDomain[];
};

/**
 * Splits domains for the desktop primary row. Promotes the active domain into the inline set
 * when it would otherwise only appear under Mehr.
 */
export function resolvePrimaryDomainPresentation(
  domains: NavigationDomain[],
  activeDomainId: AppNavigationDomainId | null,
  maxInlineDomains: number,
): PrimaryDomainPresentation {
  if (domains.length <= maxInlineDomains) {
    return { inlineDomains: domains, overflowDomains: [] };
  }

  const sorted = [...domains].sort(
    (a, b) => a.priority - b.priority || a.sortOrder - b.sortOrder,
  );

  let inline = sorted.slice(0, maxInlineDomains);
  let overflow = sorted.slice(maxInlineDomains);

  if (activeDomainId && overflow.some((d) => d.id === activeDomainId)) {
    const active = overflow.find((d) => d.id === activeDomainId)!;
    const demotable = [...inline]
      .filter((d) => d.id !== activeDomainId)
      .sort((a, b) => b.priority - a.priority || b.sortOrder - a.sortOrder)[0];
    if (demotable) {
      inline = inline.filter((d) => d.id !== demotable.id);
      overflow = overflow.filter((d) => d.id !== activeDomainId);
      inline.push(active);
      overflow.push(demotable);
      inline.sort((a, b) => a.sortOrder - b.sortOrder);
      overflow.sort((a, b) => a.sortOrder - b.sortOrder);
    }
  }

  return { inlineDomains: inline, overflowDomains: overflow };
}

export function selectMobileBottomDomains(
  model: AppNavigationModel,
  activeDomainId: AppNavigationDomainId | null,
  maxItems = 3,
): NavigationDomain[] {
  const byPriority = [...model.domains].sort(
    (a, b) => a.priority - b.priority || a.sortOrder - b.sortOrder,
  );
  const picked: NavigationDomain[] = [];
  for (const domain of byPriority) {
    if (picked.length >= maxItems) break;
    picked.push(domain);
  }
  if (activeDomainId && !picked.some((d) => d.id === activeDomainId)) {
    const active = model.domains.find((d) => d.id === activeDomainId);
    if (active && picked.length >= maxItems) {
      picked[picked.length - 1] = active;
    } else if (active) {
      picked.push(active);
    }
  }
  return picked.slice(0, maxItems);
}

/** @deprecated Use selectMobileBottomDomains */
export function selectMobileBottomPrimaryItems(
  model: AppNavigationModel,
  activePrimaryKey: string | null,
  maxItems = 3,
): AppNavigationPrimaryItem[] {
  return selectMobileBottomDomains(model, activePrimaryKey as AppNavigationDomainId | null, maxItems).map(
    domainToLegacyPrimary,
  );
}

export const SEASON_CARRY_PREFIXES = [
  "/dashboard",
  "/dashboard/seasons",
  "/dashboard/planner",
  "/dashboard/teams",
  "/dashboard/events",
] as const;

export function shouldCarrySeasonQuery(href: string): boolean {
  return SEASON_CARRY_PREFIXES.some(
    (prefix) =>
      href === prefix ||
      href.startsWith(`${prefix}/`) ||
      href.startsWith(`${prefix}?`),
  );
}

export function buildNavigationHref(baseHref: string, season: string | null): string {
  if (!season || !shouldCarrySeasonQuery(baseHref)) return baseHref;
  const [withoutHash, hash] = baseHref.split("#", 2);
  const [pathname, query] = withoutHash!.split("?", 2);
  const params = new URLSearchParams(query);
  if (!params.has("season")) params.set("season", season);
  return `${pathname}?${params.toString()}${hash === undefined ? "" : "#"+hash}`;
}
