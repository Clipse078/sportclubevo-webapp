import type { Prisma } from "@prisma/client";
import { activeRootedOrgUnitWhere, maxOrgUnitDepth } from "./active-unit-tree";
import { readFreshRecordPermissions } from "@/lib/permissions/services/effective-permission-resolver";
import { PERMISSIONS, type PermissionKey } from "@/lib/permissions/permissions";

/** Compute the prospective level from the real active parent chain, never the
 * denormalised level column. The same rooted predicate authorises audiences
 * and scoped roles; invalid or descendant parents are not valid destinations. */
export async function levelForParent(
  tx: Pick<Prisma.TransactionClient, "orgUnit">,
  tenantId: string,
  parentId: string | null,
  movingId?: string,
): Promise<number | null> {
  if (parentId === null) return 0;
  const fields = { id: true, parentId: true } as const;
  const parent = await tx.orgUnit.findFirst({
    where: { id: parentId, ...activeRootedOrgUnitWhere(tenantId) },
    select: { ...fields, parent: { select: { ...fields, parent: { select: fields } } } },
  });
  if (!parent) return null;
  const chain = [parent, parent.parent, parent.parent?.parent].filter(row => row != null);
  const seen = new Set<string>();
  for (let i = 0; i < chain.length; i++) {
    const unit = chain[i]!;
    if (unit.id === movingId || seen.has(unit.id) || unit.parentId !== (chain[i + 1]?.id ?? null)) return null;
    seen.add(unit.id);
  }
  return chain.length < maxOrgUnitDepth ? chain.length : null;
}

/** Read only structural IDs; a cross-tenant descendant or invalid subtree is
 * never moved or repaired implicitly. */
export async function maxSubtreeDepth(tx: Prisma.TransactionClient, tenantId: string, unitId: string, depth = 0, visited = new Set<string>()): Promise<number> {
  if (depth >= maxOrgUnitDepth || visited.has(unitId)) return Infinity;
  visited.add(unitId);
  const children = await tx.orgUnit.findMany({ where: { parentId: unitId }, select: { id: true, tenantId: true } });
  if (children.some(child => child.tenantId !== tenantId)) return Infinity;
  if (!children.length) return 0;
  const depths = await Promise.all(children.map(c => maxSubtreeDepth(tx, tenantId, c.id, depth + 1, visited)));
  return 1 + Math.max(...depths);
}

/** Call only after validated prospective subtree depth, in the same transaction. */
export async function cascadeLevelUpdate(tx: Prisma.TransactionClient, tenantId: string, parentId: string, parentLevel: number): Promise<void> {
  const children = await tx.orgUnit.findMany({ where: { parentId, tenantId }, select: { id: true } });
  for (const child of children) {
    await tx.orgUnit.update({ where: { id: child.id, tenantId }, data: { level: parentLevel + 1 } });
    await cascadeLevelUpdate(tx, tenantId, child.id, parentLevel + 1);
  }
}

/** The initial route gate establishes the session. Recheck its actual user and
 * tenant grants inside the serializable write, preserving the established
 * platform/tenant permission semantics and distinguishing impersonation actor. */
export type OrgMutationUser = { id?: string; effectiveUserId?: string | null; actorUserId?: string | null; isImpersonating?: boolean };

export async function orgMutationIdentity(
  tx: Prisma.TransactionClient,
  tenant: { id: string; key: string },
  user: OrgMutationUser,
  tenantOnlyPermissions: readonly PermissionKey[] = [],
) {
  const effectiveUserId = user.effectiveUserId ?? user.id;
  if (!effectiveUserId || (tenantOnlyPermissions.length > 0 && user.isImpersonating)) return null;
  const rights = await readFreshRecordPermissions(tx, { tenantId: tenant.id, tenantKey: tenant.key, userId: effectiveUserId });
  if (!rights || ![...rights.tenant, ...rights.platform].includes(PERMISSIONS.ORG_MANAGE) ||
      !tenantOnlyPermissions.every(permission => rights.tenant.includes(permission))) return null;
  return { tenantId: tenant.id, effectiveUserId,
    actorUserId: user.isImpersonating ? user.actorUserId ?? user.id : user.id ?? effectiveUserId };
}
