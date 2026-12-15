import Link from "next/link";
import type { ReactNode } from "react";
import type { FacilityGroup } from "@/components/admin/training/FacilityResourceSelector";
import type { MatchcenterMatchSummary } from "@/lib/matchcenter/types";
import type {
  MatchcenterActionFilter,
  MatchcenterTab,
  MatchcenterWochenplanFilter,
} from "@/lib/matchcenter/view-model";
import {
  buildMatchcenterHref,
  normalizeSpieleStatusMask,
  type MatchcenterTeamOption,
  type SpieleHomeAwayFilter,
  type SpieleListView,
  type SpieleStatusMaskKey,
} from "@/lib/matchcenter/navigation";
import {
  deriveSpieleManagementPresentation,
  parseSpieleManagementSort,
} from "@/lib/matchcenter/management-view";
import { buildSpieleManagementWochenplanerHref } from "@/lib/matchcenter/wochenplaner-deep-links";
import MatchcenterReconciliationPanel from "./MatchcenterReconciliationPanel";
import SpieleManagementToolbar from "./SpieleManagementToolbar";
import SpieleManagementStatusStrip from "./SpieleManagementStatusStrip";
import { SceDenseToolbar } from "@/components/sce/dense/SceDenseToolbar";
import SpieleManagementUpcomingList from "./SpieleManagementUpcomingList";
import SpieleManagementResultRow from "./SpieleManagementResultRow";
import SpieleManagementHeaderMenu from "./SpieleManagementHeaderMenu";
import SpieleManagementMonthCalendar from "./SpieleManagementMonthCalendar";
import SpieleManagementSpielplanPanel from "./SpieleManagementSpielplanPanel";
import type { SpielplanMonthChip, SpielplanungPaginationState } from "@/lib/matchcenter/spielplan-schedule-scope";
import SpieleManagementFilterRail from "./SpieleManagementFilterRail";
import { cn } from "@/lib/cn";
import { sceActivityCardListContainerProps } from "@/lib/sporting-activity-presentation/canonical/activity-card-full-width-list-contract";
import {
  SPIELE_WORKSPACE_MAIN_RAIL_GRID,
  SPIELE_WORKSPACE_RAIL_ASIDE,
  SPIELE_WORKSPACE_RAIL_STACK,
} from "./spiele-management-layout";

export type MatchcenterMonthWindowLike = {
  param: string;
  label: string;
  previousParam: string;
  nextParam: string;
};

type Props = {
  matches: MatchcenterMatchSummary[];
  tab: MatchcenterTab;
  actionFilter: MatchcenterActionFilter;
  wochenplanFilter: MatchcenterWochenplanFilter;
  teamFilter: string | null;
  teamOptions: MatchcenterTeamOption[];
  /** Mini-calendar navigation month (`cal` URL param). */
  calendarMonthWindow: MatchcenterMonthWindowLike;
  /** Resultate tab query month (always set). */
  resultateMonthParam: string;
  /** Spielplanung list filter month (null = Alle). */
  spielplanungListMonthFilter?: string | null;
  spielplanMatches?: MatchcenterMatchSummary[];
  resultateMonthMatches?: MatchcenterMatchSummary[];
  spielplanungPagination?: SpielplanungPaginationState;
  spielplanMonthChipsFromScope?: SpielplanMonthChip[];
  scheduleScopeLabel?: string;
  scheduleScopeSource?: string;
  scopeFrom?: string | null;
  scopeTo?: string | null;
  basePath?: string;
  timezone?: string;
  locale?: string;
  canManage?: boolean;
  canManageOperationalAllocations?: boolean;
  pitchHallFacilityGroups?: FacilityGroup[];
  dressingRoomFacilityGroups?: FacilityGroup[];
  currentMonthParam?: string;
  tenantLogoUrl?: string | null;
  tenantClubName?: string | null;
  searchQuery?: string;
  sortParam?: string | null;
  homeAwayFilter?: SpieleHomeAwayFilter;
  listView?: SpieleListView;
  competitionFilter?: string | null;
  venueFilter?: string | null;
  statusMask?: readonly SpieleStatusMaskKey[] | null;
  activityCreateTrigger?: ReactNode;
  activityCreateQuickAccessTrigger?: ReactNode;
  hidePageHeader?: boolean;
  spieldetailsTeamId?: string | null;
};

type DomainTab = {
  key: string;
  label: string;
  href?: string;
  disabled?: boolean;
};

const DOMAIN_TABS: DomainTab[] = [
  { key: "spielplanung", label: "Spielplanung" },
  { key: "resultate", label: "Resultate" },
  { key: "statistiken", label: "Statistiken", disabled: true },
  { key: "kalender", label: "Kalender", disabled: true },
  { key: "ressourcen", label: "Ressourcen", disabled: true },
  { key: "archiv", label: "Archiv", disabled: true },
];

function buildHref(
  basePath: string,
  params: {
    tab: MatchcenterTab;
    month?: string | null;
    calendarMonth?: string | null;
    actionFilter: MatchcenterActionFilter;
    wochenplanFilter: MatchcenterWochenplanFilter;
    teamFilter: string | null;
    search?: string;
    sort?: string | null;
    homeAwayFilter?: SpieleHomeAwayFilter;
    listView?: SpieleListView;
    competitionFilter?: string | null;
    venueFilter?: string | null;
    statusMask?: readonly SpieleStatusMaskKey[];
  },
): string {
  return buildMatchcenterHref(basePath, params);
}

function toggleStatusMask(
  current: readonly SpieleStatusMaskKey[],
  key: SpieleStatusMaskKey,
): SpieleStatusMaskKey[] {
  const set = new Set(current);
  if (set.has(key)) set.delete(key);
  else set.add(key);
  if (set.size === 0) return ["anstehend", "offen", "bereit"];
  return [...set];
}

export default function SpieleManagementWorkspace({
  matches,
  tab,
  actionFilter,
  wochenplanFilter,
  teamFilter,
  teamOptions,
  calendarMonthWindow,
  resultateMonthParam,
  spielplanungListMonthFilter = null,
  spielplanMatches = matches,
  resultateMonthMatches = matches,
  spielplanungPagination = {
    total: 0,
    hasMore: false,
    loadedCount: 0,
    limit: 100,
  },
  spielplanMonthChipsFromScope = [],
  scheduleScopeLabel = "",
  scheduleScopeSource = "season",
  scopeFrom = null,
  scopeTo = null,
  basePath = "/dashboard/matchcenter",
  timezone = "Europe/Zurich",
  locale = "de-CH",
  canManage = false,
  canManageOperationalAllocations = false,
  pitchHallFacilityGroups = [],
  dressingRoomFacilityGroups = [],
  currentMonthParam,
  tenantLogoUrl = null,
  tenantClubName = null,
  searchQuery = "",
  sortParam = null,
  homeAwayFilter = "ALLE",
  listView = "LISTE",
  competitionFilter = null,
  venueFilter = null,
  statusMask: statusMaskProp = null,
  activityCreateTrigger = null,
  activityCreateQuickAccessTrigger: _activityCreateQuickAccessTrigger = null,
  hidePageHeader = false,
  spieldetailsTeamId = null,
}: Props) {
  void _activityCreateQuickAccessTrigger;
  const statusMask = statusMaskProp ?? normalizeSpieleStatusMask(undefined, actionFilter);

  const parsedSort = parseSpieleManagementSort(sortParam);
  const sort =
    sortParam != null
      ? parsedSort
      : tab === "RESULTATE"
        ? "KICKOFF_DESC"
        : "KICKOFF_ASC";

  const {
    viewModel,
    spielplanungRows,
    spielplanungDayGroups,
    spielplanungMonthGroups,
    spielplanMonthChips,
    resultateMatches,
    resultateGroups,
    competitionOptions,
    venueOptions,
    statusCounts,
    matchDayKeys,
  } = deriveSpieleManagementPresentation(matches, {
    tab,
    searchQuery,
    sort,
    statusMask,
    homeAwayFilter,
    competitionFilter,
    venueFilter,
    locale,
    timezone,
    wochenplanFilter,
    teamFilter,
    spielplanungListMonthFilter,
    calendarMonthParam: calendarMonthWindow.param,
  });

  const wochenplanerHref = buildSpieleManagementWochenplanerHref({ timezone });
  const kalenderPlannerHref = buildSpieleManagementWochenplanerHref({
    timezone,
  });

  const listMonthForHref =
    tab === "SPIELPLANUNG" ? spielplanungListMonthFilter : resultateMonthParam;

  const navParams = {
    tab,
    month: listMonthForHref,
    calendarMonth: calendarMonthWindow.param,
    actionFilter,
    wochenplanFilter,
    teamFilter,
    search: searchQuery,
    sort: sortParam,
    homeAwayFilter,
    listView,
    competitionFilter,
    venueFilter,
    statusMask,
  };

  const todayHref = currentMonthParam
    ? buildHref(basePath, {
        ...navParams,
        calendarMonth: currentMonthParam,
      })
    : undefined;

  const summaryMetrics =
    tab === "SPIELPLANUNG"
      ? [
          {
            key: "anstehend",
            label: "Anstehend",
            value: viewModel.kpis.anstehend,
            tone: "default" as const,
            hint: spielplanungListMonthFilter ? "im gefilterten Monat" : "im Spielplan",
            "data-testid": "matchcenter-kpi-anstehend",
          },
          {
            key: "offen",
            label: "Offen",
            value: viewModel.kpis.offen,
            tone: "amber" as const,
            hint: "Vorbereitung unvollständig",
            href: buildHref(basePath, {
              ...navParams,
              actionFilter: "OFFEN",
              statusMask: ["offen"],
            }),
            active: actionFilter === "OFFEN",
            "data-testid": "matchcenter-kpi-offen",
          },
          {
            key: "bereit",
            label: "Bereit",
            value: viewModel.kpis.bereit,
            tone: "emerald" as const,
            hint: "spielbereit",
            href: buildHref(basePath, {
              ...navParams,
              actionFilter: "ERLEDIGT",
              statusMask: ["bereit"],
            }),
            active: actionFilter === "ERLEDIGT",
            "data-testid": "matchcenter-kpi-bereit",
          },
        ]
      : [
          {
            key: "anstehend",
            label: "Anstehend",
            value: viewModel.kpis.anstehend,
            tone: "muted" as const,
            href: buildHref(basePath, { ...navParams, tab: "SPIELPLANUNG" }),
            "data-testid": "matchcenter-kpi-anstehend",
          },
          {
            key: "resultate",
            label: "Resultate",
            value: viewModel.kpis.resultate,
            tone: "default" as const,
            "data-testid": "matchcenter-kpi-resultate",
          },
        ];

  const filteredEmpty =
    (tab === "SPIELPLANUNG" && spielplanungRows.length === 0) ||
    (tab === "RESULTATE" && resultateMatches.length === 0);
  const hasSearch = Boolean(searchQuery.trim());

  const resetHref = buildHref(basePath, {
    tab,
    month: tab === "SPIELPLANUNG" ? null : resultateMonthParam,
    calendarMonth: calendarMonthWindow.param,
    actionFilter: "ALLE",
    wochenplanFilter: "ALLE",
    teamFilter: null,
    search: "",
    sort: null,
    homeAwayFilter: "ALLE",
    listView: "LISTE",
    competitionFilter: null,
    venueFilter: null,
    statusMask: ["anstehend", "offen", "bereit"],
  });

  const statusToggleHrefs: Record<SpieleStatusMaskKey, string> = {
    anstehend: buildHref(basePath, {
      ...navParams,
      statusMask: toggleStatusMask(statusMask, "anstehend"),
      actionFilter: "ALLE",
    }),
    offen: buildHref(basePath, {
      ...navParams,
      statusMask: toggleStatusMask(statusMask, "offen"),
      actionFilter: "ALLE",
    }),
    bereit: buildHref(basePath, {
      ...navParams,
      statusMask: toggleStatusMask(statusMask, "bereit"),
      actionFilter: "ALLE",
    }),
    abgesagt: buildHref(basePath, {
      ...navParams,
      statusMask: toggleStatusMask(statusMask, "abgesagt"),
      actionFilter: "ALLE",
    }),
  };

  const listeHref = buildHref(basePath, { ...navParams, listView: "LISTE" });
  const kompaktHref = buildHref(basePath, { ...navParams, listView: "KOMPAKT" });
  const kalenderHref = buildHref(basePath, { ...navParams, listView: "KALENDER" });

  function hrefForActionFilter(next: MatchcenterActionFilter): string {
    let nextMask: SpieleStatusMaskKey[] = ["anstehend", "offen", "bereit"];
    if (next === "OFFEN") nextMask = ["offen"];
    if (next === "ERLEDIGT") nextMask = ["bereit"];
    return buildHref(basePath, { ...navParams, actionFilter: next, statusMask: nextMask });
  }

  const actionFilterHrefs: Record<MatchcenterActionFilter, string> = {
    ALLE: hrefForActionFilter("ALLE"),
    OFFEN: hrefForActionFilter("OFFEN"),
    ERLEDIGT: hrefForActionFilter("ERLEDIGT"),
  };

  const competitionHrefByValue: Record<string, string> = {
    "": buildHref(basePath, { ...navParams, competitionFilter: null }),
    ...Object.fromEntries(
      competitionOptions.map((label) => [
        label,
        buildHref(basePath, { ...navParams, competitionFilter: label }),
      ]),
    ),
  };

  const teamHrefByValue: Record<string, string> = {
    "": buildHref(basePath, { ...navParams, teamFilter: null }),
    ...Object.fromEntries(
      teamOptions.map((team) => [
        team.id,
        buildHref(basePath, { ...navParams, teamFilter: team.id }),
      ]),
    ),
  };

  const venueHrefByValue: Record<string, string> = {
    "": buildHref(basePath, { ...navParams, venueFilter: null }),
    ...Object.fromEntries(
      venueOptions.map((label) => [
        label,
        buildHref(basePath, { ...navParams, venueFilter: label }),
      ]),
    ),
  };

  return (
    <div className="w-full space-y-4" data-testid="spiele-management-workspace">
      {hidePageHeader ? null : (
        <header className="space-y-3 border-b border-[var(--border)] pb-4">
          <p className="text-xs text-[var(--muted)]">
            <span>Planung</span>
            <span className="mx-1.5 text-[var(--border-strong)]">›</span>
            <span className="text-[var(--text-2)]">Spiele</span>
          </p>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 space-y-1">
              <h1 className="text-[1.625rem] font-semibold leading-tight tracking-tight text-[var(--foreground)]">
                Spiele
              </h1>
              <p className="text-sm text-[var(--text-2)]" data-testid="spiele-header-subtitle">
                Zentrale Spielplanung und operative Matchvorbereitung.
              </p>
            </div>
            <SpieleManagementHeaderMenu
              canManage={canManage}
              wochenplanerHref={wochenplanerHref}
              activityCreateTrigger={activityCreateTrigger}
            />
          </div>
        </header>
      )}

      <nav aria-label="Spiele-Bereiche" className="flex flex-wrap gap-x-5 gap-y-2 border-b border-[var(--border)]/70">
        {DOMAIN_TABS.map((item) => {
          const isResultate = item.key === "resultate";
          const isSpielplanung = item.key === "spielplanung";
          const isActive =
            (isSpielplanung && tab === "SPIELPLANUNG") ||
            (isResultate && tab === "RESULTATE");

          if (item.disabled) {
            return (
              <span
                key={item.key}
                className="cursor-not-allowed border-b-2 border-transparent pb-2.5 text-sm font-medium text-[var(--muted)]/60"
                aria-disabled="true"
                data-testid={`spiele-domain-tab-${item.key}`}
              >
                {item.label}
              </span>
            );
          }

          const href = buildHref(basePath, {
            ...navParams,
            tab: isResultate ? "RESULTATE" : "SPIELPLANUNG",
            month: isResultate ? resultateMonthParam : spielplanungListMonthFilter,
          });

          return (
            <Link
              key={item.key}
              href={href}
              data-testid={`matchcenter-tab-${item.key}`}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "border-b-2 pb-2.5 text-sm font-semibold transition-colors",
                isActive
                  ? "border-[var(--sce-primary)] text-[var(--foreground)]"
                  : "border-transparent text-[var(--muted)] hover:text-[var(--text-2)]",
              )}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className={SPIELE_WORKSPACE_MAIN_RAIL_GRID}>
        <div className="min-w-0 space-y-4">
          <SceDenseToolbar
            className="rounded-xl border border-[var(--sce-surface-border)] bg-[var(--sce-surface-dense)]/40 py-3"
            data-testid="spiele-operational-toolbar"
          >
            <SpieleManagementStatusStrip metrics={summaryMetrics} />
            <SpieleManagementToolbar
              searchValue={searchQuery}
              listView={listView}
              listeHref={listeHref}
              kompaktHref={kompaktHref}
              kalenderHref={kalenderHref}
            />
          </SceDenseToolbar>

          <MatchcenterReconciliationPanel
            rows={viewModel.needsReconciliation}
            locale={locale}
            timezone={timezone}
          />

          {tab === "SPIELPLANUNG" && listView === "KALENDER" ? (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)]/80 px-4 py-8 text-center">
              <p className="text-sm font-medium text-[var(--foreground)]">Kalenderansicht</p>
              <p className="mt-1 text-sm text-[var(--muted)]">
                Die Spielkalender-Ansicht im Wochenplaner bündelt Ressourcen und Termine.
              </p>
              <Link href={kalenderPlannerHref} className="fca-button-primary mt-4 inline-flex text-sm">
                Im Wochenplaner öffnen
              </Link>
            </div>
          ) : tab === "SPIELPLANUNG" ? (
            filteredEmpty ? (
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)]/70 px-4 py-10 text-center">
                <p className="text-sm font-medium text-[var(--foreground)]">Keine Spiele gefunden</p>
                <p className="mt-1 text-sm text-[var(--muted)]">
                  {hasSearch
                    ? "Passe Suche oder Filter an."
                    : spielplanungListMonthFilter
                      ? "Für den gefilterten Monat gibt es keine anstehenden Spiele."
                      : "Keine anstehenden Spiele im geladenen Spielplan."}
                </p>
                {canManage && !hasSearch ? (
                  <Link
                    href={`${basePath}/new`}
                    className="fca-button-primary mt-4 inline-flex text-sm"
                    data-testid="spiele-create-link"
                  >
                    Spiel erstellen
                  </Link>
                ) : null}
              </div>
            ) : (
              <SpieleManagementSpielplanPanel
                basePath={basePath}
                spielplanMatches={spielplanMatches}
                resultateMonthMatches={resultateMonthMatches}
                pagination={spielplanungPagination}
                scheduleScopeLabel={scheduleScopeLabel}
                scheduleScopeSource={scheduleScopeSource}
                scopeFrom={scopeFrom}
                scopeTo={scopeTo}
                tab={tab}
                actionFilter={actionFilter}
                wochenplanFilter={wochenplanFilter}
                teamFilter={teamFilter}
                teamOptions={teamOptions}
                spielplanungListMonthFilter={spielplanungListMonthFilter}
                calendarMonthParam={calendarMonthWindow.param}
                spielplanMonthChipsFromScope={
                  spielplanMonthChipsFromScope.length > 0
                    ? spielplanMonthChipsFromScope
                    : spielplanMonthChips
                }
                locale={locale}
                timezone={timezone}
                tenantLogoUrl={tenantLogoUrl}
                tenantClubName={tenantClubName}
                canManage={canManage}
                canManageOperationalAllocations={canManageOperationalAllocations}
                pitchHallFacilityGroups={pitchHallFacilityGroups}
                dressingRoomFacilityGroups={dressingRoomFacilityGroups}
                searchQuery={searchQuery}
                sortParam={sortParam}
                homeAwayFilter={homeAwayFilter}
                listView={listView}
                competitionFilter={competitionFilter}
                venueFilter={venueFilter}
                statusMask={statusMask}
              />
            )
          ) : filteredEmpty ? (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)]/70 px-4 py-10 text-center">
              <p className="text-sm font-medium text-[var(--foreground)]">Keine Resultate vorhanden</p>
              <p className="mt-1 text-sm text-[var(--muted)]">
                {hasSearch
                  ? "Passe Suche oder Filter an."
                  : "Für den ausgewählten Monat wurden noch keine Spiele abgeschlossen."}
              </p>
            </div>
          ) : (
            <div className="space-y-6" data-testid="matchcenter-resultate-list">
              {resultateGroups.map((group) => (
                <section key={group.dayKey} className="space-y-3">
                  <h2 className="text-xs font-bold uppercase tracking-wide text-[var(--muted)]">
                    {group.label}
                  </h2>
                  <div
                    {...sceActivityCardListContainerProps()}
                    data-testid={`matchcenter-resultate-day-${group.dayKey}`}
                  >
                    {group.rows.map((match) => (
                      <SpieleManagementResultRow
                        key={match.id}
                        match={match}
                        locale={locale}
                        timezone={timezone}
                        tenantLogoUrl={tenantLogoUrl}
                        tenantClubName={tenantClubName}
                        canManage={canManage}
                        spieldetailsTeamId={spieldetailsTeamId}
                        resultateMonthParam={resultateMonthParam}
                      />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>

        <aside
          className={cn(SPIELE_WORKSPACE_RAIL_ASIDE, SPIELE_WORKSPACE_RAIL_STACK)}
          data-testid="spiele-management-rail"
        >
          <SpieleManagementMonthCalendar
            monthParam={calendarMonthWindow.param}
            timezone={timezone}
            matchDayKeys={matchDayKeys}
            todayHref={todayHref}
            previousMonthHref={buildHref(basePath, {
              ...navParams,
              calendarMonth: calendarMonthWindow.previousParam,
            })}
            nextMonthHref={buildHref(basePath, {
              ...navParams,
              calendarMonth: calendarMonthWindow.nextParam,
            })}
          />
          <SpieleManagementFilterRail
            tab={tab}
            basePath={basePath}
            month={tab === "RESULTATE" ? resultateMonthParam : spielplanungListMonthFilter ?? ""}
            actionFilter={actionFilter}
            wochenplanFilter={wochenplanFilter}
            searchValue={searchQuery}
            sortValue={sortParam}
            homeAwayFilter={homeAwayFilter}
            listView={listView}
            teamFilter={teamFilter}
            teamOptions={teamOptions}
            teamHrefByValue={teamHrefByValue}
            competitionFilter={competitionFilter}
            venueFilter={venueFilter}
            statusMask={statusMask}
            competitionOptions={competitionOptions}
            venueOptions={venueOptions}
            statusCounts={statusCounts}
            alleHref={buildHref(basePath, { ...navParams, homeAwayFilter: "ALLE" })}
            heimHref={buildHref(basePath, { ...navParams, homeAwayFilter: "HOME" })}
            auswaertsHref={buildHref(basePath, { ...navParams, homeAwayFilter: "AWAY" })}
            statusToggleHrefs={statusToggleHrefs}
            resetHref={resetHref}
            actionFilterHrefs={actionFilterHrefs}
            competitionHrefByValue={competitionHrefByValue}
            venueHrefByValue={venueHrefByValue}
          />
        </aside>
      </div>
    </div>
  );
}
