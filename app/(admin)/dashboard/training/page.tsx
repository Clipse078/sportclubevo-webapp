import { TrainingMoveQueue } from "@/components/admin/training/TrainingMoves";
import { notFound, redirect } from "next/navigation";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { hasPermission } from "@/lib/permissions/has-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { listTrainingSeries } from "@/lib/training/training-service";
import {
  createAdminServerTimer,
  isScePerfTimingEnabled,
  logAdminServerTiming,
} from "@/lib/planning-hub/admin-server-timing";
import { TRAINING_DEFAULT_TIMEZONE } from "@/lib/training/date-range";
import { buildWochenplanerResourcesHrefFromLegacyTrainingParams } from "@/lib/planning-hub/training-planungsraster-redirect";
import { buildTrainingResourcesWochenplanerHref } from "@/lib/training/wochenplaner-deep-links";
import {
  buildNormalizedTrainingManagementHref,
  isLegacyTrainingCalendarUrl,
} from "@/lib/training/legacy-training-url";
import {
  buildTrainingSeriesManagementRows,
  filterTrainingSeriesManagementRows,
  paginateTrainingSeriesManagementRows,
  parseTrainingSeriesManagementSort,
  sortTrainingSeriesManagementRows,
  type TrainingSeriesManagementFilters,
} from "@/lib/training/management-series-view";
import { attachTrainingManagementActivityPresentations } from "@/lib/sporting-activity-presentation/management-adapters";
import {
  listTeamSeasonDisplayNamesForManagement,
  listTeamSeasonFilterOptions,
} from "@/lib/training/management-data";
import { listAllocationsGroupedBySeries } from "@/lib/training/training-allocation-service";
import Link from "next/link";
import { ArchiveSceIcon } from "@/components/icons/domain-sce-icon-components";
import TrainingManagementWorkspace from "@/components/admin/training/TrainingManagementWorkspace";
import { PlanningActivitiesPageFrame } from "@/components/admin/planning/PlanningActivitiesPageFrame";
import SceActivityCreateMenu from "@/components/sce/activity-create/SceActivityCreateMenu";
import { buildTrainingFilterHrefMaps } from "@/lib/training/management-navigation";
import { listTrainingComposerDraftsForManagementView } from "@/lib/training/composer/list-composer-drafts-for-management-view";
import { buildSceActivityCreateMenuProps } from "@/lib/sce/activity-create/build-activity-create-menu-props.server";
import { resolveSceActivityCreatePermissionsFromFlags } from "@/lib/sce/activity-create/activity-create-permissions";
import { getTenantClubCrestUrlCached } from "@/lib/server/request-cache";

type TrainingPageSearchParams = {
  tab?: string;
  archived?: string;
  view?: string;
  month?: string;
  week?: string;
  day?: string;
  filter?: string;
  category?: string;
  facility?: string;
  team?: string;
  conflicts?: string;
  seriesSearch?: string;
  seriesTeam?: string;
  seriesStatus?: string;
  seriesSort?: string;
  page?: string;
  sessionSearch?: string;
  sessionTeam?: string;
  sessionStatus?: string;
  sessionsPage?: string;
};

type Props = {
  searchParams?: Promise<TrainingPageSearchParams>;
};

function parseSeriesStatusFilter(raw: string | undefined, showArchived: boolean): TrainingSeriesManagementFilters["status"] {
  const value = raw?.trim().toUpperCase();
  if (value === "ALL") return "ALL";
  if (value === "ACTIVE") return "ACTIVE";
  if (value === "INACTIVE") return "INACTIVE";
  if (value === "ARCHIVED") return "ARCHIVED";
  return showArchived ? "ALL" : "ACTIVE_ONLY";
}

export default async function TrainingCenterPage({ searchParams }: Props) {
  const perfTimer = isScePerfTimingEnabled() ? createAdminServerTimer("training") : null;

  const session = await requireAnyPermission([
    PERMISSIONS.TRAININGS_VIEW,
    PERMISSIONS.TRAININGS_MANAGE,
    PERMISSIONS.TRAININGS_DELETE,
  ]);
  perfTimer?.mark("auth-rbac");

  const tenantContext = await getActiveTenant();
  if (!tenantContext) notFound();
  perfTimer?.mark("tenant");

  const canManage = hasPermission(session, PERMISSIONS.TRAININGS_MANAGE);
  const canManageEvents = hasPermission(session, PERMISSIONS.EVENTS_MANAGE);
  const canCreate = canManage || hasPermission(session, PERMISSIONS.TRAININGS_VIEW);
  const canDelete = hasPermission(session, PERMISSIONS.TRAININGS_DELETE);
  const params: TrainingPageSearchParams = searchParams ? await searchParams : {};
  const timezone = tenantContext.timezone ?? TRAINING_DEFAULT_TIMEZONE;
  const locale = tenantContext.locale ?? "de-CH";

  if (params.tab === "planungsraster") {
    redirect(
      buildWochenplanerResourcesHrefFromLegacyTrainingParams({
        day: params.day,
        week: params.week,
        facility: params.facility,
        team: params.team,
        conflicts: params.conflicts,
        category: params.category,
        timezone,
      }),
    );
  }

  if (isLegacyTrainingCalendarUrl(params)) {
    redirect(
      buildNormalizedTrainingManagementHref({
        archived: params.archived,
        seriesSearch: params.seriesSearch,
        seriesTeam: params.seriesTeam,
        seriesStatus: params.seriesStatus,
      }),
    );
  }

  const showArchived = params.archived === "1";

  const [allSeries, allocationsBySeries, teamOptions, tenantClubCrestUrl] = await Promise.all([
    listTrainingSeries(tenantContext.id, { includeArchived: true }),
    listAllocationsGroupedBySeries(tenantContext.id),
    listTeamSeasonFilterOptions(tenantContext.id),
    getTenantClubCrestUrlCached(tenantContext.id),
  ]);
  perfTimer?.mark("training-core-queries");

  const displayedSeries = showArchived
    ? allSeries
    : allSeries.filter((series) => series.status !== "ARCHIVED");
  const archivedCount = allSeries.filter((series) => series.status === "ARCHIVED").length;
  const activeCount = allSeries.filter((series) => series.status === "ACTIVE").length;
  const inactiveCount = allSeries.filter((series) => series.status === "INACTIVE").length;
  const trainingKpis = {
    active: activeCount,
    inactive: inactiveCount,
    archived: archivedCount,
    total: allSeries.length,
  };

  const teamSeasonIds = [...new Set(displayedSeries.map((series) => series.teamSeasonId))];
  const teamDisplayNameByTeamSeasonId = await listTeamSeasonDisplayNamesForManagement(
    tenantContext.id,
    teamSeasonIds,
  );
  perfTimer?.mark("training-team-labels");

  const teamLabelByTeamSeasonId = new Map(teamOptions.map((team) => [team.id, team.label]));

  const seriesManagementRows = attachTrainingManagementActivityPresentations(
    buildTrainingSeriesManagementRows({
      series: displayedSeries,
      tenantName: tenantContext.name,
      teamDisplayNameByTeamSeasonId,
      teamLabelByTeamSeasonId,
      allocationsBySeriesId: allocationsBySeries,
    }),
    tenantContext.name,
    tenantClubCrestUrl,
  );

  const filteredSeriesRows = filterTrainingSeriesManagementRows(seriesManagementRows, {
    search: params.seriesSearch,
    teamSeasonId: params.seriesTeam,
    status: parseSeriesStatusFilter(params.seriesStatus, showArchived),
  });

  const sort = parseTrainingSeriesManagementSort(params.seriesSort);
  const sortedSeriesRows = sortTrainingSeriesManagementRows(filteredSeriesRows, sort);
  const pageNumber = Number.parseInt(params.page ?? "1", 10);
  const pagination = paginateTrainingSeriesManagementRows(sortedSeriesRows, pageNumber);

  if (perfTimer) {
    logAdminServerTiming(perfTimer.finish());
  }

  const filterBase = {
    archived: showArchived,
    seriesSearch: params.seriesSearch,
    seriesTeam: params.seriesTeam,
    seriesStatus: params.seriesStatus,
    seriesSort: params.seriesSort,
  };
  const { teamHrefByValue, statusHrefByValue, resetFiltersHref } = buildTrainingFilterHrefMaps(
    "/dashboard/training",
    filterBase,
    teamOptions.map((team) => team.id),
  );

  const composerDrafts = canManage
    ? await listTrainingComposerDraftsForManagementView(tenantContext.id)
    : [];

  const userId = session.user?.effectiveUserId ?? session.user?.id;
  let createTrigger = undefined;
  let activityCreateQuickAccessTrigger = undefined;
  if (canManage && userId) {
    const permissions = resolveSceActivityCreatePermissionsFromFlags({
      canManageTrainings: canManage,
      canManageEvents,
    });
    const menuProps = await buildSceActivityCreateMenuProps({
      tenantId: tenantContext.id,
      userId,
      timeZone: timezone,
      tenantClubName: tenantContext.name,
      tenantLogoUrl: tenantClubCrestUrl,
      permissions,
    });
    createTrigger = <SceActivityCreateMenu {...menuProps} />;
    activityCreateQuickAccessTrigger = (
      <SceActivityCreateMenu {...menuProps} presentation="quick-access" />
    );
  }

  const archiveToggleHref = showArchived ? "/dashboard/training" : "/dashboard/training?archived=1";

  return (
    <PlanningActivitiesPageFrame
      breadcrumbLeaf="Trainings"
      title="Trainings"
      description="Trainings verwalten und im Wochenplaner koordinieren."
      descriptionTestId="training-header-subtitle"
      primaryAction={
        <>
          {archivedCount > 0 ? (
            <Link
              href={archiveToggleHref}
              className="fca-button-secondary inline-flex items-center gap-1.5 text-sm"
              data-testid="training-archive-toggle"
            >
              <ArchiveSceIcon className="h-4 w-4" />
              {showArchived ? "Archiv ausblenden" : `Archiv (${archivedCount})`}
            </Link>
          ) : null}
          {canCreate
            ? createTrigger ?? (
                <Link
                  href="/dashboard/training/new"
                  className="fca-button-primary inline-flex items-center gap-1.5 text-sm"
                  data-testid="training-create-link"
                >
                  Training erstellen
                </Link>
              )
            : null}
        </>
      }
    >
      {(canManage || hasPermission(session, PERMISSIONS.PLANNING_ALLOCATIONS_MANAGE)) && <><a className="inline-flex min-h-11 items-center text-sm font-semibold" href="/dashboard/spielbetrieb/anfragen">Spielbetrieb · Alle Anfragen</a><TrainingMoveQueue /></>}
      <TrainingManagementWorkspace
        hidePlanningPageHeader
        composerDrafts={composerDrafts}
        createTrigger={createTrigger}
        activityCreateQuickAccessTrigger={activityCreateQuickAccessTrigger}
        canCreate={canCreate}
        canManage={canManage}
        canDelete={canDelete}
        isCoordinator={canManage}
        locale={locale}
        timezone={timezone}
        wochenplanerHref={buildTrainingResourcesWochenplanerHref({ timezone })}
        seriesRows={pagination.rows}
        teamOptions={teamOptions}
        pagination={{
          page: pagination.page,
          pageCount: pagination.pageCount,
          rangeStart: pagination.rangeStart,
          rangeEnd: pagination.rangeEnd,
          totalCount: pagination.totalCount,
        }}
        sort={sort}
        kpis={trainingKpis}
        archivedCount={archivedCount}
        teamHrefByValue={teamHrefByValue}
        statusHrefByValue={statusHrefByValue}
        resetFiltersHref={resetFiltersHref}
        filters={{
          seriesSearch: params.seriesSearch,
          seriesTeam: params.seriesTeam,
          seriesStatus: params.seriesStatus,
          archived: showArchived,
        }}
      />
    </PlanningActivitiesPageFrame>
  );
}
