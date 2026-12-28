import { prisma } from "@/lib/db/prisma";
import { activeTenantMembershipWhere } from "@/lib/auth/active-tenant-membership";
import type { PersonalContext } from "@/lib/dashboard/personal-context/types";
import { loadAuthorizedParticipationSubjectScope } from "@/lib/participation/authorization";
import { selfServiceParticipationRosterWhere } from "@/lib/participation/self-service-roster-scope";

export type PersonalParticipationScope = {
  personIds: readonly string[];
  rosterPairs: readonly (readonly [personId: string, teamSeasonId: string])[];
};

/** This scope is a cache comparison input only. Live resource authorization
 * remains required. Never reuse a request-cached family lookup for this check. */
export async function loadLivePersonalParticipationScope(
  context: PersonalContext,
): Promise<PersonalParticipationScope | null> {
  const { tenantId, userId, personId } = context;
  if (!context.hasActiveTenantMembership) return null;
  const scope = await loadAuthorizedParticipationSubjectScope(tenantId, userId);
  if ((scope?.actorPersonId ?? null) !== personId) return null;
  if (!scope) {
    // A valid user-only membership has no canonical person scope; distinguish
    // it from a revoked account, even when both return an empty person list.
    const membership = await prisma.tenantMembership.findFirst({
      where: activeTenantMembershipWhere(userId, tenantId),
      select: { id: true },
    });
    return membership ? { personIds: [], rosterPairs: [] } : null;
  }
  const { personIds } = scope;
  const rows = await prisma.playerSquadMember.findMany({
    where: { ...selfServiceParticipationRosterWhere(tenantId), personId: { in: personIds } },
    select: { personId: true, teamSeasonId: true },
  });
  return {
    personIds,
    rosterPairs: rows.map(row => [row.personId, row.teamSeasonId]),
  };
}
