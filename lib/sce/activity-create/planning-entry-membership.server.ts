import "server-only";
import type { Session } from "next-auth";
import { activeTenantMembershipWhere } from "@/lib/auth/active-tenant-membership";
import { prisma } from "@/lib/db/prisma";
import { createEffectivePermissionResolver } from "@/lib/permissions/services/effective-permission-resolver";
import type { PermissionKey } from "@/lib/permissions/permissions";

type PlanningEntry = Readonly<{ userId: string; tenantId: string; membershipId: string }>;

async function stillActive({ tenantId, userId, membershipId }: PlanningEntry) {
  const member = await prisma.tenantMembership.findFirst({
    where: { ...activeTenantMembershipWhere(userId, tenantId), id: membershipId },
    select: { id: true },
  });
  return member?.id === membershipId;
}

/** Keep the same effective account and exact club membership through draft resume. */
export async function planningEntry(
  session: Session | null, tenantId: string,
): Promise<PlanningEntry | null> {
  if (!session?.user || !tenantId) return null;
  const { id, effectiveUserId, actorUserId, isImpersonating, activeTenantId, activeMembershipId } = session.user;
  if (!id || !activeMembershipId || activeTenantId !== tenantId || (effectiveUserId ?? id) !== id) return null;
  if (isImpersonating ? !actorUserId || actorUserId === id : actorUserId && actorUserId !== id) return null;
  const entry = { userId: id, tenantId, membershipId: activeMembershipId };
  return await stillActive(entry) ? entry : null;
}

/** Do not reuse the render cache for the final permission and membership check. */
export async function currentPlanningRights(entry: PlanningEntry) {
  const { platform, tenant } = await createEffectivePermissionResolver(prisma).getEffectivePermissions({
    userId: entry.userId, tenantId: entry.tenantId,
  });
  return await stillActive(entry) ? new Set([...platform, ...tenant]) : new Set<string>();
}

export async function retainsPlanningAccess(entry: PlanningEntry, ...required: PermissionKey[]) {
  const current = await currentPlanningRights(entry);
  return required.length > 0 && required.every(key => current.has(key));
}
