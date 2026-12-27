import "server-only";
import { prisma } from "@/lib/db/prisma";
import { rosterActor } from "@/lib/org/roster-access";
import { readRosterPrimaries, supportsRosterPrimary } from "@/lib/teams/roster-primary";
import type { PersonSquadMembership } from "./queries";

const activeStatuses = ["ACTIVE", "INJURED", "ABSENT"] as const;

/**
 * The profile may show canonical current-season placements only to an existing
 * roster reader. A missing migration, primary, or authorization is not evidence
 * that any membership is an additional team.
 */
export async function withPersonRosterPlacements(
  tenantId: string,
  personId: string,
  currentSeasonId: string | null | undefined,
  memberships: PersonSquadMembership[],
): Promise<PersonSquadMembership[]> {
  const rows = memberships.map(row => {
    if (!row.rosterPlacement) return row;
    const clean = { ...row };
    delete clean.rosterPlacement;
    return clean;
  });
  if (!currentSeasonId || !rows.some(row => row.teamSeason.season.id === currentSeasonId &&
      activeStatuses.some(status => status === row.status))) return rows;
  const actor = await rosterActor(tenantId);
  if (!actor || !await supportsRosterPrimary(prisma)) return rows;
  const [primaries, eligible] = await Promise.all([
    readRosterPrimaries(prisma, { tenantId, seasonId: currentSeasonId }, [personId]),
    prisma.playerSquadMember.findMany({
      where: {
        personId, person: { tenantId, isActive: true, isPlayer: true },
        status: { in: [...activeStatuses] },
        teamSeason: {
          seasonId: currentSeasonId, season: { isActive: true }, status: "ACTIVE",
          team: { tenantId, isActive: true, tenant: { status: "ACTIVE" } },
        },
      },
      select: { id: true, teamSeasonId: true },
    }),
  ]);
  const primary = primaries.length === 1 && primaries[0].personId === personId && primaries[0].available
    ? primaries[0] : null;
  if (!primary || !eligible.some(row => row.teamSeasonId === primary.teamSeasonId) ||
      await rosterActor(tenantId) !== actor) return rows;
  const eligibleRows = new Map(eligible.map(row => [row.id, row.teamSeasonId]));
  if (!rows.some(row => row.teamSeason.season.id === currentSeasonId && row.teamSeason.id === primary.teamSeasonId &&
    eligibleRows.get(row.id) === primary.teamSeasonId && activeStatuses.some(status => row.status === status))) return rows;
  return rows.map(row => {
    const teamSeasonId = eligibleRows.get(row.id);
    if (row.teamSeason.season.id !== currentSeasonId || teamSeasonId !== row.teamSeason.id ||
        !activeStatuses.some(status => row.status === status)) return row;
    return { ...row, rosterPlacement: teamSeasonId === primary.teamSeasonId ? "primary" : "additional" };
  });
}
