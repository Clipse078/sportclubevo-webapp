import { prisma } from "@/lib/db/prisma";
import { activeAudienceUnitWhere } from "@/lib/requirements/requirement-audience-resolvers";
import { CURRENT_ROSTER_PLAYER_STATUSES } from "@/lib/teams/player-squad-structural-filter";

/** Data selection only. Caller must establish the tenant actor and rights. */
export async function seasonAudiencePeople(tenantId: string, seasonId: string, orgUnitIds: string[]) {
  // A stale page must not turn a removed season into a plausible zero-team result.
  const team = { tenantId, isActive: true, tenant: { status: "ACTIVE" as const } };
  if (!await prisma.season.findFirst({
    where: { id: seasonId, teamSeasons: { some: { status: "ACTIVE", team } } },
    select: { id: true },
  })) return null;

  const person = { tenantId, isActive: true };
  const rows = await prisma.teamSeason.findMany({
    where: {
      seasonId, status: "ACTIVE", team, orgUnits: { some: {
        tenantId, isPrimary: true, orgUnitId: { in: orgUnitIds }, orgUnit: activeAudienceUnitWhere(tenantId),
      } },
    },
    select: {
      // Count every primary, even corrupt cross-tenant rows. Only identifiers
      // are loaded, and none of an ambiguous result is returned to the caller.
      orgUnits: { where: { isPrimary: true }, select: { tenantId: true, orgUnitId: true } },
      playerSquadMembers: {
        where: { status: { in: [...CURRENT_ROSTER_PLAYER_STATUSES] }, person }, select: { personId: true },
      },
      trainerTeamMembers: { where: { status: "ACTIVE", person }, select: { personId: true } },
    },
  });
  const people = new Set<string>();
  for (const row of rows) {
    if (row.orgUnits.length !== 1 || row.orgUnits[0].tenantId !== tenantId ||
      !orgUnitIds.includes(row.orgUnits[0].orgUnitId)) return null;
    for (const member of row.playerSquadMembers) people.add(member.personId);
    for (const member of row.trainerTeamMembers) people.add(member.personId);
  }
  // The canonical schema allows 20 components with up to 500 IDs in each.
  // Reserve the first for units. Never produce a silently truncated count.
  if (people.size > 19 * 500) return null;
  return { ids: Array.from(people).sort(), count: rows.length };
}
