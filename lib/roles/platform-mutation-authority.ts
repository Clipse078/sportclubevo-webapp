import type { Prisma } from "@prisma/client";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { DelegationForbiddenError } from "@/lib/roles/errors";
import { PLATFORM_SUPERADMIN_ROLE_KEY } from "@/lib/security/platform-superadmin";

/** Only unscoped, platform-owned assignments belong to the platform editor. */
export const platformAssignmentFilter = {
  tenantId: null,
  orgUnitId: null,
  scopeMode: null,
  role: { scope: "PLATFORM", tenantId: null },
} satisfies Prisma.UserRoleWhereInput;

/** Run after the shared platform mutation lock; never authorize using session claims. */
export async function loadPlatformMutationAuthority(tx: Prisma.TransactionClient, actorUserId: string) {
  const user = await tx.user.findUnique({
    where: { id: actorUserId },
    select: { isActive: true },
  });
  if (!user?.isActive) throw new DelegationForbiddenError("Keine aktive Plattform-Berechtigung.");
  const rows = await tx.userRole.findMany({
    where: {
      ...platformAssignmentFilter,
      userId: actorUserId,
      role: { ...platformAssignmentFilter.role, isArchived: false, isTemplate: false },
    },
    select: { role: { select: { key: true, canAccessVereinsleitung: true, canAttendVereinsleitungMeetings: true, rolePermissions: {
      select: { permission: { select: { key: true, scope: true } } },
    } } } },
  });
  const permissions = rows.flatMap(row => row.role.rolePermissions.map(rp => rp.permission));
  if (!permissions.some(p => p.scope === "PLATFORM" && p.key === PERMISSIONS.USERS_MANAGE)) {
    throw new DelegationForbiddenError("Die Plattform-Berechtigung zur Benutzerverwaltung fehlt.");
  }
  return {
    superAdmin: rows.some(row => row.role.key === PLATFORM_SUPERADMIN_ROLE_KEY),
    // Include historical keys here as they can still convey special deletion
    // authority. Do not let an editor delegate more than they hold.
    keys: new Set(permissions.map(p => p.key)),
    canAccessVereinsleitung: rows.some(row => row.role.canAccessVereinsleitung),
    canAttendVereinsleitungMeetings: rows.some(row => row.role.canAttendVereinsleitungMeetings),
  };
}

export function assertPlatformRoleDelegation(
  authority: Awaited<ReturnType<typeof loadPlatformMutationAuthority>>,
  role: { key: string; isSystem: boolean; canAccessVereinsleitung?: boolean; canAttendVereinsleitungMeetings?: boolean },
  permissionKeys: readonly string[],
) {
  if (authority.superAdmin) return;
  if (role.isSystem || role.key === PLATFORM_SUPERADMIN_ROLE_KEY) {
    throw new DelegationForbiddenError("Systemrollen dürfen nur durch SCE Superadmin geändert werden.");
  }
  if ((role.canAccessVereinsleitung && !authority.canAccessVereinsleitung) ||
      (role.canAttendVereinsleitungMeetings && !authority.canAttendVereinsleitungMeetings)) {
    throw new DelegationForbiddenError("Zusatzrechte der Vereinsleitung dürfen nur durch berechtigte Administratoren delegiert werden.");
  }
  const missing = [...new Set(permissionKeys)].filter(key => !authority.keys.has(key));
  if (missing.length) throw new DelegationForbiddenError(undefined, missing);
}
