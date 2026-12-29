import type { Prisma } from "@prisma/client";

type SeasonOwner = { teamSeasonId: string | null; seasonId: string | null };

/**
 * Feed pages validate each event against the matching seasons after loading.
 * A detail read knows its owner and binds that exact season in SQL. Only
 * teams with no seasonal records at all can use the legacy visibility flag.
 */
export function publicEventTeamScope(tenantId: string, infoboard: boolean, owner?: SeasonOwner) {
  const channel = infoboard ? { infoboardVisible: true } : { websiteVisible: true };
  const publishedSeason = { status: "ACTIVE" as const, ...channel };
  const rules: Prisma.TeamWhereInput[] = [];
  if (!owner || owner.teamSeasonId || owner.seasonId) {
    rules.push({ teamSeasons: { some: {
      ...publishedSeason,
      ...(owner?.teamSeasonId ? { id: owner.teamSeasonId } : {}),
      ...(owner?.seasonId ? { seasonId: owner.seasonId } : {}),
    } } });
  }
  if (!owner?.teamSeasonId) rules.push({ teamSeasons: { none: {} }, ...channel });

  const where: Prisma.EventWhereInput = {
    OR: [
      { teamId: null, teamSeasonId: null },
      { team: { tenantId, isActive: true, tenant: { status: "ACTIVE" }, OR: rules } },
    ],
  };
  return { where, publishedSeason };
}
