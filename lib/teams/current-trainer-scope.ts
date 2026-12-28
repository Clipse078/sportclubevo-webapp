import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { currentTeamSeasonWhere } from "@/lib/teams/current-season";

export type CurrentTrainerScope = Readonly<{
  userId: string;
  tenantId: string;
  tenantKey: string;
  teamId: string;
  teamSeasonId: string;
}>;

/** An allocation is a team-season capability, not a tenant-wide role. */
export function currentTrainerAllocationWhere(input: CurrentTrainerScope): Prisma.TrainerTeamMemberWhereInput {
  const { userId, tenantId, tenantKey, teamId, teamSeasonId } = input;
  return {
    teamSeasonId,
    status: "ACTIVE",
    teamSeason: {
      teamId, status: "ACTIVE",
      ...currentTeamSeasonWhere(),
      team: { tenantId, isActive: true, tenant: { key: tenantKey, status: "ACTIVE" } },
    },
    person: {
      tenantId, isActive: true, userId,
      user: {
        isActive: true,
        // The same tenant is already verified through the exact TeamSeason
        // above. Avoid a redundant tenant join in the membership predicate.
        tenantMemberships: { some: { tenantId, isActive: true } },
      },
    },
  };
}

/** Single live query, no substitute profile, historical or other-team fallback. */
export async function hasCurrentTrainerAllocation(input: CurrentTrainerScope): Promise<boolean> {
  if (!input.userId || !input.tenantId || !input.tenantKey || !input.teamId || !input.teamSeasonId) return false;
  const trainer = await prisma.trainerTeamMember.findFirst({
    where: currentTrainerAllocationWhere(input),
    select: { id: true },
  });
  return Boolean(trainer);
}
