import { cache } from "react";
import { notFound } from "next/navigation";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { hasPermission } from "@/lib/permissions/has-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import type { TenantContext } from "@/lib/tenants/context";
import { getTeamDetailData } from "@/lib/teams/queries";
import { formatTeamCompetitionDisplayLabel } from "@/lib/teams/team-competition-display";

export const TEAM_COCKPIT_CATEGORY_LABELS: Record<string, string> = {
  KINDERFUSSBALL: "Kinderfussball",
  JUNIOREN: "Junioren",
  AKTIVE: "Aktive",
  FRAUEN: "Frauen",
  SENIOREN: "Senioren",
  TRAININGSGRUPPE: "Trainingsgruppe",
};

export const TEAM_COCKPIT_PARTICIPATION_TYPE_LABELS: Record<string, string> = {
  COMPETITION: "Wettkampfteam",
  TRAINING: "Trainingsgruppe",
  DEVELOPMENT: "Entwicklungsteam",
  RECREATIONAL: "Freizeitteam",
  OTHER: "Sonstiges",
};

const getCachedTeamDetailData = cache(getTeamDetailData);

export type TeamCockpitTeam = NonNullable<
  Awaited<ReturnType<typeof getTeamDetailData>>
>;

export type TeamCockpitAccess = {
  viewerId: string;
  tenantId: string;
  tenantKey: string;
  tenant: TenantContext;
  team: TeamCockpitTeam;
  canManage: boolean;
  canViewAttendance: boolean;
  canManagePeople: boolean;
  canDelete: boolean;
};

/**
 * Shared Team Cockpit authorization + tenant-scoped team lookup.
 * Nested routes must call this (or layout that calls it) — never bypass.
 */
export async function requireTeamCockpitAccess(
  teamId: string,
): Promise<TeamCockpitAccess> {
  const session = await requireAnyPermission([
    PERMISSIONS.TEAMS_VIEW,
    PERMISSIONS.TEAMS_MANAGE,
    PERMISSIONS.TEAMS_DELETE,
  ]);

  const tenant = await getActiveTenant();
  if (!tenant) {
    notFound();
  }

  const team = await getCachedTeamDetailData(tenant.id, teamId);
  if (!team) {
    notFound();
  }

  const canManage = hasPermission(session, PERMISSIONS.TEAMS_MANAGE);
  // Keep private squad and trainer notes out of the serialized data on every cockpit tab.
  const visibleTeam = canManage ? team : {
    ...team,
    teamSeasons: team.teamSeasons.map(season => ({
      ...season,
      trainerTeamMembers: season.trainerTeamMembers.map(member => ({ ...member, remarks: null })),
      playerSquadMembers: season.playerSquadMembers.map(member => ({ ...member, remarks: null, showInMatchPlan: false })),
    })),
  };

  return {
    viewerId: session.user.effectiveUserId ?? session.user.id,
    tenantId: tenant.id,
    tenantKey: tenant.key,
    tenant,
    team: visibleTeam,
    canManage,
    canViewAttendance: (canManage || hasPermission(session, PERMISSIONS.TEAMS_VIEW)) &&
      team.isActive && team.currentSeasonPublication?.seasonStatus === "ACTIVE",
    canManagePeople: hasPermission(session, PERMISSIONS.PEOPLE_MANAGE),
    canDelete: hasPermission(session, PERMISSIONS.TEAMS_DELETE),
  };
}

export function buildTeamCockpitDisplayTitle(team: TeamCockpitTeam): string {
  return team.displayName ?? team.name;
}

export function buildTeamCockpitMetaLine(team: TeamCockpitTeam): string {
  const categoryLabel =
    TEAM_COCKPIT_CATEGORY_LABELS[team.category] ?? team.category;
  const displayTitle = buildTeamCockpitDisplayTitle(team);
  const activeSeason =
    team.teamSeasons.find((ts) => ts.id === team.currentTeamSeasonId) ?? null;
  const competitionLabel = formatTeamCompetitionDisplayLabel(team.competition);

  return [
    team.shortName && !displayTitle.includes(team.shortName) ? team.shortName : null,
    displayTitle.includes(categoryLabel) ? null : categoryLabel,
    activeSeason?.season.name.replace(/^Season /, "Saison ") ??
      (team.teamSeasons.length > 0
        ? "Keine Saison im aktuellen Geschäftsjahr"
        : "Keine Saison"),
    competitionLabel ?? "Kein Wettbewerb",
  ]
    .filter(Boolean)
    .join(" · ");
}
