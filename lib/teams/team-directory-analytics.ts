import { activeRootedOrgUnits } from "@/lib/org/active-unit-tree";
import { scopedSeasonPlacements, type OwnedLink } from "@/lib/org/season-placement-privacy";

export const ANALYTICS_TEAM_LIMIT = 500;
export const ANALYTICS_UNIT_LIMIT = 300;
type Unit = { id: string; name: string; parentId: string | null; status: string; archivedAt: Date | null };
export type AnalyticsSource = {
  teamId: string; orgUnits: OwnedLink[];
  websiteVisible: boolean; infoboardVisible: boolean;
  team: { websiteVisible: boolean; infoboardVisible: boolean };
  _count: { playerSquadMembers: number; staffAssignments: number; trainerTeamMembers: number };
};
type TeamMetrics = {
  teamId: string; unitId: string | null; roster: number; staff: number; trainerAccess: number;
  website: boolean; infoboard: boolean;
};
export type OrganisationMetric = { id: string; name: string; teams: number; roster: number; staff: number };
export type DirectoryAnalytics = {
  ok: true; teams: TeamMetrics[]; groups: OrganisationMetric[]; unassigned: { teams: number; roster: number; staff: number };
  totals: { teams: number; roster: number; staff: number; trainerAccess: number; website: number; infoboard: number };
} | { ok: false; reason: "limit" | "integrity" };

function validCount(n: number) { return Number.isSafeInteger(n) && n >= 0; }

/** Only primary, same-tenant, active rooted placements contribute to the
 * organisation chart. Secondary assignments are never counted twice. */
export function buildTeamDirectoryAnalytics(tenantId: string, units: readonly Unit[], sources: readonly AnalyticsSource[]): DirectoryAnalytics {
  if (units.length > ANALYTICS_UNIT_LIMIT || sources.length > ANALYTICS_TEAM_LIMIT) return { ok: false, reason: "limit" };
  if (new Set(units.map(unit => unit.id)).size !== units.length ||
      new Set(sources.map(row => row.teamId)).size !== sources.length) return { ok: false, reason: "integrity" };
  const groups = new Map(activeRootedOrgUnits(units).map(unit => [unit.id, { id:unit.id, name:unit.name, teams:0, roster:0, staff:0 }]));
  const unassigned = { teams:0, roster:0, staff:0 };
  const totals = { teams:0, roster:0, staff:0, trainerAccess:0, website:0, infoboard:0 };
  const teams: TeamMetrics[] = [];
  for (const source of sources) {
    const roster = source._count.playerSquadMembers, staff = source._count.staffAssignments, trainerAccess = source._count.trainerTeamMembers;
    if (![roster, staff, trainerAccess].every(validCount)) return { ok:false,reason:"integrity" };
    const placements = scopedSeasonPlacements(tenantId, source.orgUnits);
    const primary = placements.orgUnits.filter(link => link.isPrimary);
    const group = !placements.ownershipConflict && primary.length === 1 ? groups.get(primary[0].orgUnitId) : undefined;
    const metrics = group ?? unassigned;
    metrics.teams++; metrics.roster += roster; metrics.staff += staff;
    const website = source.websiteVisible && source.team.websiteVisible;
    const infoboard = source.infoboardVisible && source.team.infoboardVisible;
    teams.push({ teamId:source.teamId, unitId:group?.id ?? null, roster, staff, trainerAccess, website, infoboard });
    totals.teams++; totals.roster += roster; totals.staff += staff; totals.trainerAccess += trainerAccess;
    totals.website += Number(website); totals.infoboard += Number(infoboard);
  }
  if (!Object.values(totals).every(validCount)) return { ok:false,reason:"integrity" };
  return { ok:true, teams, groups:[...groups.values()].filter(group=>group.teams>0)
    .sort((a,b)=>b.roster-a.roster||a.name.localeCompare(b.name,"de-CH")||a.id.localeCompare(b.id)),
    unassigned,totals };
}
