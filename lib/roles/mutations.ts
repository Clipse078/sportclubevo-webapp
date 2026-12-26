/**
 * lib/roles/mutations.ts
 *
 * Tenant-scoped role/permission/assignment mutations for RPERM-05.
 *
 * Every function here:
 *   - takes an explicit `tenantId` resolved server-side by the caller
 *     (never trusts a client-submitted tenant id / role scope / role
 *     tenant id / protected status — those are always re-derived from the
 *     database inside this module);
 *   - re-validates tenant ownership and `scope: "TENANT"` on every role
 *     lookup, so a role id belonging to another tenant (or a PLATFORM role)
 *     can never be mutated through this module;
 *   - wraps multi-record writes in `prisma.$transaction` to avoid partial
 *     states;
 *   - throws a typed `RoleDomainError` subclass (see `lib/roles/errors.ts`)
 *     for every rejected case instead of a generic Error;
 *   - commits every role definition and user assignment mutation with audit.
 */

import type { Prisma, PrismaClient } from "@prisma/client";
import { readFreshRecordPermissions } from "@/lib/permissions/services/effective-permission-resolver";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { TENANT_ROLES_ASSIGN, TENANT_ROLES_MANAGE, TENANT_USER_ROLES_SYNC } from "./access";
import { tenantAssignmentFilter } from "@/lib/roles/tenant-assignment-filter";
import { prisma } from "@/lib/db/prisma";
import { requestAuditIdentity, writeAuditRecord } from "@/lib/audit/log-action";
import {
  ArchivedRoleError,
  DelegationForbiddenError,
  DuplicateRoleNameError,
  InactiveMembershipError,
  InvalidPermissionScopeError,
  LastRequiredAdminError,
  ProtectedRoleError,
  RoleNotFoundError,
  RoleDomainError,
  RoleUserNotFoundError,
  RoleValidationError,
} from "@/lib/roles/errors";
import { findLockedPermissionRemovals, isProtectedRole } from "@/lib/roles/protected";
import { hasOtherTenantAdmin } from "./tenant-admin-recovery";
import { getTenantClubAdminRoleKey } from "@/lib/roles/tenant-role-keys";
import { assertTenantDelegationAllowed } from "@/lib/roles/delegation";
import { parseRolePermissionKeys } from "./permission-key-input";
import { deriveTenantRoleVereinsleitungCapabilityFlags } from "@/lib/roles/tenant-role-vl-capability";

const AUDIT_MODULE_KEY = "roles";

type RoleRow = {
  key: string;
  id: string;
  scope: string;
  tenantId: string | null;
  isSystem: boolean;
  isArchived: boolean;
  name: string;
  description: string | null;
  updatedAt: Date;
};

/** Fetches a role and asserts it belongs to `tenantId` and is TENANT-scoped. Throws RoleNotFoundError otherwise. */
async function loadOwnedTenantRole(tenantId: string, roleId: string, db: Prisma.TransactionClient = prisma): Promise<RoleRow> {
  const role = await db.role.findFirst({
    where: { id: roleId, scope: "TENANT", tenantId, isTemplate: false },
    select: { id: true, key: true, scope: true, tenantId: true, isSystem: true, isArchived: true, name: true, description: true, updatedAt: true },
  });
  if (!role) throw new RoleNotFoundError();
  return role;
}

async function assertUniqueTenantRoleName(
  tenantId: string,
  name: string,
  excludeRoleId?: string,
  db: Prisma.TransactionClient = prisma,
): Promise<void> {
  const trimmed = name.trim();
  const existing = await db.role.findFirst({
    where: {
      scope: "TENANT",
      tenantId,
      name: { equals: trimmed, mode: "insensitive" },
      ...(excludeRoleId ? { id: { not: excludeRoleId } } : {}),
    },
    select: { id: true },
  });
  if (existing) throw new DuplicateRoleNameError(trimmed);
}

/**
 * Validates that every requested permission key is TENANT-scoped and
 * grantable by a tenant admin, and resolves them to Permission rows.
 * Unknown keys are rejected (not silently dropped) — RPERM-05 mutation
 * responses must be unambiguous about what was actually persisted.
 */
async function resolveTenantPermissions(
  requestedKeys: readonly string[],
  db: Prisma.TransactionClient = prisma,
): Promise<{ id: string; key: string }[]> {
  const uniqueKeys = Array.from(new Set(requestedKeys));
  if (uniqueKeys.length === 0) return [];

  const permissions = await db.permission.findMany({
    where: { key: { in: uniqueKeys } },
    select: { id: true, key: true, scope: true, grantableByAdmin: true },
  });

  const foundKeys = new Set(permissions.map((p) => p.key));
  const missing = uniqueKeys.filter((k) => !foundKeys.has(k));
  if (missing.length > 0) {
    throw new RoleValidationError(`Unbekannte Berechtigung(en): ${missing.join(", ")}`);
  }

  const invalidScope = permissions.filter(
    (p) => p.scope !== "TENANT" || p.grantableByAdmin !== true,
  );
  if (invalidScope.length > 0) {
    throw new InvalidPermissionScopeError(
      `Diese Berechtigung(en) können nicht über die Mandanten-Verwaltung zugewiesen werden: ${invalidScope
        .map((p) => p.key)
        .join(", ")}`,
    );
  }

  return permissions.map((p) => ({ id: p.id, key: p.key }));
}

// ---------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------

export type CreateTenantRoleInput = {
  tenantId: string;
  name: string;
  description?: string | null;
  permissionKeys: readonly string[];
  isActive: boolean;
  actorUserId: string;
};

export type TenantRoleMutationResult = {
  id: string;
  key: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  isArchived: boolean;
  permissionKeys: string[];
  updatedAt: Date;
};

/**
 * Creates a tenant custom role. `scope` is always forced to `TENANT` and
 * `tenantId` is always the caller-resolved `tenantId` — there is no code
 * path that reads a scope or tenant id from the input for these fields, so
 * a request body claiming a different scope/tenant is simply ignored, not
 * merely rejected.
 */
export async function createTenantRole(
  input: CreateTenantRoleInput,
): Promise<TenantRoleMutationResult> {
  const name = input.name.trim();
  if (!name) throw new RoleValidationError("Der Rollenname ist erforderlich.");
  if (name.length > 120) {
    throw new RoleValidationError("Der Rollenname darf höchstens 120 Zeichen lang sein.");
  }

  const description = input.description?.trim() || null;

  const permissionKeys = parseRolePermissionKeys(input.permissionKeys);
  const { tenantId, actorUserId } = input;
  const audit = await requestAuditIdentity({ tenantId, actorUserId });
  const key = `custom_${tenantId.slice(0, 8)}_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 8)}`;

  return prisma.$transaction(async tx => {
    await requireAssignmentAuthority(tx, tenantId, actorUserId, TENANT_ROLES_MANAGE);
    await assertUniqueTenantRoleName(tenantId, name, undefined, tx);
    await assertTenantDelegationAllowed({ tenantId, actorUserId, permissionKeys }, tx as PrismaClient);
    const permissions = await resolveTenantPermissions(permissionKeys, tx);
    const vlCapabilityFlags = deriveTenantRoleVereinsleitungCapabilityFlags(permissions.map(p => p.key));
    const role = await tx.role.create({
      data: {
        key, name, description, scope: "TENANT", tenantId,
        isSystem: false, isTemplate: false, isArchived: !input.isActive,
        ...vlCapabilityFlags,
      },
      select: { id: true, key: true, name: true, description: true, isSystem: true, isArchived: true, updatedAt: true },
    });
    if (permissions.length > 0) {
      await tx.rolePermission.createMany({
        data: permissions.map(p => ({ roleId: role.id, permissionId: p.id })),
        skipDuplicates: true,
      });
    }
    await writeAuditRecord(tx, {
      ...audit, moduleKey: AUDIT_MODULE_KEY, entityType: "Role", entityId: role.id,
      action: "CREATE",
      afterJson: { tenantId, name: role.name, permissionKeys, isArchived: role.isArchived, ...vlCapabilityFlags },
    });
    return { ...role, permissionKeys };
  }, { isolationLevel: "Serializable" });
}

// ---------------------------------------------------------------------------
// Update details (name / description / archived)
// ---------------------------------------------------------------------------

export type UpdateTenantRoleDetailsInput = {
  tenantId: string;
  roleId: string;
  name?: string;
  description?: string | null;
  isArchived?: boolean;
  expectedUpdatedAt: string;
  expectedPermissionKeys: readonly string[];
  actorUserId: string;
};

export async function updateTenantRoleDetails(
  input: UpdateTenantRoleDetailsInput,
): Promise<TenantRoleMutationResult> {
  const { tenantId, actorUserId } = input;
  const expectedKeys = new Set(parseRolePermissionKeys(input.expectedPermissionKeys));
  const audit = await requestAuditIdentity({ tenantId, actorUserId });

  return prisma.$transaction(async tx => {
    const role = await loadOwnedTenantRole(tenantId, input.roleId, tx);
    await requireAssignmentAuthority(tx, tenantId, actorUserId, TENANT_ROLES_MANAGE);
    const wantsIdentityChange = input.name !== undefined || input.description !== undefined;
    const wantsArchiveChange = input.isArchived !== undefined && input.isArchived !== role.isArchived;
    if (isProtectedRole(role) && (wantsIdentityChange || wantsArchiveChange)) {
      throw new ProtectedRoleError(
        `"${role.name}" ist eine systemgeschützte Rolle und kann nicht umbenannt, beschrieben oder archiviert werden.`,
      );
    }
    const currentPermissions = await tx.rolePermission.findMany({
      where: { roleId: role.id }, select: { permission: { select: { key: true } } },
    });
    const permissionKeys = currentPermissions.map(rp => rp.permission.key);
    if (role.updatedAt.toISOString() !== input.expectedUpdatedAt ||
        permissionKeys.length !== expectedKeys.size || permissionKeys.some(key => !expectedKeys.has(key))) {
      throw new RoleDomainError("STALE_REVIEW", "Die Rolle wurde zwischenzeitlich geändert. Bitte neu laden und erneut prüfen.", 409);
    }
    // Restoring a role re-enables its existing assignments. It is a grant,
    // not a cosmetic change: validate every live key against the actor ceiling.
    if (wantsArchiveChange && input.isArchived === false) {
      await assertTenantDelegationAllowed({ tenantId, actorUserId, permissionKeys }, tx as PrismaClient);
    }
    const data: { name?: string; description?: string | null; isArchived?: boolean } = {};
    if (input.name !== undefined) {
      const name = input.name.trim();
      if (!name || name.length > 120) throw new RoleValidationError("Der Rollenname muss 1 bis 120 Zeichen enthalten.");
      await assertUniqueTenantRoleName(tenantId, name, role.id, tx);
      data.name = name;
    }
    if (input.description !== undefined) data.description = input.description?.trim() || null;
    if (wantsArchiveChange) data.isArchived = input.isArchived;
    if (Object.keys(data).length === 0) throw new RoleValidationError("Keine Änderung angegeben.");
    const updated = await tx.role.update({
      where: { id: role.id, tenantId, scope: "TENANT", isTemplate: false }, data,
      select: { id: true, key: true, name: true, description: true, isSystem: true, isArchived: true, updatedAt: true },
    });
    await writeAuditRecord(tx, {
      ...audit, moduleKey: AUDIT_MODULE_KEY, entityType: "Role", entityId: updated.id,
      action: wantsArchiveChange ? (input.isArchived ? "ARCHIVE" : "RESTORE") : "UPDATE",
      beforeJson: { name: role.name, isArchived: role.isArchived, permissionKeys },
      afterJson: { name: updated.name, isArchived: updated.isArchived, permissionKeys },
    });
    return { ...updated, permissionKeys };
  }, { isolationLevel: "Serializable" });
}

// ---------------------------------------------------------------------------
// Permission matrix — bulk replace
// ---------------------------------------------------------------------------

export type SetTenantRolePermissionsInput = {
  tenantId: string;
  roleId: string;
  permissionKeys: readonly string[];
  expectedPermissionKeys: readonly string[];
  actorUserId: string;
};

export async function setTenantRolePermissions(
  input: SetTenantRolePermissionsInput,
): Promise<{ permissionKeys: string[] }> {
  const requestedKeys = parseRolePermissionKeys(input.permissionKeys);
  const expectedKeys = new Set(parseRolePermissionKeys(input.expectedPermissionKeys));
  const { tenantId, actorUserId } = input;
  const audit = await requestAuditIdentity({ tenantId, actorUserId });

  return prisma.$transaction(async tx => {
    const role = await loadOwnedTenantRole(tenantId, input.roleId, tx);
    if (role.isArchived) {
      throw new ArchivedRoleError("Archivierte Rollen können nicht bearbeitet werden.");
    }

    // Authority is checked against the same live database snapshot as the write.
    await requireAssignmentAuthority(tx, tenantId, actorUserId, TENANT_ROLES_MANAGE);
    await assertTenantDelegationAllowed({ tenantId, actorUserId, permissionKeys: requestedKeys }, tx as PrismaClient);

    const currentPermissions = await tx.rolePermission.findMany({
      where: { roleId: role.id },
      select: { permission: { select: { key: true } } },
    });
    const currentKeys = currentPermissions.map(rp => rp.permission.key);
    if (currentKeys.length !== expectedKeys.size || currentKeys.some(key => !expectedKeys.has(key))) {
      throw new RoleDomainError("STALE_REVIEW",
        "Die Berechtigungen wurden zwischenzeitlich geändert. Bitte neu laden und erneut prüfen.", 409);
    }

    const lockedRemovals = findLockedPermissionRemovals({
      isSystem: role.isSystem, currentKeys, requestedKeys,
    });
    if (lockedRemovals.length > 0) {
      throw new ProtectedRoleError(
        `Diese Berechtigung(en) sind für "${role.name}" systemkritisch und können nicht entfernt werden: ${lockedRemovals.join(", ")}`,
      );
    }

    const permissions = await resolveTenantPermissions(requestedKeys, tx);
    const permissionKeys = permissions.map(p => p.key);
    const vlCapabilityFlags = deriveTenantRoleVereinsleitungCapabilityFlags(permissionKeys);
    // Replace only a reviewed set; keep the derived capabilities and audit in
    // the same transaction, including an explicit, authorised empty list.
    await tx.rolePermission.deleteMany({ where: { roleId: role.id } });
    if (permissions.length > 0) {
      await tx.rolePermission.createMany({
        data: permissions.map(p => ({ roleId: role.id, permissionId: p.id })),
        skipDuplicates: true,
      });
    }
    await tx.role.update({
      where: { id: role.id, tenantId, scope: "TENANT", isArchived: false, isTemplate: false },
      data: vlCapabilityFlags,
    });
    await writeAuditRecord(tx, {
      ...audit,
      moduleKey: AUDIT_MODULE_KEY,
      entityType: "Role",
      entityId: role.id,
      action: "PERMISSIONS_CHANGE",
      beforeJson: { permissionKeys: currentKeys },
      afterJson: { permissionKeys, ...vlCapabilityFlags },
    });
    return { permissionKeys };
  }, { isolationLevel: "Serializable" });
}

// ---------------------------------------------------------------------------
// Assignment — assign / remove
// ---------------------------------------------------------------------------

export type AssignTenantRoleInput = {
  tenantId: string;
  roleId: string;
  userId: string;
  actorUserId: string;
};

/** Idempotent: assigning a user who already holds the role is a no-op success. */
export async function assignTenantRoleToUser(
  input: AssignTenantRoleInput,
): Promise<{ assigned: boolean }> {
  const role = await loadOwnedTenantRole(input.tenantId, input.roleId);

  if (role.isArchived) {
    throw new ArchivedRoleError("Archivierte Rollen können nicht zugewiesen werden.");
  }

  await assertTenantDelegationAllowed({
    tenantId: input.tenantId,
    actorUserId: input.actorUserId,
    roleIds: [role.id],
  });

  const membership = await prisma.tenantMembership.findUnique({
    where: { tenantId_userId: { tenantId: input.tenantId, userId: input.userId } },
    select: { isActive: true },
  });
  if (!membership) throw new RoleUserNotFoundError();
  if (!membership.isActive) throw new InactiveMembershipError();

  // ORG-ACCESS-01: look up tenant-wide assignment only (orgUnitId IS NULL).
  // Scoped assignments (orgUnitId set) are a separate concept and do not
  // conflict with tenant-wide ones. The old @@unique([userId, roleId]) is
  // replaced by partial indexes — findUnique({ where: { userId_roleId } })
  // is no longer available; use findFirst with explicit orgUnitId: null.
  const existing = await prisma.userRole.findFirst({
    where: { userId: input.userId, roleId: role.id, orgUnitId: null },
    select: { tenantId: true, scopeMode: true },
  });

  if (existing) {
    // Never turn inconsistent legacy data into an effective grant during a retry.
    if (existing.tenantId !== input.tenantId || existing.scopeMode !== null) {
      throw new RoleValidationError("Die bestehende Zuweisung muss zuerst geprüft werden.");
    }
    return { assigned: false };
  }

  const audit = await requestAuditIdentity({ tenantId: input.tenantId, actorUserId: input.actorUserId });
  await prisma.$transaction(async tx => {
    await requireAssignmentAuthority(tx, input.tenantId, input.actorUserId, TENANT_ROLES_ASSIGN, {
      userId: input.userId, roleIds: [role.id], requireActive: true,
    });
    await tx.userRole.create({
      data: { userId: input.userId, roleId: role.id, tenantId: input.tenantId },
    });

    await writeAuditRecord(tx, {
      ...audit,
      moduleKey: AUDIT_MODULE_KEY,
      entityType: "UserRole",
      entityId: `${input.userId}:${role.id}`,
      action: "USER_ASSIGNED",
      afterJson: { tenantId: input.tenantId, roleId: role.id, roleName: role.name, userId: input.userId },
    });
  }, { isolationLevel: "Serializable" });

  return { assigned: true };
}

// Re-read the original endpoint grant inside the same transaction as the
// write. An editor may revoke a role without being able to grant its keys.
async function requireAssignmentAuthority(
  tx: Prisma.TransactionClient, tenantId: string, actorUserId: string,
  allowed: readonly string[],
  additions?: { userId: string; roleIds: string[]; requireActive: boolean },
) {
  const tenant = await tx.tenant.findUniqueOrThrow({
    where: { id: tenantId }, select: { key: true },
  });
  const rights = await readFreshRecordPermissions(tx, {
    tenantId, tenantKey: tenant.key, userId: actorUserId,
  });
  if (!rights || !allowed.some(key => rights.tenant.includes(key) || rights.platform.includes(key))) {
    throw new DelegationForbiddenError();
  }
  if (additions?.roleIds.length) {
    const target = await tx.tenantMembership.findUnique({
      where: { tenantId_userId: { tenantId, userId: additions.userId } },
      select: { isActive: true },
    });
    if (!target) throw new RoleUserNotFoundError();
    if (additions.requireActive && !target.isActive) throw new InactiveMembershipError();

    // Revalidate the ceiling against current role contents at write time.
    // Existing, untouched grants need not be delegable by this editor.
    const eligible = await tx.role.findMany({
      where: {
        id: { in: additions.roleIds }, tenantId, scope: "TENANT", isTemplate: false, isArchived: false,
        rolePermissions: { every: { permission: {
          scope: "TENANT", grantableByAdmin: true, key: { in: [...rights.tenant] },
        } } },
      },
      select: { id: true },
    });
    if (eligible.length !== additions.roleIds.length) throw new DelegationForbiddenError();
  }
  return tenant;
}

export type RemoveTenantRoleAssignmentInput = {
  tenantId: string;
  roleId: string;
  userId: string;
  actorUserId: string;
};

/**
 * Removes a UserRole assignment only — never touches TenantMembership.
 * Blocks removal of the last active assignee of an `isSystem` role within
 * the tenant (the "last required Club Admin" safeguard), generalized to any
 * protected system role rather than a display-label match.
 */
export async function removeTenantRoleAssignment(
  input: RemoveTenantRoleAssignmentInput,
): Promise<{ removed: boolean }> {
  const role = await loadOwnedTenantRole(input.tenantId, input.roleId);

  // ORG-ACCESS-01: look up tenant-wide assignment only (orgUnitId IS NULL).
  // Scoped assignments are managed separately and are never touched by this function.
  const existing = await prisma.userRole.findFirst({
    where: { userId: input.userId, roleId: role.id, orgUnitId: null, scopeMode: null },
    select: { id: true, tenantId: true },
  });

  if (!existing || existing.tenantId !== input.tenantId) {
    // Nothing to remove — idempotent no-op.
    return { removed: false };
  }

  const audit = await requestAuditIdentity({ tenantId: input.tenantId, actorUserId: input.actorUserId });
  await prisma.$transaction(async (tx) => {
    const tenant = await requireAssignmentAuthority(tx, input.tenantId, input.actorUserId, TENANT_ROLES_ASSIGN);
    if (isProtectedRole(role)) {
      const remaining = role.key === getTenantClubAdminRoleKey(tenant.key)
        ? await hasOtherTenantAdmin(tx, input.tenantId, tenant.key, input.userId)
        : await tx.userRole.count({
          where: {
            roleId: role.id, tenantId: input.tenantId, orgUnitId: null, scopeMode: null,
            userId: { not: input.userId },
            user: { isActive: true, tenantMemberships: { some: { tenantId: input.tenantId, isActive: true } } },
          },
        });
      if (!remaining) {
        throw new LastRequiredAdminError(
          `"${role.name}" kann diesem Benutzer nicht entzogen werden — er/sie ist der letzte aktive Träger dieser systemkritischen Rolle in diesem Mandanten.`,
        );
      }
    }

    await tx.userRole.delete({
      where: { id: existing.id, tenantId: input.tenantId, userId: input.userId,
        roleId: role.id, orgUnitId: null, scopeMode: null },
    });
    await writeAuditRecord(tx, {
      ...audit,
      moduleKey: AUDIT_MODULE_KEY,
      entityType: "UserRole",
      entityId: `${input.userId}:${role.id}`,
      action: "USER_REMOVED",
      beforeJson: { tenantId: input.tenantId, roleId: role.id, roleName: role.name, userId: input.userId },
    });
  }, { isolationLevel: "Serializable" });

  return { removed: true };
}

// ---------------------------------------------------------------------------
// USER-ADMIN-02C — Bulk role sync for user detail page
// ---------------------------------------------------------------------------

export type SetTenantUserRolesInput = {
  tenantId: string;
  userId: string;
  /** Server-only. An invitation is additive and cannot replace an existing role set. */
  source?: "invitation";
  /** Full set in the editor, additions only on invitation. */
  roleIds: readonly string[];
  actorUserId: string;
};

export type SetTenantUserRolesResult = {
  /** Names of roles newly assigned in this call. */
  assigned: string[];
  /** Names of roles removed in this call. */
  removed: string[];
};

/**
 * Syncs the TENANT-scoped roles for a user within a tenant to exactly the
 * given `roleIds` set, adding and removing in a single transaction.
 *
 * Safety invariants:
 *  - All requested role IDs must be TENANT-scoped and owned by `tenantId`;
 *    cross-tenant or PLATFORM role IDs are rejected with RoleNotFoundError.
 *  - Archived roles are rejected (ArchivedRoleError).
 *  - Assignment and removal are permitted regardless of TenantMembership.isActive
 *    so admins can manage roles for inactive members (preserving roles for later
 *    reactivation). TenantMembership.isActive is NEVER modified.
 *  - Only the canonical Club Admin role (`club_admin__<tenantKey>`) is protected
 *    from last-holder removal (LastRequiredAdminError). All other isSystem roles
 *    are not last-holder-protected here. Uses getTenantClubAdminRoleKey — no
 *    fuzzy name matching.
 *  - PLATFORM UserRole records (tenantId: null) and other-tenant assignments
 *    are never touched — only TENANT rows for this exact tenant.
 */
export async function setTenantUserRoles(
  input: SetTenantUserRolesInput,
): Promise<SetTenantUserRolesResult> {
  const { tenantId, userId, roleIds, actorUserId } = input;

  // 1. Verify the user has a TenantMembership in this tenant (any state).
  const membership = await prisma.tenantMembership.findUnique({
    where: { tenantId_userId: { tenantId, userId } },
    select: { isActive: true },
  });
  if (!membership) throw new RoleUserNotFoundError();

  // 2. Validate requested role IDs: must be TENANT-scoped, belong to this
  //    tenant, and not archived. Cross-tenant or PLATFORM IDs yield the same
  //    error as "not found" — no existence leakage.
  const deduped = Array.from(new Set(roleIds));

  const validRoles =
    deduped.length > 0
      ? await prisma.role.findMany({
          where: { id: { in: deduped }, scope: "TENANT", tenantId, isTemplate: false },
          select: { id: true, name: true, isSystem: true, isArchived: true },
        })
      : [];

  if (validRoles.length !== deduped.length) {
    throw new RoleNotFoundError();
  }

  const archivedRole = validRoles.find((r) => r.isArchived);
  if (archivedRole) {
    throw new ArchivedRoleError(
      `Die Rolle "${archivedRole.name}" ist archiviert und kann nicht zugewiesen werden.`,
    );
  }

  // 3. Fetch the current TENANT-scoped TENANT-WIDE assignments for this user in this tenant.
  // ORG-ACCESS-01: only consider orgUnitId=null rows here; scoped assignments
  // (orgUnitId set) are a separate concept and must not be clobbered by
  // this bulk-sync operation.
  const current = await prisma.userRole.findMany({
    where: tenantAssignmentFilter(tenantId, userId),
    select: {
      id: true,
      roleId: true,
      role: { select: { id: true, key: true, name: true } },
    },
  });

  const currentRoleIds = new Set(current.map((ur) => ur.roleId));
  const requestedSet = new Set(deduped);

  const toAdd = deduped.filter((id) => !currentRoleIds.has(id));
  const toRemove = input.source === "invitation" ? [] : current.filter((ur) => !requestedSet.has(ur.roleId));

  // 3b. Grant ceiling: only newly assigned roles must be delegable by the actor.
  // Unchanged existing assignments are not re-validated — preserving a role the
  // actor cannot delegate is allowed; adding one they cannot is not.
  if (toAdd.length > 0) {
    await assertTenantDelegationAllowed({
      tenantId,
      actorUserId,
      roleIds: toAdd,
    });
  }

  const addedRoles = validRoles.filter((r) => toAdd.includes(r.id));
  // Concurrent removals must read the remaining active admins and write in
  // one serializable transaction. A conflict aborts without replaying stale intent.
  if (toAdd.length || toRemove.length) {
    const audit = await requestAuditIdentity({ tenantId, actorUserId });
    await prisma.$transaction(async (tx) => {
      const allowed = input.source === "invitation"
        ? [...TENANT_USER_ROLES_SYNC, PERMISSIONS.USERS_INVITE] : TENANT_USER_ROLES_SYNC;
      const tenant = await requireAssignmentAuthority(tx, tenantId, actorUserId, allowed, {
        userId, roleIds: toAdd, requireActive: false,
      });
      if (toRemove.length) {
        const adminKey = getTenantClubAdminRoleKey(tenant.key);
        const admin = toRemove.find(row => row.role.key === adminKey);
        if (admin) {
          const remaining = await hasOtherTenantAdmin(tx, tenantId, tenant.key, userId);
          if (!remaining) throw new LastRequiredAdminError(
            "Der letzte aktive Vereinsadministrator kann nicht entfernt werden.",
          );
        }
      }
      for (const row of toRemove) {
        await tx.userRole.delete({ where: { id: row.id, tenantId, userId, orgUnitId: null, scopeMode: null, roleId: row.roleId } });
      }
      for (const roleId of toAdd) {
        await tx.userRole.create({ data: { userId, roleId, tenantId } });
      }
      for (const role of addedRoles) {
        await writeAuditRecord(tx, {
          ...audit,
          moduleKey: AUDIT_MODULE_KEY,
          entityType: "UserRole",
          entityId: `${userId}:${role.id}`,
          action: "USER_ASSIGNED",
          afterJson: { tenantId, roleId: role.id, roleName: role.name, userId },
        });
      }

      for (const ur of toRemove) {
        await writeAuditRecord(tx, {
          ...audit,
          moduleKey: AUDIT_MODULE_KEY,
          entityType: "UserRole",
          entityId: `${userId}:${ur.roleId}`,
          action: "USER_REMOVED",
          beforeJson: { tenantId, roleId: ur.roleId, roleName: ur.role.name, userId },
        });
      }
    }, { isolationLevel: "Serializable" });
  }

  return {
    assigned: addedRoles.map((r) => r.name),
    removed: toRemove.map((ur) => ur.role.name),
  };
}
