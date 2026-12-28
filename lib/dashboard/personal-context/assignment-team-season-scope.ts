import type { PersonalTeamRelationship } from "./types";

/** The caller selects only live current team seasons and active tenant-owned
 * rooted placements. Match exact recorded season and org; no season fallback. */
export function currentAssignmentTeamSeasonId(row: {
  teamId: string | null;
  seasonId: string | null;
  orgUnitId: string;
  team: { teamSeasons: readonly { id: string; seasonId: string; orgUnits: readonly { orgUnitId: string }[] }[] } | null;
}): string | undefined {
  if (!row.teamId || !row.seasonId) return undefined;
  return row.team?.teamSeasons.find(season => season.seasonId === row.seasonId &&
    season.orgUnits.some(placement => placement.orgUnitId === row.orgUnitId))?.id;
}

export function collectTeamSeasonIdsFromRelationships(
  teams: readonly PersonalTeamRelationship[],
): string[] {
  const ids = new Set<string>();
  for (const team of teams) {
    for (const teamSeasonId of team.teamSeasonIds) {
      ids.add(teamSeasonId);
    }
  }
  return [...ids];
}
