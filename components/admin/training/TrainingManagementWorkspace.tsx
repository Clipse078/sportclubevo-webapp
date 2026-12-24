import type { ReactNode } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { ArchiveSceIcon } from "@/components/icons/domain-sce-icon-components";
import { Suspense } from "react";
import { cn } from "@/lib/cn";
import PlanningManagementPageHeader from "@/components/admin/planning/PlanningManagementPageHeader";
import PlanningManagementOperationalSummary from "@/components/admin/planning/PlanningManagementOperationalSummary";
import { buildTrainingOperationalSummaryItems } from "@/lib/training/training-operational-summary";
import { SceDenseToolbar } from "@/components/sce/dense/SceDenseToolbar";
import {
  PLANNING_WORKSPACE_MAIN_RAIL_GRID,
  PLANNING_WORKSPACE_RAIL_ASIDE,
  PLANNING_WORKSPACE_RAIL_STACK } from "@/components/admin/planning/planning-management-layout";
import TrainingManagementToolbar from "./TrainingManagementToolbar";
import TrainingManagementSortControl from "./TrainingManagementSortControl";
import TrainingManagementPagination from "./TrainingManagementPagination";
import TrainingSeriesManagementRow from "./TrainingSeriesManagementRow";
import TrainingManagementFilterRail from "./TrainingManagementFilterRail";
import TrainingComposerDraftList, {
  type TrainingComposerDraftListItem,
} from "./TrainingComposerDraftList";
import type { TrainingSeriesManagementRow as SeriesRow } from "@/lib/training/management-series-view";
import type { TrainingSeriesManagementSort } from "@/lib/training/management-series-view";
import { buildTrainingManagementPaginationNavigation } from "@/lib/training/management-pagination";
import { buildTrainingSeriesWochenplanerHref } from "@/lib/training/wochenplaner-deep-links";

type TeamOption = { id: string; label: string };

type PaginationMeta = {
  page: number;
  pageCount: number;
  rangeStart: number;
  rangeEnd: number;
  totalCount: number;
};

type TrainingKpis = {
  active: number;
  inactive: number;
  archived: number;
  total: number;
};

type Props = {
  canCreate: boolean;
  canManage: boolean;
  canDelete: boolean;
  isCoordinator: boolean;
  locale: string;
  timezone: string;
  wochenplanerHref: string;
  seriesRows: SeriesRow[];
  teamOptions: TeamOption[];
  pagination: PaginationMeta;
  sort: TrainingSeriesManagementSort;
  kpis: TrainingKpis;
  filters: {
    seriesSearch?: string;
    seriesTeam?: string;
    seriesStatus?: string;
    archived?: boolean;
  };
  archivedCount: number;
  teamHrefByValue: Record<string, string>;
  statusHrefByValue: Record<string, string>;
  resetFiltersHref: string;
  archiveToggleHref?: string;
  createTrigger?: ReactNode;
  activityCreateQuickAccessTrigger?: ReactNode;
  composerDrafts?: TrainingComposerDraftListItem[];
  hidePlanningPageHeader?: boolean;
};

const LIST_HEADER =
  "hidden @[56rem]/training:grid @[56rem]/training:grid-cols-[minmax(0,1.85fr)_minmax(7.5rem,0.9fr)_minmax(7.75rem,0.85fr)_minmax(0,1.15fr)_minmax(5.75rem,0.75fr)_3rem] @[56rem]/training:gap-x-4 border-b border-[var(--border)]/60 bg-[color-mix(in_srgb,var(--sce-surface-dense)_92%,var(--surface-2)_8%)] px-4 py-2.5 text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-[var(--muted)]";

function hasActiveFilters(filters: Props["filters"]): boolean {
  return Boolean(filters.seriesSearch?.trim() || filters.seriesTeam || filters.seriesStatus || filters.archived);
}

export default function TrainingManagementWorkspace({
  canCreate,
  canManage,
  canDelete,
  isCoordinator: _isCoordinator,
  locale: _locale,
  timezone,
  wochenplanerHref,
  seriesRows,
  teamOptions,
  pagination,
  sort,
  kpis,
  filters,
  archivedCount,
  teamHrefByValue,
  statusHrefByValue,
  resetFiltersHref,
  archiveToggleHref: archiveHref,
  createTrigger,
  activityCreateQuickAccessTrigger: _activityCreateQuickAccessTrigger,
  composerDrafts = [],
  hidePlanningPageHeader = false,
}: Props) {
  void _activityCreateQuickAccessTrigger;
  void _isCoordinator;
  void _locale;

  const archiveToggleHref = archiveHref ?? (filters.archived ? "/dashboard/training" : "/dashboard/training?archived=1");
  const filteredEmpty = pagination.totalCount === 0 && hasActiveFilters(filters);
  const paginationNavigation = buildTrainingManagementPaginationNavigation(
    filters,
    sort,
    pagination.page,
    pagination.pageCount,
  );

  const operationalSummary = buildTrainingOperationalSummaryItems(kpis, {
    archiveToggleHref,
    archivedView: Boolean(filters.archived),
  });

  return (
    <div className="w-full space-y-4" data-testid="training-management-workspace">
      {hidePlanningPageHeader ? null : (
        <PlanningManagementPageHeader
          breadcrumbLeaf="Trainings"
          title="Trainings"
          subtitle="Trainings verwalten und im Wochenplaner koordinieren."
          subtitleTestId="training-header-subtitle"
          actions={
            <>
              {archivedCount > 0 || filters.archived ? (
                <Link
                  href={archiveToggleHref}
                  className="fca-button-secondary inline-flex items-center gap-1.5 text-sm"
                  data-testid="training-archive-toggle"
                >
                  <ArchiveSceIcon className="h-4 w-4" />
                  {filters.archived ? "Archiv ausblenden" : `Archiv einblenden (${archivedCount})`}
                </Link>
              ) : null}
              {canCreate ? (
                createTrigger ?? (
                  <Link
                    href="/dashboard/training/new"
                    className="fca-button-primary inline-flex items-center gap-1.5 text-sm"
                    data-testid="training-create-link"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Training erstellen
                  </Link>
                )
              ) : null}
            </>
          }
        />
      )}

      <TrainingComposerDraftList drafts={composerDrafts} />

      {operationalSummary.length > 0 ? (
        <PlanningManagementOperationalSummary
          items={operationalSummary}
          testId="training-operational-summary"
        />
      ) : null}

      <div className={PLANNING_WORKSPACE_MAIN_RAIL_GRID}>
        <aside
          className={cn(PLANNING_WORKSPACE_RAIL_ASIDE, PLANNING_WORKSPACE_RAIL_STACK, "min-[105rem]:col-start-2 min-[105rem]:row-start-1")}
          data-testid="training-management-rail"
        >
          <TrainingManagementFilterRail
            archived={filters.archived}
            searching={Boolean(filters.seriesSearch?.trim())}
            resetHref={resetFiltersHref}
            teamValue={filters.seriesTeam}
            statusValue={filters.seriesStatus}
            teamOptions={teamOptions}
            teamHrefByValue={teamHrefByValue}
            statusHrefByValue={statusHrefByValue}
          />
        </aside>
        <div className="min-w-0 space-y-4 min-[105rem]:col-start-1 min-[105rem]:row-start-1">
          <SceDenseToolbar
            className="rounded-xl border border-[var(--sce-surface-border)] bg-[var(--sce-surface-dense)]/40 py-3 [&_input]:min-h-11 [&_button]:min-h-11"
            data-testid="training-operational-toolbar"
          >
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <Suspense fallback={null}>
                <TrainingManagementToolbar
                  key={JSON.stringify([filters.archived, filters.seriesTeam, filters.seriesStatus, sort, pagination.page])}
                  searchValue={filters.seriesSearch}
                  archived={filters.archived}
                />
              </Suspense>
              <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 lg:justify-end">
                <p role="status" className="shrink-0 text-sm font-semibold tabular-nums text-[var(--foreground)]" data-testid="training-result-count">
                  {pagination.totalCount}{" "}
                  {pagination.totalCount === 1 ? "Team" : "Teams"}
                </p>
                <Suspense fallback={null}>
                  <TrainingManagementSortControl value={sort} archived={filters.archived} />
                </Suspense>
                <Link
                  href={wochenplanerHref}
                  className="inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-semibold text-[var(--sce-primary)] hover:underline focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]"
                  data-testid="training-toolbar-wochenplaner"
                >
                  Wochenplaner
                </Link>
              </div>
            </div>
          </SceDenseToolbar>

          <div
            className="@container/training min-w-0 overflow-hidden rounded-xl border border-[var(--sce-surface-border)] bg-[var(--sce-surface-dense)]"
            data-testid="training-list"
          >
            <div className={LIST_HEADER}>
              <span>Training</span>
              <span>Trainingstage</span>
              <span>Zeit</span>
              <span>Anlage</span>
              <span>Status</span>
              <span className="sr-only">Aktionen</span>
            </div>

            {seriesRows.length === 0 ? (
              <div className="px-4 py-10 text-center">
                {filteredEmpty ? (
                  <>
                    <p className="text-sm font-medium text-[var(--foreground)]">Keine Trainings gefunden</p>
                    <p className="mt-1 text-sm text-[var(--muted)]">Passe Suche oder Filter an.</p>
                    <Link href={resetFiltersHref} className="mt-2 inline-flex min-h-11 items-center rounded-lg font-semibold focus-visible:outline-2 text-sm text-[var(--sce-primary)] hover:underline">
                      Filter zurücksetzen
                    </Link>
                  </>
                ) : (
                  <>
                    <p className="text-sm font-medium text-[var(--foreground)]">Noch keine Trainings</p>
                    <p className="mt-1 text-sm text-[var(--muted)]">
                      {canCreate ? "Erstelle das erste Training oder plane es direkt im Wochenplaner." : "Für diese Ansicht liegen keine Trainings vor."}
                    </p>
                  </>
                )}
              </div>
            ) : (
              <>
                {seriesRows.map((row) => (
                  <TrainingSeriesManagementRow
                    key={row.teamSeasonId}
                    row={row}
                    wochenplanerHref={buildTrainingSeriesWochenplanerHref({
                      teamSeasonId: row.teamSeasonId,
                      timezone })}
                    canManage={canManage}
                    canDelete={canDelete}
                  />
                ))}
                <TrainingManagementPagination
                  page={pagination.page}
                  pageCount={pagination.pageCount}
                  rangeStart={pagination.rangeStart}
                  rangeEnd={pagination.rangeEnd}
                  totalCount={pagination.totalCount}
                  navigation={paginationNavigation}
                />
              </>
            )}
          </div>
        </div>

      </div>
    </div>
  );
}
