import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { activeAudienceUnitWhere } from "@/lib/requirements/requirement-audience-resolvers";
import { scopedSeasonPlacements, seasonPlacementSelect } from "./season-placement-privacy";
import { currentTeamSeasonWhere } from "@/lib/teams/current-season";
import { CURRENT_ROSTER_PLAYER_STATUSES } from "@/lib/teams/player-squad-structural-filter";

function publishedRosterSelect(tenantId: string, take?: number) {
  const person = { tenantId, isActive: true };
  return {
    playerSquadMembers: {
      where: { status: { in: [...CURRENT_ROSTER_PLAYER_STATUSES] }, person },
      select: { personId: true },
      ...(take === undefined ? {} : { take }),
    },
    trainerTeamMembers: {
      where: { status: "ACTIVE" as const, person },
      select: { personId: true },
      ...(take === undefined ? {} : { take }),
    },
  } satisfies Pick<Prisma.TeamSeasonSelect, "playerSquadMembers" | "trainerTeamMembers">;
}

/** Data selection only. Caller must establish the tenant actor and rights. */
export async function seasonAudiencePeople(tenantId: string, seasonId: string, orgUnitIds: string[]) {
  // A stale page must not turn a removed season into a plausible zero-team result.
  const team = { tenantId, isActive: true, tenant: { status: "ACTIVE" as const } };
  if (!await prisma.season.findFirst({
    where: { id: seasonId, teamSeasons: { some: { status: "ACTIVE", team } } },
    select: { id: true },
  })) return null;

  const rows = await prisma.teamSeason.findMany({
    where: {
      seasonId, status: "ACTIVE", team, orgUnits: { some: {
        tenantId, isPrimary: true, orgUnitId: { in: orgUnitIds }, orgUnit: activeAudienceUnitWhere(tenantId),
      } },
    },
    select: {
      // The chart and review block any corrupt ownership, including a
      // non-primary link. Audience preview must use that same placement.
      orgUnits: { select: seasonPlacementSelect },
      ...publishedRosterSelect(tenantId),
    },
  });
  const people = new Set<string>();
  for (const row of rows) {
    const placements=scopedSeasonPlacements(tenantId,row.orgUnits);
    const primary=placements.orgUnits.filter(link=>link.isPrimary);
    if (placements.ownershipConflict || primary.length!==1 || !orgUnitIds.includes(primary[0].orgUnitId)) return null;
    for (const member of row.playerSquadMembers) people.add(member.personId);
    for (const member of row.trainerTeamMembers) people.add(member.personId);
  }
  // The canonical schema allows 20 components with up to 500 IDs in each.
  // Reserve the first for units. Never produce a silently truncated count.
  if (people.size > 19 * 500) return null;
  return { ids: Array.from(people).sort(), count: rows.length };
}

export type TeamAudienceScope = {
  teamId: string;
  teamSeasonId: string;
  primaryOrgUnitId: string;
};

function teamAudienceWhere(tenantId: string, scope: TeamAudienceScope): Prisma.TeamSeasonWhereInput {
  return {
    id: scope.teamSeasonId,
    teamId: scope.teamId,
    status: "ACTIVE",
    ...currentTeamSeasonWhere(),
    team: { tenantId, isActive: true, tenant: { status: "ACTIVE" } },
    orgUnits: { some: {
      tenantId, isPrimary: true, orgUnitId: scope.primaryOrgUnitId,
      orgUnit: activeAudienceUnitWhere(tenantId),
    } },
  };
}

function hasUniqueAudiencePlacement(
  tenantId: string,
  links: Parameters<typeof scopedSeasonPlacements>[1],
  primaryOrgUnitId: string,
) {
  const { orgUnits, ownershipConflict } = scopedSeasonPlacements(tenantId, links);
  const primary = orgUnits.filter(link => link.isPrimary);
  return !ownershipConflict && primary.length === 1 && primary[0].orgUnitId === primaryOrgUnitId;
}

export async function readTeamAudiencePeople(tenantId: string, scope: TeamAudienceScope) {
  const limit = 20 * 500;
  const row = await prisma.teamSeason.findFirst({
    where: teamAudienceWhere(tenantId, scope),
    select: { orgUnits: { select: seasonPlacementSelect }, ...publishedRosterSelect(tenantId, limit + 1) },
  });
  if (!row || !hasUniqueAudiencePlacement(tenantId, row.orgUnits, scope.primaryOrgUnitId)) return null;
  const ids = new Set([...row.playerSquadMembers, ...row.trainerTeamMembers].map(member => member.personId));
  return ids.size <= limit ? [...ids].sort() : null;
}

/** Recheck the live placement without loading the roster again. */
export async function confirmTeamAudiencePlacement(tenantId: string, scope: TeamAudienceScope) {
  const row = await prisma.teamSeason.findFirst({
    where: teamAudienceWhere(tenantId, scope),
    select: { orgUnits: { select: seasonPlacementSelect } },
  });
  return Boolean(row && hasUniqueAudiencePlacement(tenantId, row.orgUnits, scope.primaryOrgUnitId));
}
