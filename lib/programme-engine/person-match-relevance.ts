import { prisma } from "@/lib/db/prisma";
import { currentTeamSeasonWhere } from "@/lib/teams/current-season";
import type { MatchcenterMatchSummary } from "@/lib/matchcenter/types";
import { teamSeasonLookupKey } from "@/lib/weekplanner/match-team-season-resolution";
import {
  matchParticipatingCanonicalTeamIds,
} from "./match-team-relevance";
import type { PersonProgrammeScope } from "./person-programme-scope";

type CurrentMatchTeamSeason = { id: string; teamId: string; seasonId: string };

/** One current tenant-owned identity batch replaces the legacy season lookup
 * for PERSON only. Explicit anchors are verified even when the actor is
 * allocated to the other canonical participating team.
 */
export async function loadCurrentPersonalMatchTeamSeasons(
  tenantId: string,
  matches: readonly MatchcenterMatchSummary[],
  scope: PersonProgrammeScope,
): Promise<ReadonlyMap<string, CurrentMatchTeamSeason>> {
  const relevantTeams = new Set(scope.relevantTeamIds);
  if (!relevantTeams.size || !scope.relevantTeamSeasonIds.length) return new Map();
  const candidates = matches.filter(match => match.tenantId === tenantId &&
    matchParticipatingCanonicalTeamIds(match).some(id => relevantTeams.has(id)));
  if (!candidates.length) return new Map();
  const ids = new Set(scope.relevantTeamSeasonIds);
  for (const match of candidates) {
    if (match.teamSeasonId) ids.add(match.teamSeasonId);
  }
  const rows = await prisma.teamSeason.findMany({
    where: {
      id: { in: [...ids] }, status: "ACTIVE", ...currentTeamSeasonWhere(),
      team: { tenantId, isActive: true, tenant: { status: "ACTIVE" } },
    },
    select: { id: true, teamId: true, seasonId: true },
  });
  return new Map(rows.map(row => [row.id, row]));
}

/** Match the actor's exact active team-season, not just a reusable Team id.
 * An explicit anchor must be consistent with the actual owner and season;
 * never fall back to another season when an explicit anchor conflicts.
 * Provider matches without an anchor can use the existing season + canonical
 * participating-side identity. This is not a new participation grant.
 */
export function resolvePersonalMatchProgrammeTeamSeason(
  match: MatchcenterMatchSummary,
  scope: PersonProgrammeScope,
  current: ReadonlyMap<string, CurrentMatchTeamSeason>,
): CurrentMatchTeamSeason | null {
  const participants = new Set(matchParticipatingCanonicalTeamIds(match));
  const ownerId = match.teamId?.trim() || null;
  const anchorId = match.teamSeasonId?.trim() || null;
  let seasonId = match.seasonId?.trim() || null;
  if (ownerId && !participants.has(ownerId)) return null;
  if (anchorId) {
    const anchor = current.get(anchorId);
    if (!anchor || !participants.has(anchor.teamId) ||
      (ownerId && anchor.teamId !== ownerId) ||
      (seasonId && anchor.seasonId !== seasonId)) return null;
    seasonId = anchor.seasonId;
  }
  if (!seasonId) return null;
  const allowedTeams = new Set(scope.relevantTeamIds);
  for (const id of scope.relevantTeamSeasonIds) {
    const row = current.get(id);
    if (row && row.seasonId === seasonId && allowedTeams.has(row.teamId) && participants.has(row.teamId) &&
      (!anchorId || (row.teamId !== (ownerId ?? current.get(anchorId)?.teamId) || row.id === anchorId))) {
      return row;
    }
  }
  return null;
}

export function isMatchRelevantToPersonProgrammeScope(
  match: MatchcenterMatchSummary,
  scope: PersonProgrammeScope,
  current: ReadonlyMap<string, CurrentMatchTeamSeason>,
): boolean {
  return resolvePersonalMatchProgrammeTeamSeason(match, scope, current) !== null;
}

/** Lookup rows for all relevant teams on matches they participate in (SFV null teamSeasonId). */
export function programmeMatchTeamSeasonLookupKeysForPersonScope(
  matches: readonly MatchcenterMatchSummary[],
  relevantTeamIds: readonly string[],
): Array<{ teamId: string; seasonId: string }> {
  const relevant = new Set(relevantTeamIds);
  const seen = new Set<string>();
  const keys: Array<{ teamId: string; seasonId: string }> = [];

  for (const match of matches) {
    const seasonId = match.seasonId?.trim();
    if (!seasonId) continue;
    for (const teamId of matchParticipatingCanonicalTeamIds(match)) {
      if (!relevant.has(teamId)) continue;
      const key = teamSeasonLookupKey(teamId, seasonId);
      if (seen.has(key)) continue;
      seen.add(key);
      keys.push({ teamId, seasonId });
    }
  }

  return keys;
}
