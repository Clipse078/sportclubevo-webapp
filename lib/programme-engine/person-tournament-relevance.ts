import { prisma } from "@/lib/db/prisma";
import { canActorReadEventType, canIncludeEventInPersonalProjection, type PersonalEventProjectionActor } from "@/lib/personal-agenda/event-projection-access";
import { currentTeamSeasonWhere } from "@/lib/teams/current-season";
import type { listTournaments } from "@/lib/tournaments/tournament-service";
import { buildPersonProgrammeScope, type PersonProgrammeScope } from "./person-programme-scope";
import type { PersonalContext } from "@/lib/dashboard/personal-context/types";
import type { PersonalProgrammeItem } from "@/lib/personal-agenda/personal-programme-types";
import { normalizeEventProgrammeStatus } from "@/lib/personal-agenda/programme-status";

type TournamentRow = Awaited<ReturnType<typeof listTournaments>>[number];
type CurrentSeasonPair = { id: string; teamId: string; seasonId: string };
type TeamIdentity = { id: string; name: string; tenantId: string | null; isActive: boolean; tenant: { status: string } | null };
type CurrentTeamIdentity = TeamIdentity & { teamSeasons: CurrentSeasonPair[] };
type LiveTournamentRef = {
  teamId: string | null;
  teamSeasonId: string | null;
  seasonId: string | null;
  status: string;
  reviewStage: string;
  selected: CurrentSeasonPair;
  ownerTeamVisible: boolean;
  visibleTeamNames: string[];
  visibleParticipants: { id: string; teamId: string; teamName: string }[];
};

function isCurrentTeam(team: TeamIdentity | null, tenantId: string): team is TeamIdentity {
  return team != null && team.tenantId === tenantId && team.isActive && team.tenant?.status === "ACTIVE";
}

const teamIdentitySelect = {
  id: true, name: true, tenantId: true, isActive: true, tenant: { select: { status: true } },
} as const;
const currentTeamIdentitySelect = {
  ...teamIdentitySelect,
  teamSeasons: {
    where: { status: "ACTIVE" as const, ...currentTeamSeasonWhere() },
    select: { id: true, teamId: true, seasonId: true },
  },
} as const;

/** A single live, identity-only tournament batch. Tenant-owned participants
 * are seasonal, independent of the legacy primary team's display label.
 * Exact legacy team + season is informational only, not response authority.
 */
export async function loadCurrentPersonalTournamentRefs(
  actor: PersonalEventProjectionActor,
  tournamentIds: readonly string[],
  scope: PersonProgrammeScope,
): Promise<Map<string, LiveTournamentRef>> {
  if (!tournamentIds.length || !scope.relevantTeamIds.length || !scope.relevantTeamSeasonIds.length ||
    !canActorReadEventType(actor, "TOURNAMENT")) return new Map();
  const teams = new Set(scope.relevantTeamIds);
  const seasons = new Set(scope.relevantTeamSeasonIds);
  const rows = await prisma.event.findMany({
    where: { tenantId: actor.tenantId, id: { in: [...new Set(tournamentIds)] }, type: "TOURNAMENT" },
    select: {
      id: true, tenantId: true, teamId: true, teamSeasonId: true, seasonId: true, type: true, status: true, reviewStage: true,
      team: { select: currentTeamIdentitySelect },
      teamSeason: { select: {
        id: true, teamId: true, seasonId: true, status: true,
        season: { select: { isActive: true } }, team: { select: teamIdentitySelect },
      } },
      tournamentParticipants: {
        where: {
          tenantId: actor.tenantId, teamId: { in: [...teams] },
          externalTeamId: null, externalClubId: null, manualLabel: null,
        },
        select: { id: true, team: { select: currentTeamIdentitySelect } },
      },
    },
  });
  const result = new Map<string, LiveTournamentRef>();
  for (const row of rows) {
    if (!canIncludeEventInPersonalProjection(actor, row)) continue;
    let seasonId = row.seasonId;
    let owner: CurrentSeasonPair | undefined;
    let ownerName: string | undefined;
    if (row.teamSeasonId) {
      const anchor = row.teamSeason;
      if (!anchor || anchor.id !== row.teamSeasonId || anchor.status !== "ACTIVE" || !anchor.season.isActive ||
        !isCurrentTeam(anchor.team, actor.tenantId) || anchor.team.id !== anchor.teamId ||
        (row.teamId && row.teamId !== anchor.teamId) || (seasonId && seasonId !== anchor.seasonId)) continue;
      seasonId = anchor.seasonId;
      owner = anchor;
      ownerName = anchor.team.name;
    } else if (row.teamId) {
      // Preserve legitimate historical display-only pairs, not unresolved or
      // former-season associations. An explicit conflicting anchor never falls back.
      if (!seasonId || !isCurrentTeam(row.team, actor.tenantId) || row.team.id !== row.teamId) continue;
      owner = row.team.teamSeasons.find(entry => entry.teamId === row.teamId && entry.seasonId === seasonId);
      if (!owner) continue;
      ownerName = row.team.name;
    }
    if (!seasonId) continue;
    const allowed = (entry: CurrentSeasonPair) => teams.has(entry.teamId) && seasons.has(entry.id);
    const ownerTeamVisible = owner != null && allowed(owner);
    const candidates: CurrentSeasonPair[] = owner && ownerTeamVisible ? [owner] : [];
    const visibleTeamNames = new Set<string>();
    const visibleParticipants: LiveTournamentRef["visibleParticipants"] = [];
    if (ownerTeamVisible && ownerName) visibleTeamNames.add(ownerName.trim());
    for (const participant of row.tournamentParticipants) {
      const team: CurrentTeamIdentity | null = participant.team;
      if (!isCurrentTeam(team, actor.tenantId)) continue;
      const eligible = team.teamSeasons.filter(entry => entry.teamId === team.id && entry.seasonId === seasonId && allowed(entry));
      if (!eligible.length) continue;
      candidates.push(...eligible);
      visibleTeamNames.add(team.name.trim());
      visibleParticipants.push({ id: participant.id, teamId: team.id, teamName: team.name.trim() });
    }
    const selected = candidates[0];
    if (selected) result.set(row.id, {
      teamId: row.teamId, teamSeasonId: row.teamSeasonId, seasonId: row.seasonId, status: row.status, reviewStage: row.reviewStage,
      selected: { id: selected.id, teamId: selected.teamId, seasonId: selected.seasonId },
      ownerTeamVisible, visibleTeamNames: [...visibleTeamNames], visibleParticipants,
    });
  }
  return result;
}

/** Reconcile the current scope against the source projection; never relabel
 * a stale owner/participant as a different authorised team.
 */
export function resolvePersonalTournamentProgrammeTeamSeason(
  tournament: TournamentRow,
  current: ReadonlyMap<string, LiveTournamentRef>,
): CurrentSeasonPair | null {
  const ref = current.get(tournament.id);
  if (!ref || (tournament.team?.id ?? null) !== ref.teamId ||
    (tournament.teamSeasonId ?? null) !== ref.teamSeasonId ||
    (tournament.season?.id ?? null) !== ref.seasonId || tournament.status !== ref.status || tournament.reviewStage !== ref.reviewStage) return null;
  return ref.selected.id === ref.teamSeasonId ||
    (ref.ownerTeamVisible && tournament.team?.id === ref.selected.teamId) ||
    tournament.participants.some(participant => participant.kind === "TEAM" &&
      participant.team?.id === ref.selected.teamId && ref.visibleParticipants.some(row => row.id === participant.id && row.teamId === participant.team?.id))
    ? ref.selected : null;
}

/** Personal cards do not enumerate unrelated own-club teams or corrupt
 * foreign participants. The organisation-wide tournament planner is unchanged.
 */
export function restrictPersonalTournamentPresentation(
  tournament: TournamentRow,
  current: ReadonlyMap<string, LiveTournamentRef>,
): TournamentRow {
  const ref = current.get(tournament.id);
  const participantsById = new Map(ref?.visibleParticipants.map(row => [row.id, row]) ?? []);
  return {
    ...tournament,
    team: ref?.ownerTeamVisible && tournament.team && ref.visibleTeamNames.includes(tournament.team.name.trim()) ? tournament.team : null,
    participants: tournament.participants.filter(participant => {
      const current = participantsById.get(participant.id);
      return participant.kind === "TEAM" && current != null && participant.team?.id === current.teamId &&
        participant.team.name.trim() === current.teamName;
    }),
  };
}

export function isTournamentRelevantToPersonProgrammeScope(
  tournament: TournamentRow,
  current: ReadonlyMap<string, LiveTournamentRef>,
): boolean {
  return resolvePersonalTournamentProgrammeTeamSeason(tournament, current) != null;
}

/** Cached presentation is not authority: check the live seasonal tournament
 * and original displayed team before permitting each stored row.
 */
export async function filterTournamentProgrammeItemsForLiveActor(
  items: PersonalProgrammeItem[],
  context: PersonalContext,
  permissionKeys: readonly string[],
): Promise<PersonalProgrammeItem[]> {
  const candidates = items.filter(item => item.sourceType === "TOURNAMENT");
  if (!candidates.length) return items;
  const prefix = "event:";
  const refs = await loadCurrentPersonalTournamentRefs(
    { tenantId: context.tenantId, userId: context.userId, permissionKeys: [...permissionKeys] },
    candidates.flatMap(item => item.id.startsWith(prefix) ? [item.id.slice(prefix.length)] : []),
    buildPersonProgrammeScope(context),
  );
  return items.filter(item => {
    if (item.sourceType !== "TOURNAMENT") return true;
    if (!item.id.startsWith(prefix) || !item.programmeScopeTeamId) return false;
    const ref = refs.get(item.id.slice(prefix.length));
    if (!ref || ref.selected.teamId !== item.programmeScopeTeamId ||
      normalizeEventProgrammeStatus(ref.status) !== item.status) return false;
    const canonical = item.canonicalPresentation;
    if (canonical && canonical.kind !== "TOURNAMENT") return false;
    const displayedNames = [
      item.teamName, item.activityPresentation?.team?.name,
      canonical?.hauptteam?.name, ...(canonical?.ownTeams ?? []),
    ].filter((name): name is string => Boolean(name));
    return displayedNames.every(name => ref.visibleTeamNames.includes(name.trim()));
  });
}
