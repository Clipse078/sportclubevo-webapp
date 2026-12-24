import { TrainingMoveQueue } from "@/components/admin/training/TrainingMoves";
import { notFound, redirect } from "next/navigation";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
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
import { buildTrainingFilterHrefMaps, buildTrainingManagementHref } from "@/lib/training/management-navigation";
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
  searchParams?: Promise<Partial<Record<keyof TrainingPageSearchParams, string | string[]>>>;
};

function parseSeriesStatusFilter(raw: string | undefined) {
  const value = raw?.trim().toUpperCase();
  if (value === "ACTIVE" || value === "INACTIVE" || value === "ARCHIVED") return value;
  return undefined;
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
  const userId = session.user?.effectiveUserId ?? session.user?.id;
  if (!tenantContext || !userId || session.user.activeTenantId !== tenantContext.id) notFound();
  perfTimer?.mark("tenant");

  // Reuse the same request-scoped resolution as the route gate. A cached
  // manager flag must never cause a viewer to load private composer drafts.
  const rights = await getRequestEffectivePermissions(userId, tenantContext.id);
  const allowed = (key: string) => rights.platform.includes(key) || rights.tenant.includes(key);
  const canManage = allowed(PERMISSIONS.TRAININGS_MANAGE);
  const canManageEvents = allowed(PERMISSIONS.EVENTS_MANAGE);
  const canCreate = canManage || allowed(PERMISSIONS.TRAININGS_VIEW);
  const canDelete = allowed(PERMISSIONS.TRAININGS_DELETE);
  // Next exposes repeated query parameters as arrays. Use the first value,
  // matching URLSearchParams.get and keeping a specific team scoped.
  const raw = await searchParams ?? {};
  const params: TrainingPageSearchParams = Object.fromEntries(
    Object.entries(raw).map(([key, value]) => [key, Array.isArray(value) ? value[0] : value]),
  );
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

  const seriesStatus = parseSeriesStatusFilter(params.seriesStatus);
  const showArchived = params.archived === "1" || seriesStatus === "ARCHIVED";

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

  const seriesManagementRows = buildTrainingSeriesManagementRows({
    series: displayedSeries,
    tenantName: tenantContext.name,
    teamDisplayNameByTeamSeasonId,
    teamLabelByTeamSeasonId,
    allocationsBySeriesId: allocationsBySeries,
  });

  const filteredSeriesRows = filterTrainingSeriesManagementRows(seriesManagementRows, {
    search: params.seriesSearch,
    teamSeasonId: params.seriesTeam,
    status: seriesStatus ?? (showArchived ? "ALL" : "ACTIVE_ONLY"),
  });

  const sort = parseTrainingSeriesManagementSort(params.seriesSort);
  const sortedSeriesRows = sortTrainingSeriesManagementRows(filteredSeriesRows, sort);
  const pageNumber = Number.parseInt(params.page ?? "1", 10);
  const pagination = paginateTrainingSeriesManagementRows(sortedSeriesRows, pageNumber);

  // Filtering, grouping and sorting depend only on management row fields.
  const visibleRows = attachTrainingManagementActivityPresentations(
    pagination.rows,
    tenantContext.name,
    tenantClubCrestUrl,
  );
  perfTimer?.mark("training-visible-cards");

  const filterBase = {
    archived: showArchived,
    seriesSearch: params.seriesSearch,
    seriesTeam: params.seriesTeam,
    seriesStatus,
    seriesSort: sort === "TEAM_ASC" ? undefined : sort,
  };
  // Send one team base link. The client adds the selected team locally.
  const { teamHrefByValue, statusHrefByValue, resetFiltersHref } = buildTrainingFilterHrefMaps(
    "/dashboard/training",
    filterBase,
  );

  const composerDrafts = canManage
    ? await listTrainingComposerDraftsForManagementView(tenantContext.id)
    : [];

  let createTrigger = undefined;
  let activityCreateQuickAccessTrigger = undefined;
  if (canManage) {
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

  const archiveToggleHref = buildTrainingManagementHref("/dashboard/training", {
    ...filterBase,
    archived: !showArchived,
    seriesStatus: seriesStatus === "ARCHIVED" ? undefined : seriesStatus,
  });
  if (perfTimer) logAdminServerTiming(perfTimer.finish());

  return (
    <PlanningActivitiesPageFrame
      breadcrumbLeaf="Trainings"
      title="Trainings"
      description="Trainings verwalten und im Wochenplaner koordinieren."
      descriptionTestId="training-header-subtitle"
      primaryAction={
        <>
          {archivedCount > 0 || showArchived ? (
            <Link
              href={archiveToggleHref}
              className="fca-button-secondary inline-flex items-center gap-1.5 text-sm"
              data-testid="training-archive-toggle"
            >
              <ArchiveSceIcon className="h-4 w-4" />
              {showArchived ? "Archiv ausblenden" : `Archiv einblenden (${archivedCount})`}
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
      {(canManage || allowed(PERMISSIONS.PLANNING_ALLOCATIONS_MANAGE)) && <><a className="inline-flex min-h-11 items-center text-sm font-semibold" href="/dashboard/spielbetrieb/anfragen">Spielbetrieb · Alle Anfragen</a><TrainingMoveQueue /></>}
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
        seriesRows={visibleRows}
        archiveToggleHref={archiveToggleHref}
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
          seriesStatus,
          archived: showArchived,
        }}
      />
    </PlanningActivitiesPageFrame>
  );
}
