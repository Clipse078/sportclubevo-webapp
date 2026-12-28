import type { Prisma, PrismaClient } from "@prisma/client";

/** Canonical live membership predicate shared with session tenant resolution. */
export function activeTenantMembershipWhere(userId: string, tenantId?: string): Prisma.TenantMembershipWhereInput {
  return {
    userId,
    ...(tenantId === undefined ? {} : { tenantId }),
    isActive: true,
    user: { isActive: true },
    tenant: { status: "ACTIVE" },
  };
}

type OwnAccountSessionUser = {
  id?: string | null;
  activeTenantId?: string | null;
  activeMembershipId?: string | null;
  isImpersonating?: boolean;
  actorUserId?: string | null;
  effectiveUserId?: string | null;
};

export type OwnAccountMembershipScope = Readonly<{
  userId: string;
  tenantId: string;
  membershipId: string;
}>;

/** Never infer/choose a membership for a protected self-service request.
 * A session tenant or permission snapshot without its exact membership is
 * not authority, and a substituted or impersonated identity is not self.
 */
export function ownAccountMembershipScope(user: OwnAccountSessionUser): OwnAccountMembershipScope | null {
  if (!user.id || !user.activeTenantId || !user.activeMembershipId || user.isImpersonating ||
    (user.actorUserId && user.actorUserId !== user.id) ||
    (user.effectiveUserId && user.effectiveUserId !== user.id)) return null;
  return { userId: user.id, tenantId: user.activeTenantId, membershipId: user.activeMembershipId };
}

export function ownAccountActiveMembershipWhere(scope: OwnAccountMembershipScope): Prisma.TenantMembershipWhereInput {
  return {
    ...activeTenantMembershipWhere(scope.userId, scope.tenantId),
    id: scope.membershipId,
  };
}

/** No request/global caching: use for every sensitive read or command and
 * repeat before disclosing long-running self-service read results.
 */
export async function isOwnAccountMembershipActive(
  db: Pick<PrismaClient, "tenantMembership">,
  scope: OwnAccountMembershipScope,
): Promise<boolean> {
  const membership = await db.tenantMembership.findFirst({
    where: ownAccountActiveMembershipWhere(scope),
    select: { id: true },
  });
  return membership?.id === scope.membershipId;
}
