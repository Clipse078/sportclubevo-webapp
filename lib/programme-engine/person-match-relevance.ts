import { prisma } from "@/lib/db/prisma";
import { currentTeamSeasonWhere } from "@/lib/teams/current-season";
import type { MatchcenterMatchSummary } from "@/lib/matchcenter/types";
import { teamSeasonLookupKey } from "@/lib/weekplanner/match-team-season-resolution";
import {
  matchParticipatingCanonicalTeamIds,
} from "./match-team-relevance";
import { buildPersonProgrammeScope, type PersonProgrammeScope } from "./person-programme-scope";
import { personalMatchSourceProof } from "@/lib/matchcenter/personal-match-source-proof";
import { canActorReadEventType, canIncludeEventInPersonalProjection, type PersonalEventProjectionActor } from "@/lib/personal-agenda/event-projection-access";
import { normalizeEventProgrammeStatus } from "@/lib/personal-agenda/programme-status";
import type { PersonalContext } from "@/lib/dashboard/personal-context/types";
import type { PersonalProgrammeItem } from "@/lib/personal-agenda/personal-programme-types";

type CurrentMatchTeamSeason = { id: string; teamId: string; seasonId: string };

type MatchSeasonIdentity = Pick<MatchcenterMatchSummary, "teamId" | "teamSeasonId" | "seasonId"> & {
  home: Pick<MatchcenterMatchSummary["home"], "canonicalTeamId">;
  away: Pick<MatchcenterMatchSummary["away"], "canonicalTeamId">;
};
type LiveMatchRef = { selected: CurrentMatchTeamSeason; proof: string; status: string };

const teamIdentitySelect = {
  id: true, name: true, shortName: true, alternativeName: true, tenantId: true, isActive: true,
  tenant: { select: { status: true } },
} as const;
const currentTeamIdentitySelect = {
  ...teamIdentitySelect,
  teamSeasons: {
    where: { status: "ACTIVE" as const, ...currentTeamSeasonWhere() },
    select: { id: true, teamId: true, seasonId: true },
  },
} as const;
const externalClubSelect = { id: true, name: true, shortName: true, alternativeName: true, logoUrl: true, tenantId: true } as const;
const externalTeamSelect = {
  id: true, name: true, shortName: true, alternativeName: true, logoUrl: true, tenantId: true,
  externalClub: { select: { id: true, logoUrl: true, tenantId: true } },
} as const;

type TeamIdentity = { id: string; tenantId: string | null; isActive: boolean; tenant: { status: string } | null };
function isCurrentTeam(team: TeamIdentity | null, tenantId: string): boolean {
  return team != null && team.tenantId === tenantId && team.isActive && team.tenant?.status === "ACTIVE";
}

/** One live identity batch replaces the old TeamSeason-only check. The
 * original source proof and current authorization must agree; a mapping
 * owned by a different tenant or resolving a foreign team is never authority. */
export async function loadCurrentPersonalMatchRefs(
  actor: PersonalEventProjectionActor,
  ids: readonly string[],
  scope: PersonProgrammeScope,
): Promise<Map<string, LiveMatchRef>> {
  if (!ids.length || !scope.relevantTeamIds.length || !scope.relevantTeamSeasonIds.length ||
    !canActorReadEventType(actor, "MATCH")) return new Map();
  const rows = await prisma.event.findMany({
    where: { tenantId: actor.tenantId, type: "MATCH", id: { in: [...new Set(ids)] } },
    select: {
      id: true, tenantId: true, type: true, teamId: true, teamSeasonId: true, seasonId: true,
      status: true, reviewStage: true, updatedAt: true, homeAway: true, title: true,
      opponentName: true, startAt: true, endAt: true,
      team: { select: currentTeamIdentitySelect },
      teamSeason: { select: {
        id: true, teamId: true, seasonId: true, status: true,
        season: { select: { isActive: true } }, team: { select: teamIdentitySelect },
      } },
      opponentExternalClubId: true, opponentExternalClub: { select: externalClubSelect },
      matchExternalMapping: { select: {
        id: true, tenantId: true, updatedAt: true, provider: true, externalMatchId: true,
        externalSeasonId: true, homeTeamId: true, awayTeamId: true, providerHomeTeamId: true,
        providerAwayTeamId: true, providerHomeTeamName: true, providerAwayTeamName: true,
        homeExternalTeamId: true, awayExternalTeamId: true,
        homeTeam: { select: currentTeamIdentitySelect }, awayTeam: { select: currentTeamIdentitySelect },
        homeExternalTeam: { select: externalTeamSelect }, awayExternalTeam: { select: externalTeamSelect },
      } },
    },
  });
  const result = new Map<string, LiveMatchRef>();
  for (const row of rows) {
    if (!canIncludeEventInPersonalProjection(actor, row)) continue;
    const tenantId = actor.tenantId;
    const mapping = row.matchExternalMapping;
    if (row.teamId && (!isCurrentTeam(row.team, tenantId) || row.team?.id !== row.teamId)) continue;
    if (row.opponentExternalClubId && (!row.opponentExternalClub || row.opponentExternalClub.id !== row.opponentExternalClubId ||
      row.opponentExternalClub.tenantId !== tenantId)) continue;
    if (mapping) {
      if (mapping.tenantId !== tenantId) continue;
      if (mapping.homeTeamId && (!isCurrentTeam(mapping.homeTeam, tenantId) || mapping.homeTeam?.id !== mapping.homeTeamId || mapping.homeExternalTeamId)) continue;
      if (mapping.awayTeamId && (!isCurrentTeam(mapping.awayTeam, tenantId) || mapping.awayTeam?.id !== mapping.awayTeamId || mapping.awayExternalTeamId)) continue;
      if (mapping.homeExternalTeamId && (!mapping.homeExternalTeam || mapping.homeExternalTeam.id !== mapping.homeExternalTeamId ||
        mapping.homeExternalTeam.tenantId !== tenantId || mapping.homeExternalTeam.externalClub.tenantId !== tenantId)) continue;
      if (mapping.awayExternalTeamId && (!mapping.awayExternalTeam || mapping.awayExternalTeam.id !== mapping.awayExternalTeamId ||
        mapping.awayExternalTeam.tenantId !== tenantId || mapping.awayExternalTeam.externalClub.tenantId !== tenantId)) continue;
      // A provider mapping cannot manufacture an unrelated fallback owner.
      if (row.teamId && row.teamId !== mapping.homeTeamId && row.teamId !== mapping.awayTeamId) continue;
    }
    const current = new Map<string, CurrentMatchTeamSeason>();
    for (const team of [row.team, mapping?.homeTeam, mapping?.awayTeam]) {
      if (team && isCurrentTeam(team, tenantId)) {
        for (const pair of team.teamSeasons) if (pair.teamId === team.id) current.set(pair.id, pair);
      }
    }
    if (row.teamSeasonId) {
      const anchor = row.teamSeason;
      if (!anchor || anchor.id !== row.teamSeasonId || anchor.status !== "ACTIVE" || !anchor.season.isActive ||
        !isCurrentTeam(anchor.team, tenantId) || anchor.team.id !== anchor.teamId) continue;
      current.set(anchor.id, { id: anchor.id, teamId: anchor.teamId, seasonId: anchor.seasonId });
    } else if (row.teamId && ![...current.values()].some(pair => pair.teamId === row.teamId && pair.seasonId === row.seasonId)) {
      continue;
    }
    const away = row.homeAway?.trim().toUpperCase() === "AWAY";
    const identity = {
      teamId: row.teamId, teamSeasonId: row.teamSeasonId, seasonId: row.seasonId,
      home: { canonicalTeamId: mapping ? mapping.homeTeamId : away ? null : row.teamId },
      away: { canonicalTeamId: mapping ? mapping.awayTeamId : away ? row.teamId : null },
    };
    const selected = resolvePersonalMatchProgrammeTeamSeason(identity, scope, current);
    const proof = personalMatchSourceProof(row);
    if (selected && proof) result.set(row.id, { selected, proof, status: row.status });
  }
  return result;
}

export function resolveLivePersonalMatchRef(
  match: MatchcenterMatchSummary,
  current: ReadonlyMap<string, LiveMatchRef>,
): LiveMatchRef | null {
  const ref = current.get(match.id);
  return ref && match.programmeScopeProof === ref.proof ? ref : null;
}

/** A legacy or changed cached match must not disclose its old presentation. */
export async function filterMatchProgrammeItemsForLiveActor(
  items: PersonalProgrammeItem[], context: PersonalContext, permissionKeys: readonly string[],
): Promise<PersonalProgrammeItem[]> {
  const candidates = items.filter(item => item.sourceType === "MATCH");
  if (!candidates.length) return items;
  const prefix = "event:";
  const refs = await loadCurrentPersonalMatchRefs(
    { tenantId: context.tenantId, userId: context.userId, permissionKeys: [...permissionKeys] },
    candidates.flatMap(item => item.id.startsWith(prefix) && item.matchScopeProof ? [item.id.slice(prefix.length)] : []),
    buildPersonProgrammeScope(context),
  );
  return items.filter(item => {
    if (item.sourceType !== "MATCH") return true;
    if (!item.id.startsWith(prefix) || !item.programmeScopeTeamId || !item.matchScopeProof) return false;
    const ref = refs.get(item.id.slice(prefix.length));
    return ref != null && ref.selected.teamId === item.programmeScopeTeamId &&
      ref.proof === item.matchScopeProof && normalizeEventProgrammeStatus(ref.status) === item.status &&
      (!item.canonicalPresentation || (item.canonicalPresentation.kind === "MATCH" &&
        item.canonicalPresentation.resourceKey === item.id));
  });
}

/** Match the actor's exact active team-season, not just a reusable Team id.
 * An explicit anchor must be consistent with the actual owner and season;
 * never fall back to another season when an explicit anchor conflicts.
 * Provider matches without an anchor can use the existing season + canonical
 * participating-side identity. This is not a new participation grant.
 */
export function resolvePersonalMatchProgrammeTeamSeason(
  match: MatchSeasonIdentity,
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
