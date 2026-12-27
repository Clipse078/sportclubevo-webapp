/**
 * lib/roles/scoped-mutations.ts
 *
 * ORG-ACCESS-02: OrgUnit-scoped role assignment mutations.
 *
 * Scoped assignments complement the existing tenant-wide UserRole rows:
 *   orgUnitId = null  → tenant-wide (managed by lib/roles/mutations.ts)
 *   orgUnitId set     → OrgUnit-scoped (managed by this module)
 *
 * Invariants enforced here:
 *   - tenantId always resolved server-side from the caller's session
 *   - Role must be TENANT-scoped, owned by the given tenant, not archived
 *   - Role must NOT be the tenant's canonical Club Admin role (tenant-wide only)
 *   - PLATFORM roles are rejected
 *   - OrgUnit must belong to the given tenant
 *   - User and membership must be active in the active tenant
 *   - Exact duplicates (userId, roleId, orgUnitId) are rejected (or no-op on idempotent assign)
 *   - Removing one scoped assignment never touches other scoped or tenant-wide assignments
 *   - Assignment and audit entry commit together
 */

import { prisma } from "@/lib/db/prisma";
import { requestAuditIdentity, writeAuditRecord } from "@/lib/audit/log-action";
import {
  ArchivedRoleError,
  DelegationForbiddenError,
  RoleDomainError,
  RoleNotFoundError,
  RoleUserNotFoundError,
  RoleValidationError,
} from "@/lib/roles/errors";
import { getTenantClubAdminRoleKey, CLUB_ADMIN_TEMPLATE_KEY } from "@/lib/roles/tenant-role-keys";
import { readFreshRecordPermissions } from "@/lib/permissions/services/effective-permission-resolver";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import type { OrgUnitScopeMode, Prisma } from "@prisma/client";
import { activeRootedOrgUnitWhere } from "@/lib/org/active-unit-tree";

const AUDIT_MODULE_KEY = "roles";

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

type RoleRow = {
  id: string;
  key: string;
  scope: string;
  tenantId: string | null;
  name: string;
  isSystem: boolean;
  isArchived: boolean;
};

/** Load a TENANT-scoped role owned by `tenantId`. Rejects PLATFORM and cross-tenant roles. */
async function loadOwnedTenantRole(tx: Prisma.TransactionClient, tenantId: string, roleId: string): Promise<RoleRow> {
  const role = await tx.role.findFirst({
    where: { id: roleId, scope: "TENANT", tenantId, isTemplate: false },
    select: {
      id: true,
      key: true,
      scope: true,
      tenantId: true,
      name: true,
      isSystem: true,
      isArchived: true,
    },
  });
  if (!role) throw new RoleNotFoundError();
  return role;
}

/** Rejects the canonical Club Admin role from being used as a scoped responsibility. */
async function assertNotClubAdminRole(
  tx: Prisma.TransactionClient,
  role: RoleRow,
  tenantId: string,
): Promise<void> {
  const tenant = await tx.tenant.findUnique({
    where: { id: tenantId },
    select: { key: true },
  });
  if (!tenant) throw new RoleValidationError("Mandant nicht gefunden.");

  const clubAdminKey = getTenantClubAdminRoleKey(tenant.key);
  if (role.key === clubAdminKey || role.key === CLUB_ADMIN_TEMPLATE_KEY) {
    throw new RoleDomainError(
      "SCOPE_MISMATCH",
      "Tenant Admin gilt für den gesamten Verein. Eine Beschränkung auf eine Einheit ist nicht möglich.",
      409,
    );
  }
}

/** Verify that the OrgUnit exists and belongs to `tenantId`. */
async function assertOrgUnitBelongsToTenant(
  tx: Prisma.TransactionClient,
  tenantId: string,
  orgUnitId: string,
): Promise<{ id: string; name: string }> {
  const orgUnit = await tx.orgUnit.findFirst({
    where: { id: orgUnitId, ...activeRootedOrgUnitWhere(tenantId) },
    select: { id: true, name: true },
  });
  if (!orgUnit) {
    throw new RoleValidationError(
      "Organisationseinheit nicht gefunden oder gehört nicht zu diesem Mandanten.",
    );
  }
  return orgUnit;
}

// Server-selected entry point, never read from the request body.
type ScopedAssignmentSource = "organisation" | "user-admin" | "invitation";

async function requireScopedAuthority(
  tx: Prisma.TransactionClient, tenantId: string, actorUserId: string,
  source: ScopedAssignmentSource,
) {
  const tenant = await tx.tenant.findUnique({ where: { id: tenantId }, select: { key: true } });
  const rights = tenant && await readFreshRecordPermissions(tx, {
    tenantId, tenantKey: tenant.key, userId: actorUserId,
  });
  const allowed = source === "user-admin" ? [PERMISSIONS.USERS_MANAGE]
    : source === "invitation" ? [PERMISSIONS.USERS_INVITE]
    : [PERMISSIONS.ORG_MANAGE, PERMISSIONS.ROLES_ASSIGN, PERMISSIONS.USERS_MANAGE];
  if (!rights || !allowed.some(key => rights.tenant.includes(key) || rights.platform.includes(key))) {
    throw new DelegationForbiddenError();
  }
  return rights;
}

// Scope alone never authorises delegation. Re-read role contents inside the
// serializable transaction and enforce the actor's current tenant-wide ceiling.
async function requireScopedDelegation(
  tx: Prisma.TransactionClient, tenantId: string, roleId: string, tenantKeys: readonly string[],
) {
  const eligible = await tx.role.findFirst({
    where: {
      id: roleId, tenantId, scope: "TENANT", isTemplate: false, isArchived: false,
      rolePermissions: { every: { permission: {
        scope: "TENANT", grantableByAdmin: true, key: { in: [...tenantKeys] },
      } } },
    },
    select: { id: true },
  });
  if (!eligible) throw new DelegationForbiddenError();
}

// ---------------------------------------------------------------------------
// Read — list scoped assignments for an OrgUnit
// ---------------------------------------------------------------------------

// A denormalized tenantId on UserRole does not establish ownership of the linked
// unit or user. Check each relation before projecting names into the directory.
function activeUnitAssignments(tenantId: string) {
  return {
    tenantId, scopeMode: { not: null },
    role: { scope: "TENANT" as const, tenantId, isArchived: false, isTemplate: false },
    orgUnit: activeRootedOrgUnitWhere(tenantId),
    user: { isActive: true, tenantMemberships: { some: { tenantId, isActive: true, tenant: { status: "ACTIVE" as const } } } },
  };
}

export type ScopedRoleAssignment = {
  id: string;
  userId: string;
  roleId: string;
  roleName: string;
  roleKey: string;
  scopeMode: OrgUnitScopeMode;
  orgUnitId: string;
  orgUnitName: string;
  firstName: string;
  lastName: string;
  email: string;
  /** True when Person.userId links this user to a Person record. */
  hasLinkedPerson: boolean;
  createdAt: Date;
};

/**
 * Returns all scoped UserRole assignments for a given OrgUnit.
 * Only rows where `orgUnitId = orgUnitId` and the role belongs to `tenantId`.
 */
export async function getScopedAssignmentsForOrgUnit(
  tenantId: string,
  orgUnitId: string,
): Promise<ScopedRoleAssignment[]> {
  const rows = await prisma.userRole.findMany({
    where: {
      ...activeUnitAssignments(tenantId), orgUnitId,
    },
    orderBy: [{ role: { name: "asc" } }, { user: { lastName: "asc" } }],
    select: {
      id: true,
      userId: true,
      roleId: true,
      scopeMode: true,
      orgUnitId: true,
      createdAt: true,
      role: { select: { name: true, key: true } },
      orgUnit: { select: { name: true } },
      user: {
        select: {
          firstName: true,
          lastName: true,
          email: true,
          person: { where: { tenantId }, select: { id: true } },
        },
      },
    },
  });

  return rows
    .filter((r) => r.orgUnitId !== null && r.scopeMode !== null && r.orgUnit !== null)
    .map((r) => ({
      id: r.id,
      userId: r.userId,
      roleId: r.roleId,
      roleName: r.role.name,
      roleKey: r.role.key,
      scopeMode: r.scopeMode as OrgUnitScopeMode,
      orgUnitId: r.orgUnitId as string,
      orgUnitName: r.orgUnit!.name,
      firstName: r.user.firstName,
      lastName: r.user.lastName,
      email: r.user.email,
      hasLinkedPerson: r.user.person !== null,
      createdAt: r.createdAt,
    }));
}

/**
 * Returns active scoped UserRole assignments for a given user in a tenant.
 * Used by the consolidated user detail view.
 */
export async function getScopedAssignmentsForUser(
  tenantId: string,
  userId: string,
): Promise<ScopedRoleAssignment[]> {
  const rows = await prisma.userRole.findMany({
    where: {
      ...activeUnitAssignments(tenantId), userId, orgUnitId: { not: null },
    },
    orderBy: [{ orgUnit: { name: "asc" } }, { role: { name: "asc" } }],
    select: {
      id: true,
      userId: true,
      roleId: true,
      scopeMode: true,
      orgUnitId: true,
      createdAt: true,
      role: { select: { name: true, key: true } },
      orgUnit: { select: { name: true } },
      user: {
        select: {
          firstName: true,
          lastName: true,
          email: true,
          person: { where: { tenantId }, select: { id: true } },
        },
      },
    },
  });

  return rows
    .filter((r) => r.orgUnitId !== null && r.scopeMode !== null && r.orgUnit !== null)
    .map((r) => ({
      id: r.id,
      userId: r.userId,
      roleId: r.roleId,
      roleName: r.role.name,
      roleKey: r.role.key,
      scopeMode: r.scopeMode as OrgUnitScopeMode,
      orgUnitId: r.orgUnitId as string,
      orgUnitName: r.orgUnit!.name,
      firstName: r.user.firstName,
      lastName: r.user.lastName,
      email: r.user.email,
      hasLinkedPerson: r.user.person !== null,
      createdAt: r.createdAt,
    }));
}

// ---------------------------------------------------------------------------
// Assign — create a scoped role assignment
// ---------------------------------------------------------------------------

export type AssignScopedRoleInput = {
  tenantId: string;
  userId: string;
  roleId: string;
  orgUnitId: string;
  /**
   * THIS_ORG_UNIT — permission applies to the exact OrgUnit only.
   * THIS_ORG_UNIT_AND_DESCENDANTS — applies to the OrgUnit and all descendants.
   * Defaults to THIS_ORG_UNIT when not provided.
   */
  scopeMode?: OrgUnitScopeMode;
  actorUserId: string;
  source?: ScopedAssignmentSource;
};

export type AssignScopedRoleResult = {
  assigned: boolean;
  userRoleId: string;
};

/**
 * Creates a scoped UserRole assignment.
 *
 * Idempotent: if the exact same (userId, roleId, orgUnitId) already exists,
 * returns { assigned: false } without error. Updating scopeMode on an existing
 * assignment is NOT supported — callers must remove and re-create.
 */
export async function assignScopedRoleToUser(
  input: AssignScopedRoleInput,
): Promise<AssignScopedRoleResult> {
  const { tenantId, userId, roleId, orgUnitId, actorUserId } = input;
  const scopeMode: OrgUnitScopeMode = input.scopeMode ?? "THIS_ORG_UNIT";

  if (scopeMode !== "THIS_ORG_UNIT" && scopeMode !== "THIS_ORG_UNIT_AND_DESCENDANTS") {
    throw new RoleValidationError("Ungültiger Geltungsbereich.");
  }
  const audit = await requestAuditIdentity({ tenantId, actorUserId });
  return prisma.$transaction(async tx => {
    const rights = await requireScopedAuthority(tx, tenantId, actorUserId, input.source ?? "organisation");

    // Keep eligibility, duplicate detection, mutation and audit in one snapshot.
    const role = await loadOwnedTenantRole(tx, tenantId, roleId);
    if (role.isArchived) {
      throw new ArchivedRoleError("Archivierte Rollen können nicht als Zuständigkeit zugewiesen werden.");
    }
    await assertNotClubAdminRole(tx, role, tenantId);
    await requireScopedDelegation(tx, tenantId, role.id, rights.tenant);
    const orgUnit = await assertOrgUnitBelongsToTenant(tx, tenantId, orgUnitId);
    const membership = await tx.tenantMembership.findUnique({
      where: { tenantId_userId: { tenantId, userId }, isActive: true,
        user: { isActive: true }, tenant: { status: "ACTIVE" } },
      select: { id: true },
    });
    if (!membership) throw new RoleUserNotFoundError();

    const existing = await tx.userRole.findFirst({
      where: { tenantId, userId, roleId, orgUnitId },
      select: { id: true, scopeMode: true },
    });
    if (existing) {
      if (existing.scopeMode !== scopeMode) {
        throw new RoleDomainError("SCOPE_MISMATCH",
          "Diese Zuweisung hat bereits einen anderen Geltungsbereich. Bitte vor der Änderung prüfen.", 409);
      }
      return { assigned: false, userRoleId: existing.id };
    }

    const created = await tx.userRole.create({
      data: {
        userId,
        roleId,
        tenantId,
        orgUnitId,
        scopeMode,
      },
      select: { id: true },
    });

    await writeAuditRecord(tx, {
      ...audit,
      moduleKey: AUDIT_MODULE_KEY,
      entityType: "UserRole",
      entityId: created.id,
      action: "USER_ASSIGNED",
      afterJson: {
        tenantId,
        roleId,
        roleName: role.name,
        userId,
        orgUnitId,
        orgUnitName: orgUnit.name,
        scopeMode,
      },
    });

    return { assigned: true, userRoleId: created.id };
  }, { isolationLevel: "Serializable" });
}

// ---------------------------------------------------------------------------
// Remove — delete a scoped role assignment by its UserRole.id
// ---------------------------------------------------------------------------

export type RemoveScopedRoleInput = {
  expectedUserId?: string;
  expectedOrgUnitId?: string;
  source?: Exclude<ScopedAssignmentSource, "invitation">;
  tenantId: string;
  userRoleId: string;
  actorUserId: string;
};

export type RemoveScopedRoleResult = {
  removed: boolean;
};

/**
 * Removes a single scoped UserRole assignment identified by its id.
 *
 * Safety checks:
 *   - The row must exist, belong to `tenantId`, and have a non-null orgUnitId
 *     (i.e. be a scoped assignment, not a tenant-wide one).
 *   - Removing one scoped assignment never touches other assignments for the same
 *     user, role, or OrgUnit.
 *   - The Club Admin protection (last-admin guard) is irrelevant here: Club Admin
 *     can never be a scoped assignment (assertNotClubAdminRole on write).
 */
export async function removeScopedRoleAssignment(
  input: RemoveScopedRoleInput,
): Promise<RemoveScopedRoleResult> {
  const { tenantId, userRoleId, actorUserId } = input;

  const audit = await requestAuditIdentity({ tenantId, actorUserId });
  return prisma.$transaction(async tx => {
    await requireScopedAuthority(tx, tenantId, actorUserId, input.source ?? "organisation");
    const existing = await tx.userRole.findFirst({
      where: { id: userRoleId, tenantId, orgUnitId: input.expectedOrgUnitId ?? { not: null }, orgUnit: { tenantId },
        ...(input.expectedUserId !== undefined ? { userId: input.expectedUserId } : {}) },
      select: {
        id: true,
        userId: true,
        roleId: true,
        orgUnitId: true,
        scopeMode: true,
        role: { select: { name: true, scope: true } },
        orgUnit: { select: { name: true } },
      },
    });

    if (!existing || existing.orgUnitId === null ||
        (input.expectedUserId !== undefined && existing.userId !== input.expectedUserId) ||
        (input.expectedOrgUnitId !== undefined && existing.orgUnitId !== input.expectedOrgUnitId)) {
      return { removed: false };
    }

    // Tenant isolation: the row's role must also be TENANT-scoped and owned by tenantId.
    const roleOwnedByTenant = await tx.role.findFirst({
      where: { id: existing.roleId, scope: "TENANT", tenantId },
      select: { id: true },
    });
    if (!roleOwnedByTenant) {
      throw new RoleValidationError(
        "Die Zuweisung gehört nicht zum aktiven Mandanten.",
      );
    }

    await tx.userRole.delete({ where: { id: existing.id, tenantId, userId: existing.userId, orgUnitId: existing.orgUnitId, scopeMode: existing.scopeMode, roleId: existing.roleId } });

    await writeAuditRecord(tx, {
      ...audit,
      moduleKey: AUDIT_MODULE_KEY,
      entityType: "UserRole",
      entityId: existing.id,
      action: "USER_REMOVED",
      beforeJson: {
        tenantId,
        roleId: existing.roleId,
        roleName: existing.role.name,
        userId: existing.userId,
        orgUnitId: existing.orgUnitId,
        orgUnitName: existing.orgUnit?.name ?? null,
        scopeMode: existing.scopeMode,
      },
    });
    return { removed: true };
  }, { isolationLevel: "Serializable" });
}
