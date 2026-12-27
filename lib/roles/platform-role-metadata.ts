import { prisma } from "@/lib/db/prisma";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import { acquirePlatformSuperAdminMutationLock } from "@/lib/security/platform-superadmin";
import { assertPlatformRoleDelegation, loadPlatformMutationAuthority } from "@/lib/roles/platform-mutation-authority";
import { ArchivedRoleError, ProtectedRoleError, RoleDomainError, RoleNotFoundError, RoleValidationError } from "@/lib/roles/errors";

export function parsePlatformRoleDetails(value: unknown, creating: boolean) {
  if (!value || typeof value !== "object") throw new RoleValidationError("Gültige Rollendetails erforderlich.");
  const v = value as Record<string, unknown>;
  if (typeof v.name !== "string" || !v.name.trim() || v.name.trim().length > 160 ||
      (v.description != null && (typeof v.description !== "string" || v.description.length > 4000))) {
    throw new RoleValidationError("Rollenname oder Beschreibung ungültig.");
  }
  const flag = (key: string) => {
    if (creating && v[key] === undefined) return false;
    if (typeof v[key] !== "boolean") throw new RoleValidationError("Zusatzrechte müssen ausdrücklich als Ja oder Nein angegeben werden.");
    return v[key];
  };
  return {
    name: v.name.trim(),
    description: typeof v.description === "string" ? v.description.trim() || null : null,
    canAccessVereinsleitung: flag("canAccessVereinsleitung"),
    canAttendVereinsleitungMeetings: flag("canAttendVereinsleitungMeetings"),
  };
}

export function parseNewPlatformRoleKey(value: unknown) {
  if (typeof value !== "string" || !/^[a-zA-Z][a-zA-Z0-9_-]{0,99}$/.test(value)) {
    throw new RoleValidationError("Gültiger Rollenschlüssel erforderlich.");
  }
  if (/^(super_admin|club_admin|tenant_admin|user)(?:$|__)/i.test(value)) {
    throw new ProtectedRoleError("Systemrollenschlüssel sind reserviert.");
  }
  return value;
}

export function parsePlatformRoleRevision(value: unknown) {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value)) ||
      new Date(value).toISOString() !== value) {
    throw new RoleValidationError("Bitte den aktuellen Rollenstand neu laden und prüfen.");
  }
  return value;
}

type Details = ReturnType<typeof parsePlatformRoleDetails>;
const publicRoleFields = {
  id: true, key: true, name: true, description: true,
  canAccessVereinsleitung: true, canAttendVereinsleitungMeetings: true,
  updatedAt: true,
} as const;

export async function createPlatformRole(input: { actorUserId: string; key: string; details: Details }) {
  const key = parseNewPlatformRoleKey(input.key);
  // Actual actor and every capability are checked inside the shared lock.
  return prisma.$transaction(async tx => {
    await acquirePlatformSuperAdminMutationLock(tx);
    const authority = await loadPlatformMutationAuthority(tx, input.actorUserId);
    assertPlatformRoleDelegation(authority, { key, isSystem: false, ...input.details }, []);
    if (await tx.role.findUnique({ where: { key }, select: { id: true } })) {
      throw new RoleDomainError("DUPLICATE_ROLE_NAME", "Dieser Rollenschlüssel ist bereits vergeben.", 409);
    }
    const role = await tx.role.create({
      data: { key, ...input.details, scope: "PLATFORM", tenantId: null, isSystem: false },
      select: publicRoleFields,
    });
    await writeAuditRecord(tx, {
      tenantId: null, actorUserId: input.actorUserId, moduleKey: "roles", entityType: "Role",
      entityId: role.id, action: "PLATFORM_ROLE_CREATE",
      afterJson: { key, canAccessVereinsleitung: role.canAccessVereinsleitung, canAttendVereinsleitungMeetings: role.canAttendVereinsleitungMeetings },
    });
    return role;
  }, { isolationLevel: "ReadCommitted" });
}

export async function updatePlatformRole(input: { actorUserId: string; roleId: string; expectedUpdatedAt: string; details: Details }) {
  const expected = parsePlatformRoleRevision(input.expectedUpdatedAt);
  return prisma.$transaction(async tx => {
    await acquirePlatformSuperAdminMutationLock(tx);
    const authority = await loadPlatformMutationAuthority(tx, input.actorUserId);
    const role = await tx.role.findFirst({
      where: { id: input.roleId, scope: "PLATFORM", tenantId: null },
      select: { ...publicRoleFields, isSystem: true, isArchived: true, isTemplate: true,
        rolePermissions: { select: { permission: { select: { key: true } } } } },
    });
    if (!role) throw new RoleNotFoundError();
    if (role.isArchived || role.isTemplate) throw new ArchivedRoleError();
    if (role.updatedAt.toISOString() !== expected) {
      throw new RoleDomainError("STALE_REVIEW", "Die Rolle wurde zwischenzeitlich geändert. Bitte neu laden und erneut prüfen.", 409);
    }
    const keys = role.rolePermissions.map(rp => rp.permission.key);
    // Both removing and adding a privileged capability require authority.
    assertPlatformRoleDelegation(authority, role, keys);
    assertPlatformRoleDelegation(authority, { key: role.key, isSystem: role.isSystem, ...input.details }, keys);
    if ((role.isSystem || role.key === "super_admin") &&
        ((role.canAccessVereinsleitung && !input.details.canAccessVereinsleitung) ||
         (role.canAttendVereinsleitungMeetings && !input.details.canAttendVereinsleitungMeetings))) {
      throw new ProtectedRoleError("Ein Zusatzrecht einer Systemrolle kann hier nicht entzogen werden.");
    }
    const updated = await tx.role.update({
      where: { id: role.id },
      data: { ...input.details, updatedAt: new Date(Math.max(Date.now(), role.updatedAt.getTime() + 1)) },
      select: publicRoleFields,
    });
    await writeAuditRecord(tx, {
      tenantId: null, actorUserId: input.actorUserId, moduleKey: "roles", entityType: "Role",
      entityId: role.id, action: "PLATFORM_ROLE_UPDATE",
      beforeJson: { name: role.name, canAccessVereinsleitung: role.canAccessVereinsleitung, canAttendVereinsleitungMeetings: role.canAttendVereinsleitungMeetings },
      afterJson: { name: updated.name, canAccessVereinsleitung: updated.canAccessVereinsleitung, canAttendVereinsleitungMeetings: updated.canAttendVereinsleitungMeetings },
    });
    return updated;
  }, { isolationLevel: "ReadCommitted" });
}
