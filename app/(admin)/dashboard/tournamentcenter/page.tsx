import { notFound } from "next/navigation";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import { parseMonthParam } from "@/lib/matchcenter/month-range";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { getTeamsListDataCached } from "@/lib/server/request-cache";
import {
  createAdminServerTimer,
  isScePerfTimingEnabled,
  logAdminServerTiming,
} from "@/lib/planning-hub/admin-server-timing";
import { listTournaments } from "@/lib/tournaments/tournament-service";
import { normalizeTournamentActionFilter } from "@/lib/tournaments/view-model";
import {
  normalizeTournamentAgeFilter,
  normalizeTournamentCategoryFilter,
  normalizeTournamentLocationFilter,
  normalizeTournamentOwnOnlyFilter,
  normalizeTournamentPublicOnlyFilter,
  normalizeTournamentStatusFilter,
  normalizeTournamentTeamFilter,
  normalizeTournamentListView,
  resolveTournamentTimeScopeFromParams,
  toTournamentTeamOptions,
} from "@/lib/tournaments/navigation";
import {
  normalizeTournamentGroupMode,
  normalizeTournamentSortMode,
} from "@/lib/tournaments/workspace-view-model";
import TournamentCenterWorkspace from "@/components/admin/tournamentcenter/TournamentCenterWorkspace";
import TurniereManagementHeaderMenu from "@/components/admin/tournamentcenter/TurniereManagementHeaderMenu";
import { PlanningActivitiesPageFrame } from "@/components/admin/planning/PlanningActivitiesPageFrame";
import { buildTurniereManagementWochenplanerHref } from "@/lib/tournaments/management-view";
import SceActivityCreateMenu from "@/components/sce/activity-create/SceActivityCreateMenu";
import { buildSceActivityCreateMenuProps } from "@/lib/sce/activity-create/build-activity-create-menu-props.server";
import { resolveSceActivityCreatePermissionsFromFlags } from "@/lib/sce/activity-create/activity-create-permissions";
import { getTenantClubCrestUrlCached } from "@/lib/server/request-cache";

type TournamentCenterPageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

export default async function TournamentCenterPage({ searchParams }: TournamentCenterPageProps) {
  const perfTimer = isScePerfTimingEnabled()
    ? createAdminServerTimer("tournamentcenter")
    : null;

  const session = await requireAnyPermission([PERMISSIONS.EVENTS_VIEW, PERMISSIONS.EVENTS_MANAGE]);
  perfTimer?.mark("auth-rbac");

  const tenantContext = await getActiveTenant();
  if (!tenantContext || session.user.activeTenantId !== tenantContext.id) {
    notFound();
  }
  perfTimer?.mark("tenant");

  const timezone = tenantContext.timezone ?? "Europe/Zurich";
  const locale = tenantContext.locale ?? "de-CH";
  const userId = session.user.effectiveUserId ?? session.user.id;
  const { platform, tenant } = await getRequestEffectivePermissions(userId, tenantContext.id);
  const rights = new Set([...platform, ...tenant]);
  const canCreate = rights.has(PERMISSIONS.EVENTS_MANAGE);
  const canManageTrainings = rights.has(PERMISSIONS.TRAININGS_MANAGE);

  const params = Object.fromEntries(
    Object.entries((await searchParams) ?? {}).map(([key, value]) => [
      key, Array.isArray(value) ? value[0] : value,
    ]),
  ) as Record<string, string | undefined>;
  const scope = resolveTournamentTimeScopeFromParams({ scope: params.scope, tab: params.tab });
  const actionFilter = scope === "UPCOMING" ? normalizeTournamentActionFilter(params.filter) : "ALLE";
  const group = normalizeTournamentGroupMode(params.group);
  const sort = normalizeTournamentSortMode(params.sort, scope);
  const search = params.q?.trim() ?? "";
  const listView = normalizeTournamentListView(params.view) === "KOMPAKT" ? "KOMPAKT" : "LISTE";

  // Keep independent lookups parallel. Resolve an explicit team before fetching the list.
  const requestedTeam = params.team?.trim();
  const [tenantTeams, unscoped, tenantClubCrestUrl] = await Promise.all([
    getTeamsListDataCached(tenantContext.id),
    requestedTeam ? null : listTournaments(tenantContext.id),
    getTenantClubCrestUrlCached(tenantContext.id),
  ]);
  const activeTeams = tenantTeams.filter((team) => team.isActive);
  const validTeamIds = new Set(activeTeams.map((team) => team.id));
  const teamFilter = normalizeTournamentTeamFilter(params.team, validTeamIds);
  const teamUnavailable = Boolean(requestedTeam && !teamFilter);
  const tournaments = unscoped ?? (teamUnavailable ? [] : await listTournaments(tenantContext.id));
  perfTimer?.mark("tournament-loader-teams");
  const teamOptions = toTournamentTeamOptions(activeTeams);
  const statusFilter = normalizeTournamentStatusFilter(params.status);
  const monthParam = parseMonthParam(params.month) ? params.month!.trim() : null;
  const categoryFilter = normalizeTournamentCategoryFilter(params.category);
  const ageFilter = normalizeTournamentAgeFilter(params.age);
  const locationFilter = normalizeTournamentLocationFilter(params.location);
  const ownOnly = normalizeTournamentOwnOnlyFilter(params.ownership);
  const publicOnly = normalizeTournamentPublicOnlyFilter(params.visibility);

  if (perfTimer) {
    logAdminServerTiming(perfTimer.finish());
  }

  let activityCreateTrigger = null;
  if (canCreate && userId) {
    const permissions = resolveSceActivityCreatePermissionsFromFlags({
      canManageTrainings,
      canManageEvents: canCreate,
    });
    const menuProps = await buildSceActivityCreateMenuProps({
      tenantId: tenantContext.id,
      userId,
      timeZone: timezone,
      tenantClubName: tenantContext.name,
      tenantLogoUrl: tenantClubCrestUrl,
      permissions,
    });
    activityCreateTrigger = <SceActivityCreateMenu {...menuProps} />;
  }

  const wochenplanerHref = buildTurniereManagementWochenplanerHref({ timezone });

  return (
    <PlanningActivitiesPageFrame
      breadcrumbLeaf="Turniere"
      title="Turniere"
      description="Turniere planen, koordinieren und veröffentlichen."
      descriptionTestId="turniere-header-subtitle"
      primaryAction={
        <TurniereManagementHeaderMenu
          canCreate={canCreate}
          wochenplanerHref={wochenplanerHref}
          activityCreateTrigger={activityCreateTrigger}
        />
      }
    >
      <TournamentCenterWorkspace
        hidePageHeader
        tournaments={tournaments}
        scope={scope}
        search={search}
        teamFilter={teamFilter}
        teamUnavailable={teamUnavailable}
        monthParam={monthParam}
        statusFilter={statusFilter}
        actionFilter={actionFilter}
        group={group}
        sort={sort}
        categoryFilter={categoryFilter}
        ageFilter={ageFilter}
        locationFilter={locationFilter}
        ownOnly={ownOnly}
        publicOnly={publicOnly}
        listView={listView}
        teamOptions={teamOptions}
        tenantLogoUrl={tenantClubCrestUrl}
        tenantClubName={tenantContext.name}
        timezone={timezone}
        locale={locale}
        canCreate={canCreate}
        activityCreateTrigger={activityCreateTrigger}
      />
    </PlanningActivitiesPageFrame>
  );
}
