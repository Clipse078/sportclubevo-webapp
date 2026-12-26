import type { Prisma } from "@prisma/client";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { readFreshRecordPermissions } from "@/lib/permissions/services/effective-permission-resolver";
import { getTenantClubAdminRoleKey } from "./tenant-role-keys";

export const adminRecoveryKeys = [PERMISSIONS.USERS_VIEW, PERMISSIONS.USERS_MANAGE_MEMBERSHIPS] as const;

export function tenantAdminAssignment(tenantId: string, tenantKey: string) {
  return {
    tenantId, orgUnitId: null, scopeMode: null,
    role: { key: getTenantClubAdminRoleKey(tenantKey), tenantId, scope: "TENANT" as const,
      isSystem: true, isTemplate: false, isArchived: false },
  };
}

/** Call in the same serializable transaction as the change. A system role
 * without effective membership administration cannot recover club access. */
export async function hasOtherTenantAdmin(
  tx: Prisma.TransactionClient,
  tenantId: string,
  tenantKey: string,
  excludedUserId: string,
) {
  const candidates = await tx.userRole.findMany({
    where: {
      ...tenantAdminAssignment(tenantId, tenantKey), userId: { not: excludedUserId },
      user: { isActive: true, tenantMemberships: { some: { tenantId, isActive: true } } },
    },
    select: { userId: true },
  });
  for (const { userId } of candidates) {
    const rights = await readFreshRecordPermissions(tx, { tenantId, tenantKey, userId });
    if (rights && adminRecoveryKeys.every(key => rights.tenant.includes(key))) return true;
  }
  return false;
}
