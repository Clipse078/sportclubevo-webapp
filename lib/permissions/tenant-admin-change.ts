import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import { getTenantClubAdminRoleKey } from "@/lib/roles/tenant-role-keys";
import { applyPermissionOverrides } from "./apply-permission-overrides";
import { readFreshRecordPermissions } from "./services/effective-permission-resolver";
import { PERMISSIONS as P } from "./permissions";
import type { Review } from "./access-matrix";

const denied = { error: "Rollenwechsel nicht verfügbar. Bitte Berechtigungen prüfen." };
const stale = { error: "Rechte geändert. Bitte neu laden und erneut prüfen." };
const essential = [P.USERS_VIEW, P.USERS_MANAGE_MEMBERSHIPS];

export async function tenantAdminChange(tx: Prisma.TransactionClient, actorId: string,
  state: { review: Review; membershipId: string; tenantKey: string; held: readonly string[] },
  confirmation: string | null) {
  const { review, membershipId, tenantKey, held } = state;
  const { tenantId, userId } = review;
  if (!review.canChangeAdmin || actorId === userId || review.role === "SCE_SUPERADMIN") return denied;
  const promote = review.role === "USER";
  const context = { tenantId, tenantKey, userId };
  const admin = await tx.role.findFirst({
    where: { tenantId, key: getTenantClubAdminRoleKey(tenantKey), scope: "TENANT",
      isSystem: true, isTemplate: false, isArchived: false },
    select: { id: true, rolePermissions: { select: { permission: {
      select: { key: true, scope: true, grantableByAdmin: true },
    } } } },
  });
  if (!admin) return denied;
  const keys = admin.rolePermissions.map(r => r.permission);
  if (promote && (!keys.length || keys.some(p => p.scope !== "TENANT" ||
    !p.grantableByAdmin || !held.includes(p.key)))) return denied;
  const rows = await tx.userRole.findMany({
    where: { tenantId, userId, orgUnitId: null, scopeMode: null,
      role: { scope: "TENANT", tenantId, isArchived: false } },
    select: { id: true, roleId: true, role: { select: { rolePermissions: {
      select: { permission: { select: { key: true, scope: true } } },
    } } } },
  });
  const assignments = rows.filter(row => row.roleId === admin.id);
  if (assignments.length !== (promote ? 0 : 1)) return stale;
  const overrides = await tx.userPermissionOverride.findMany({
    where: { tenantId, userId },
    select: { effect: true, permission: { select: { key: true, scope: true, grantableByAdmin: true } } },
  });
  const base = new Set(rows.filter(row => row.roleId !== admin.id).flatMap(row =>
    row.role.rolePermissions.filter(r => r.permission.scope === "TENANT").map(r => r.permission.key)));
  if (promote) for (const key of keys) base.add(key.key);
  const proposed = [...applyPermissionOverrides(base, overrides
    .filter(o => o.permission.scope === "TENANT" && o.permission.grantableByAdmin)
    .map(o => ({ permissionKey: o.permission.key, effect: o.effect })))].sort();
  if (promote && !essential.every(key => proposed.includes(key))) return denied;
  if (!promote) {
    const others = await tx.userRole.findMany({
      where: { tenantId, roleId: admin.id, userId: { not: userId }, orgUnitId: null, scopeMode: null,
        user: { isActive: true, tenantMemberships: { some: { tenantId, isActive: true } } } },
      select: { userId: true },
    });
    let valid = false;
    for (const other of others) {
      const effective = await readFreshRecordPermissions(tx, { ...context, userId: other.userId });
      if (effective && essential.every(k => effective.tenant.includes(k))) { valid = true; break; }
    }
    if (!valid) return { error: "Zuerst eine weitere aktive Person als Tenant Admin bestätigen." };
  }
  const before = await readFreshRecordPermissions(tx, context);
  if (!before || before.platform.length) return denied;
  const role = promote ? "TENANT_ADMIN" as const : "USER" as const;
  const revision = createHash("sha256").update(JSON.stringify([
    review.revision, membershipId, actorId, tenantId, userId, admin.id, role, before.tenant, proposed,
  ])).digest("hex");
  const added = proposed.filter(k => !before.tenant.includes(k));
  const removed = before.tenant.filter(k => !proposed.includes(k));
  if (confirmation === null) return { preview: { role, revision, added, removed } };
  if (confirmation !== revision) return stale;
  if (promote) await tx.userRole.create({ data: { tenantId, userId, roleId: admin.id } });
  else await tx.userRole.delete({ where: { id: assignments[0].id, tenantId, userId, roleId: admin.id,
    orgUnitId: null, scopeMode: null } });
  const persisted = await tx.userRole.findFirst({
    where: { tenantId, userId, roleId: admin.id, orgUnitId: null, scopeMode: null }, select: { id: true },
  });
  if (Boolean(persisted) !== promote) throw new Error("Role assignment verification failed");
  const after = await readFreshRecordPermissions(tx, context);
  if (!after || after.platform.length || JSON.stringify(after.tenant) !== JSON.stringify(proposed)) {
    throw new Error("Role verification failed");
  }
  await writeAuditRecord(tx, { tenantId, actorUserId: actorId, effectiveUserId: actorId,
    moduleKey: "users", entityType: "UserRole", entityId: userId, action: "TENANT_ADMIN_CHANGE",
    beforeJson: { role: review.role }, afterJson: { role }, metadataJson: { membershipId, added, removed } });
  return { saved: true as const };
}
