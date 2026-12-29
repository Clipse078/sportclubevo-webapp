import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { teamSeasonLookupKey } from "@/lib/weekplanner/match-team-season-resolution";
import type { WeekplannerItem, WeekplannerMatchItem } from "@/lib/weekplanner/types";

type EventOwnership = {
  readonly infoboardVisible: boolean;
  readonly teamId?: string | null;
  readonly teamSeasonId?: string | null;
  readonly seasonId?: string | null;
};
type OwnedEvent = {
  teamSeasonId: string | null;
  teamId: string | null;
  seasonId: string | null;
};

function inferMatchHomeTeam(item: WeekplannerMatchItem) {
  if (item.homeSide?.isOwnTeam && item.homeSide.canonicalTeamId) return item.homeSide.canonicalTeamId;
  if (item.awaySide?.isOwnTeam && item.awaySide.canonicalTeamId) return item.awaySide.canonicalTeamId;
  return null;
}

function eventOwner(item: WeekplannerItem, event: EventOwnership): OwnedEvent | null {
  if (item.type !== "MATCH" && item.type !== "TOURNAMENT") return null;
  if (event.teamSeasonId) {
    // A canonical seasonal owner is required when supplied, but conflicting
    // compatibility pointers cannot authorise a potentially different team.
    return { teamSeasonId: event.teamSeasonId, seasonId: event.seasonId ?? null, teamId: event.teamId ?? null };
  }

  const teamId = event.teamId || (item.type === "MATCH" ? inferMatchHomeTeam(item) : null);
  const teamSeasonId = item.type === "MATCH" ? item.teamSeasonId ?? null : null;
  if (!teamId && !teamSeasonId) return null;
  return { teamSeasonId, teamId, seasonId: event.seasonId ?? null };
}

export async function readInfoboardEventTeamSeasons(tenantId: string, owners: readonly OwnedEvent[]) {
  const ids = new Set<string>();
  const teams = new Set<string>();
  const seasons = new Set<string>();
  for (const owner of owners) {
    if (owner.teamSeasonId) {
      ids.add(owner.teamSeasonId);
    } else if (owner.teamId && owner.seasonId) {
      teams.add(owner.teamId);
      seasons.add(owner.seasonId);
    }
  }
  const clauses: Prisma.TeamSeasonWhereInput[] = [];
  if (ids.size) clauses.push({ id: { in: [...ids] } });
  if (teams.size) clauses.push({ teamId: { in: [...teams] }, seasonId: { in: [...seasons] } });
  if (!clauses.length) return [];

  return prisma.teamSeason.findMany({
    where: {
      status: "ACTIVE",
      infoboardVisible: true,
      team: { tenantId, isActive: true, infoboardVisible: true, tenant: { status: "ACTIVE" } },
      OR: clauses,
    },
    select: { id: true, teamId: true, seasonId: true, tournamentOnly: true },
  });
}

export async function filterInfoboardTeamEvents(
  tenantId: string,
  items: readonly WeekplannerItem[],
  policies: ReadonlyMap<string, EventOwnership>,
  readSeasons = readInfoboardEventTeamSeasons,
): Promise<readonly WeekplannerItem[]> {
  const owners = new Map<string, OwnedEvent>();
  for (const item of items) {
    if (item.type !== "MATCH" && item.type !== "TOURNAMENT") continue;
    const policy = policies.get(item.eventId);
    if (!policy?.infoboardVisible) continue;
    const owner = eventOwner(item, policy);
    if (owner) owners.set(item.id, owner);
  }
  if (!owners.size) return items;

  const seasons = await readSeasons(tenantId, [...owners.values()]);
  const byId = new Map(seasons.map(row => [row.id, row]));
  const byTeamSeason = new Map(seasons.map(row => [teamSeasonLookupKey(row.teamId, row.seasonId), row]));
  return items.filter(item => {
    const owner = owners.get(item.id);
    if (!owner) return true;
    const proof = owner.teamSeasonId
      ? byId.get(owner.teamSeasonId)
      : owner.teamId && owner.seasonId
        ? byTeamSeason.get(teamSeasonLookupKey(owner.teamId, owner.seasonId))
        : undefined;
    return Boolean(proof &&
      (!owner.teamId || owner.teamId === proof.teamId) &&
      (!owner.seasonId || owner.seasonId === proof.seasonId) &&
      (item.type !== "MATCH" || !proof.tournamentOnly));
  });
}
