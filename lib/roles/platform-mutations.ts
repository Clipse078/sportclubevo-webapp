/**
 * lib/roles/platform-mutations.ts
 *
 * RPERM-05-C1 — Finding 2: PLATFORM-scoped role/permission mutation
 * safeguards, mirroring the tenant-side scope validation already
 * established in `lib/roles/mutations.ts` (`resolveTenantPermissions`
 * rejects PLATFORM keys server-side; this module rejects TENANT keys
 * server-side — same shape, opposite scope).
 *
 * Every function here:
 *   - re-validates every requested permission key's `Permission.scope`
 *     from the database — never trusts the client, and never relies on UI
 *     filtering alone;
 *   - rejects the ENTIRE batch (throws before any write) when even one
 *     submitted key resolves to the wrong scope — no partial persist;
 *   - wraps the actual replace in `prisma.$transaction` so a role's
 *     permission set is never left half-updated;
 *   - throws a typed `RoleDomainError` subclass (see `lib/roles/errors.ts`)
 *     for every rejected case, matching the tenant module's error
 *     contract so API routes can share `toRoleApiErrorResponse`.
 */

import { prisma } from "@/lib/db/prisma";
import type { Prisma } from "@prisma/client";
import { parsePlatformRoleIds } from "@/lib/roles/platform-role-input";
import { parseRolePermissionKeys } from "@/lib/roles/permission-key-input";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import {
  ArchivedRoleError,
  InactiveMembershipError,
  InvalidPermissionScopeError,
  LastRequiredAdminError,
  ProtectedRoleError,
  RoleNotFoundError,
  RoleDomainError,
  RoleValidationError,
  RoleUserNotFoundError,
  ScopeMismatchError,
} from "@/lib/roles/errors";
import {
  acquirePlatformSuperAdminMutationLock,
  PLATFORM_SUPERADMIN_ROLE_KEY,
  usablePlatformSuperAdminWhere,
} from "@/lib/security/platform-superadmin";
import { assertPlatformRoleDelegation, loadPlatformMutationAuthority, platformAssignmentFilter } from "@/lib/roles/platform-mutation-authority";

async function loadPlatformRole(roleId: string, db: Pick<Prisma.TransactionClient, "role"> = prisma) {
  const role = await db.role.findFirst({
    where: { id: roleId, scope: "PLATFORM", tenantId: null },
    select: { id: true, key: true, isSystem: true, isArchived: true, isTemplate: true, canAccessVereinsleitung: true, canAttendVereinsleitungMeetings: true },
  });
  if (!role) throw new RoleNotFoundError();
  if (role.isArchived || role.isTemplate) throw new ArchivedRoleError();
  return role;
}

/**
 * Validates every requested key resolves to `Permission.scope === "PLATFORM"`
 * before returning the matching rows. A single TENANT-scoped key anywhere
 * in the batch rejects the whole request atomically — mirrors
 * `resolveTenantPermissions()` in `lib/roles/mutations.ts`, inverted.
 * Unknown keys also reject the entire replacement: a stale catalogue must
 * not silently remove existing permissions.
 */
async function resolvePlatformPermissions(
  requestedKeys: readonly string[],
  db: Pick<Prisma.TransactionClient, "permission"> = prisma,
): Promise<{ id: string; key: string }[]> {
  const uniqueKeys = parseRolePermissionKeys(requestedKeys);
  if (uniqueKeys.length === 0) return [];

  const permissions = await db.permission.findMany({
    where: { key: { in: uniqueKeys } },
    select: { id: true, key: true, scope: true },
  });

  const invalidScope = permissions.filter((p) => p.scope !== "PLATFORM");
  if (invalidScope.length > 0) {
    throw new InvalidPermissionScopeError(
      `Diese Berechtigung(en) sind mandanten-spezifisch (TENANT) und können keiner PLATFORM-Rolle zugewiesen werden: ${invalidScope
        .map((p) => p.key)
        .join(", ")}`,
    );
  }

  if (permissions.length !== uniqueKeys.length) {
    throw new RoleValidationError("Eine Berechtigung ist nicht mehr verfügbar. Bitte neu laden und erneut prüfen.");
  }
  return permissions.map((p) => ({ id: p.id, key: p.key }));
}

export type SetPlatformRolePermissionsInput = {
  roleId: string;
  permissionKeys: readonly string[];
  expectedPermissionKeys: readonly string[];
  actorUserId: string;
};

export type SetPlatformRolePermissionsResult = {
  permissionKeys: string[];
};

/**
 * Bulk-replaces a PLATFORM role's permission set. Every requested key is
 * re-validated as `scope === "PLATFORM"`; a TENANT key anywhere in the
 * request rejects the whole batch before any write (no partial persist).
 * The canonical `super_admin` system role may gain permissions but may not
 * lose existing authority through ordinary administration.
 */
export async function setPlatformRolePermissions(
  input: SetPlatformRolePermissionsInput,
): Promise<SetPlatformRolePermissionsResult> {
  const expected = new Set(parseRolePermissionKeys(input.expectedPermissionKeys));
  // Reject malformed/scope-mismatched requests before taking the lock; recheck inside it.
  await loadPlatformRole(input.roleId);
  await resolvePlatformPermissions(input.permissionKeys);

  return prisma.$transaction(async (tx) => {
    await acquirePlatformSuperAdminMutationLock(tx);
    const authority = await loadPlatformMutationAuthority(tx, input.actorUserId);
    const role = await loadPlatformRole(input.roleId, tx);
    const permissions = await resolvePlatformPermissions(input.permissionKeys, tx);

    const current = await tx.rolePermission.findMany({
      where: { roleId: role.id },
      select: { permission: { select: { key: true, scope: true } } },
    });

    const currentKeys = current.filter(row => row.permission.scope === "PLATFORM").map(row => row.permission.key);
    if (currentKeys.length !== expected.size || currentKeys.some(key => !expected.has(key))) {
      throw new RoleDomainError("STALE_REVIEW", "Die Berechtigungen wurden zwischenzeitlich geändert. Bitte neu laden und erneut prüfen.", 409);
    }

    assertPlatformRoleDelegation(authority, role, [...current.map(row => row.permission.key), ...permissions.map(row => row.key)]);

    if (role.key === PLATFORM_SUPERADMIN_ROLE_KEY) {
      const requested = new Set(permissions.map((permission) => permission.key));
      const removed = currentKeys
        .filter((key) => !requested.has(key));
      if (removed.length > 0) {
        throw new ProtectedRoleError(
          `Der systemgeschützten Rolle super_admin können keine Berechtigungen entzogen werden: ${removed.join(", ")}.`,
        );
      }
    }

    const requestedKeys = permissions.map(p => p.key);
    if (requestedKeys.length === currentKeys.length && requestedKeys.every(key => expected.has(key))) {
      return { permissionKeys: currentKeys };
    }

    // Do not silently remove historically stored non-platform grants. They
    // are excluded from this editor and handled separately by reconciliation.
    await tx.rolePermission.deleteMany({ where: { roleId: role.id, permission: { scope: "PLATFORM" } } });
    if (permissions.length) await tx.rolePermission.createMany({
      data: permissions.map((permission) => ({
        roleId: role.id,
        permissionId: permission.id,
      })),
      skipDuplicates: true,
    });
    await writeAuditRecord(tx, {
      tenantId: null,
      actorUserId: input.actorUserId,
      moduleKey: "roles",
      entityType: "Role",
      entityId: role.id,
      action: "PLATFORM_PERMISSIONS_CHANGE",
      beforeJson: {
        permissionKeys: currentKeys,
      },
      afterJson: { permissionKeys: permissions.map((permission) => permission.key) },
    });
    return { permissionKeys: permissions.map((p) => p.key) };
  }, { isolationLevel: "ReadCommitted" });
}

// ---------------------------------------------------------------------------
// Platform user-role assignment (Finding 3 — the legacy /api/users/[userId]/roles endpoint)
// ---------------------------------------------------------------------------

export type SetPlatformUserRolesInput = {
  userId: string;
  roleIds: readonly string[];
  expectedRoleIds: readonly string[];
  actorUserId: string;
};

export type SetPlatformUserRolesResult = {
  roleIds: string[];
};

/**
 * Bulk-replaces a user's PLATFORM-scoped role assignments only.
 *
 * Every safety property required by RPERM-05-C1 Finding 3:
 *   - loads and accepts only `Role.scope === "PLATFORM"` role ids — a
 *     TENANT role id anywhere in the request rejects the whole batch
 *     (never silently dropped, never partially applied);
 *   - never creates, updates, or reads a `TenantMembership` row;
 *   - never touches a `UserRole` row where `tenantId IS NOT NULL` (or,
 *     equivalently, whose `role.scope === "TENANT"`) — those rows are
 *     managed exclusively by the RPERM-05 tenant-scoped assignment APIs
 *     (`/api/tenant/roles/[id]/members`), which already enforce active
 *     membership, tenant isolation, and last-active-Club-Admin
 *     safeguards;
 *   - blocks removing the last platform-wide holder of an `isSystem`
 *     PLATFORM role (e.g. the last `super_admin`) — the platform
 *     equivalent of the tenant module's `LastRequiredAdminError` guard in
 *     `lib/roles/mutations.ts`;
 *   - runs the actual UserRole delete/create inside `prisma.$transaction`;
 *   - is idempotent — submitting the user's current platform role set is
 *     a no-op success.
 */
export async function setPlatformUserRoles(
  input: SetPlatformUserRolesInput,
): Promise<SetPlatformUserRolesResult> {
  const uniqueRequestedIds = parsePlatformRoleIds(input.roleIds);
  const expected = new Set(parsePlatformRoleIds(input.expectedRoleIds));

  return prisma.$transaction(async (tx) => {
    // READ COMMITTED + the shared lock ensures a waiter observes changes
    // committed by the previous mutation, rather than a pre-lock snapshot.
    await acquirePlatformSuperAdminMutationLock(tx);
    const authority = await loadPlatformMutationAuthority(tx, input.actorUserId);
    const user = await tx.user.findUnique({
      where: { id: input.userId },
      select: { id: true, isActive: true },
    });
    if (!user) throw new RoleUserNotFoundError();

    const foundRoles = uniqueRequestedIds.length ? await tx.role.findMany({
      where: { id: { in: uniqueRequestedIds } },
      select: { id: true, key: true, scope: true, tenantId: true, isSystem: true,
        isArchived: true, isTemplate: true, canAccessVereinsleitung: true, canAttendVereinsleitungMeetings: true,
        rolePermissions: { select: { permission: { select: { key: true } } } },
      },
    }) : [];
    if (foundRoles.length !== uniqueRequestedIds.length) throw new RoleNotFoundError();
    if (foundRoles.some(role => role.scope !== "PLATFORM" || role.tenantId !== null)) {
      throw new ScopeMismatchError("Nur Plattform-Rollen ohne Mandantenbezug können hier zugewiesen werden.");
    }
    const requestedRoleIds = new Set(foundRoles.map(role => role.id));

    // Scope guard: only ever read/touch canonical PLATFORM assignments.
    const currentPlatformUserRoles = await tx.userRole.findMany({
      where: {
        userId: input.userId,
        ...platformAssignmentFilter,
      },
      select: {
        id: true,
        roleId: true,
        role: { select: { key: true, isSystem: true, isArchived: true, canAccessVereinsleitung: true, canAttendVereinsleitungMeetings: true,
          rolePermissions: { select: { permission: { select: { key: true } } } },
        } },
      },
    });
    const currentPlatformRoleIds = new Set(
      currentPlatformUserRoles.map((ur) => ur.roleId),
    );
    if (currentPlatformUserRoles.length !== expected.size ||
        [...currentPlatformRoleIds].some(id => !expected.has(id))) {
      throw new RoleDomainError("STALE_REVIEW", "Die Rollenzuweisungen wurden zwischenzeitlich geändert. Bitte neu laden und erneut prüfen.", 409);
    }
    const toRemove = currentPlatformUserRoles.filter(
      (ur) => !requestedRoleIds.has(ur.roleId),
    );
    const toAdd = foundRoles.filter(
      (role) => !currentPlatformRoleIds.has(role.id),
    );

    if (toAdd.length && !user.isActive) throw new InactiveMembershipError("Inaktiven Benutzern können keine zusätzlichen Plattform-Rollen zugewiesen werden.");
    if (toAdd.some(role => role.isArchived || role.isTemplate)) throw new ArchivedRoleError();
    for (const role of toAdd) {
      assertPlatformRoleDelegation(authority, role, role.rolePermissions.map(rp => rp.permission.key));
    }
    for (const ur of toRemove) {
      assertPlatformRoleDelegation(authority, ur.role, ur.role.rolePermissions.map(rp => rp.permission.key));
      if ((!ur.role.isSystem && ur.role.key !== PLATFORM_SUPERADMIN_ROLE_KEY) ||
          ur.role.isArchived || !user.isActive) continue;

      const otherHolders =
        ur.role.key === PLATFORM_SUPERADMIN_ROLE_KEY
          ? await tx.userRole.count({
              where: {
                ...usablePlatformSuperAdminWhere,
                roleId: ur.roleId,
                userId: { not: input.userId },
              },
            })
          : await tx.userRole.count({
              where: {
                roleId: ur.roleId,
                ...platformAssignmentFilter,
                user: { isActive: true },
                userId: { not: input.userId },
              },
            });

      if (otherHolders === 0) {
        throw new LastRequiredAdminError(
          `"${ur.role.key}" kann diesem Benutzer nicht entzogen werden — er/sie ist der letzte aktive Träger dieser systemkritischen Plattform-Rolle.`,
        );
      }
    }

    if (toRemove.length > 0) {
      await tx.userRole.deleteMany({ where: { id: { in: toRemove.map((ur) => ur.id) } } });
    }
    for (const role of toAdd) {
      // tenantId is always null here — PLATFORM UserRole rows never carry a
      // tenant id, and this function never creates a TenantMembership.
      await tx.userRole.create({ data: { userId: input.userId, roleId: role.id, tenantId: null } });
    }
    const changed = toRemove.length > 0 || toAdd.length > 0;
    if (changed) {
      await writeAuditRecord(tx, {
        tenantId: null,
        actorUserId: input.actorUserId,
        moduleKey: "users",
        entityType: "UserRole",
        entityId: input.userId,
        action: "PLATFORM_ROLES_CHANGE",
        beforeJson: { roleIds: Array.from(currentPlatformRoleIds) },
        afterJson: { roleIds: Array.from(requestedRoleIds) },
      });
    }

    return { roleIds: Array.from(requestedRoleIds) };
  }, { isolationLevel: "ReadCommitted" });
}
