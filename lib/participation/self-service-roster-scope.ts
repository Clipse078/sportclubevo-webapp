import type { Prisma } from "@prisma/client";
import { currentTeamSeasonWhere } from "@/lib/teams/current-season";
import { CURRENT_ROSTER_PLAYER_STATUSES } from "@/lib/teams/player-squad-structural-filter";

/** Personal team participation: exact live roster, not an org/role/draft inference.
 * Administrative historical roster operations deliberately use their own policy.
 */
export function selfServiceParticipationRosterWhere(
  tenantId: string,
  teamSeasonId?: string,
): Prisma.PlayerSquadMemberWhereInput {
  return {
    ...(teamSeasonId === undefined ? {} : { teamSeasonId }),
    status: { in: [...CURRENT_ROSTER_PLAYER_STATUSES] },
    person: { tenantId, isActive: true, isPlayer: true },
    teamSeason: {
      status: "ACTIVE",
      ...currentTeamSeasonWhere(),
      team: { tenantId, isActive: true, tenant: { status: "ACTIVE" } },
    },
  };
}
