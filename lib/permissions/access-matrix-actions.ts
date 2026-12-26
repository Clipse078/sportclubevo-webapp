"use server";

import { tenantAdminChange } from "./tenant-admin-change";
import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import { getTenantClubAdminRoleKey } from "@/lib/roles/tenant-role-keys";
import { requireApiAnyPermission } from "./require-api-any-permission";
import { readFreshRecordPermissions } from "./services/effective-permission-resolver";
import { PERMISSIONS as P, type PermissionKey } from "./permissions";
import { separateKeys } from "./access-catalog";
import { editableKeys, validateSelection, type Review } from "./access-matrix";

const denied = { error: "Zugriff nicht verfügbar. Bitte Berechtigungen und Vereinsauswahl prüfen." } as const;
const stale = { error: "Die Rechte haben sich geändert. Bitte neu laden und erneut prüfen." } as const;
const auditScope = { moduleKey: "users", entityType: "UserPermissionOverride", action: "PERMISSION_MATRIX_EDIT" };

// Project only the ordinary feature keys. Never send raw audit JSON or actor IDs to the browser.
function auditedKeys(value: Prisma.JsonValue) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const keys = value.permissions;
  return Array.isArray(keys) ? editableKeys.filter(k => keys.includes(k)) : null;
}

async function inspect(tx: Prisma.TransactionClient, tenantId: string, actorId: string, userId: string) {
  const tenant = await tx.tenant.findFirst({
    where: { id: tenantId, status: "ACTIVE" },
    select: {
      key: true,
      tenantMemberships: {
        where: { userId: { in: [actorId, userId] }, isActive: true },
        select: { id: true, userId: true, updatedAt: true }, orderBy: { id: "asc" },
      },
    },
  });
  if (!tenant) return null;
  const memberships = tenant.tenantMemberships;
  const subject = memberships.find(m => m.userId === userId);
  if (!subject || !memberships.some(m => m.userId === actorId)) return null;
  const context = { tenantId, tenantKey: tenant.key };
  const actor = await readFreshRecordPermissions(tx, { ...context, userId: actorId });
  if (!actor || !(actor.platform.includes(P.USERS_MANAGE) ||
      (actor.tenant.includes(P.USERS_MANAGE_MEMBERSHIPS) && actor.tenant.includes(P.USERS_VIEW)))) return null;
  const adminKey = getTenantClubAdminRoleKey(tenant.key);
  const actorRole = await tx.userRole.findFirst({
    where: { userId: actorId, orgUnitId: null, scopeMode: null, OR: [
      ...(actor.platform.includes(P.USERS_MANAGE) ? [{
        tenantId: null, role: { key: "super_admin", scope: "PLATFORM" as const, tenantId: null,
          isSystem: true, isTemplate: false, isArchived: false },
      }] : []),
      ...(actor.tenant.includes(P.USERS_MANAGE_MEMBERSHIPS) && actor.tenant.includes(P.USERS_VIEW) ? [{
        tenantId, role: { key: adminKey, scope: "TENANT" as const, tenantId,
          isSystem: true, isTemplate: false, isArchived: false },
      }] : []),
    ] }, select: { id: true },
  });
  if (!actorRole) return null;
  const target = actorId === userId ? actor : await readFreshRecordPermissions(tx, { ...context, userId });
  if (!target) return null;

  const assignments = await tx.userRole.findMany({
    where: { userId, OR: [
      { tenantId: null, role: { scope: "PLATFORM", tenantId: null, isArchived: false } },
      { tenantId, role: { scope: "TENANT", tenantId, isArchived: false } },
    ] },
    select: { id: true, tenantId: true, orgUnitId: true, scopeMode: true,
      role: { select: { key: true, isSystem: true, isTemplate: true } } },
    orderBy: { id: "asc" },
  });
  const systemRoles = assignments.filter(a => !a.orgUnitId && !a.scopeMode &&
    a.role.isSystem && !a.role.isTemplate);
  const platform = systemRoles.some(a => a.tenantId === null && a.role.key === "super_admin");
  const admin = systemRoles.some(a => a.tenantId === tenantId && a.role.key === adminKey);
  const locked = userId === actorId || assignments.some(a => !a.tenantId || a.role.key === adminKey) ||
    [P.ROLES_MANAGE, P.ROLES_ASSIGN, P.USERS_MANAGE_MEMBERSHIPS].some(k => target.tenant.includes(k));
  const canChangeAdmin = actorId !== userId && !assignments.some(a => !a.tenantId) &&
        (actor.platform.includes(P.USERS_MANAGE) || actor.tenant.includes(P.ROLES_ASSIGN) ||
          actor.tenant.includes(P.ROLES_MANAGE)) && (admin || !locked);
  // Scope details are metadata only. A scoped role is never a club-wide grant.
  const scoped = assignments.flatMap(a => a.tenantId === tenantId && a.orgUnitId && a.scopeMode && !a.role.isTemplate
    ? [{ id: a.orgUnitId, includesChildren: a.scopeMode === "THIS_ORG_UNIT_AND_DESCENDANTS" }]
    : []);
  const canSeeUnits = actor.tenant.includes(P.ORG_VIEW);
  const units = canSeeUnits && scoped.length ? await tx.orgUnit.findMany({
    where: { tenantId, id: { in: scoped.map(s => s.id) }, status: "ACTIVE", archivedAt: null },
    select: { id: true, name: true }, orderBy: [{ name: "asc" }, { id: "asc" }],
  }) : [];
  const scopedAssignments = canSeeUnits ? units.flatMap(u =>
    scoped.filter(s => s.id === u.id).map(s => ({ unit: u.name, includesChildren: s.includesChildren }))) : null;
  const known = [...editableKeys, ...separateKeys];
  const installedRows = await tx.permission.findMany({
    where: { scope: "TENANT", key: { in: known } },
    select: { id: true, key: true, grantableByAdmin: true }, orderBy: { key: "asc" },
  });
  const installed = new Set(installedRows.map(p => p.key));
  const grantable = installedRows.filter(p => p.grantableByAdmin === true);
  const catalog = grantable.filter(p => editableKeys.some(k => k === p.key));
  const editable = locked ? [] : editableKeys.filter(key =>
    actor.tenant.includes(key) && catalog.some(p => p.key === key));
  const permissionNames = new Map(grantable.map(p => [p.id, p.key]));

  // The actor, roles and catalogue are immutable within this serializable operation.
  // Re-read the subject's actual grants, overrides and audit history after writes.
  async function project(effective: readonly string[]) {
    const overrides = await tx.userPermissionOverride.findMany({
      where: { tenantId, userId, permissionId: { in: grantable.map(p => p.id) } },
      select: { id: true, updatedAt: true, effect: true, permissionId: true },
      orderBy: { id: "asc" },
    });
    const history = await tx.auditLog.findMany({
      where: { ...auditScope, tenantId, entityId: userId },
      select: { createdAt: true, actorUserId: true, beforeJson: true, afterJson: true }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 10,
    });
    const current = editableKeys.filter(key => effective.includes(key));
    const individual = new Set(overrides.map(o => permissionNames.get(o.permissionId)));
    const revision = createHash("sha256").update(JSON.stringify({
      tenantId, actorId, userId, actorRole, memberships, assignments, current, editable, overrides, catalog,
    })).digest("hex");
    const review: Review = {
      tenantId, userId, revision, current, editable,
      canChangeAdmin,
      role: platform ? "SCE_SUPERADMIN" : admin ? "TENANT_ADMIN" : "USER",
      individual: known.filter(k => individual.has(k)),
      installed: known.filter(k => installed.has(k)),
      scopedAssignments,
      history: history.map(item => {
        const before = auditedKeys(item.beforeJson);
        const after = auditedKeys(item.afterJson);
        return {
          time: item.createdAt.toISOString(), byMe: item.actorUserId === actorId,
          added: before && after ? after.filter(k => !before.includes(k)) : [],
          removed: before && after ? before.filter(k => !after.includes(k)) : [],
        };
      }),
      separate: separateKeys.filter(key => installed.has(key) && effective.includes(key)),
    };
    return review;
  }

  return {
    review: await project(target.tenant),
    catalog,
    membershipId: subject.id, tenantKey: tenant.key, held: actor.tenant,
    async verify() {
      const saved = await readFreshRecordPermissions(tx, { ...context, userId });
      return saved && project(saved.tenant);
    },
  };
}

async function run(tenantId: string, userId: string, change?: { revision: string; selected: PermissionKey[] })
  : Promise<{ review: Review } | { error: string }> {
  try {
    if (typeof userId !== "string" || !userId.trim() || userId.length > 128 || !tenantId) return denied;
    const gate = await requireApiAnyPermission([P.USERS_MANAGE, P.USERS_VIEW]);
    if (!gate.ok) return denied;
    const user = gate.session.user;
    if (!user?.id || user.activeTenantId !== tenantId || user.isImpersonating ||
        (user.actorUserId && user.actorUserId !== user.id) ||
        (user.effectiveUserId && user.effectiveUserId !== user.id)) return denied;
    const actorId = user.id;
    return await prisma.$transaction(async tx => {
      const state = await inspect(tx, tenantId, actorId, userId);
      if (!state) return denied;
      const { review, catalog } = state;
      if (!change) return { review };
      if (review.revision !== change.revision) return stale;
      const next = validateSelection(review, change.selected);
      if (!next || !review.editable.length) return denied;
      const changed = review.editable.filter(key => review.current.includes(key) !== next.includes(key));
      if (!changed.length) return { review };
      for (const key of changed) {
        const permissionId = catalog.find(p => p.key === key)!.id;
        const effect = next.includes(key) ? "ALLOW" : "DENY";
        const identity = { tenantId, userId, permissionId };
        await tx.userPermissionOverride.upsert({
          where: { tenantId_userId_permissionId: identity },
          create: { ...identity, effect, createdByUserId: actorId, updatedByUserId: actorId },
          update: { effect, updatedByUserId: actorId },
        });
      }
      await writeAuditRecord(tx, {
        ...auditScope, tenantId, actorUserId: actorId, effectiveUserId: actorId, entityId: userId,
        beforeJson: { permissions: review.current }, afterJson: { permissions: next },
        metadataJson: { membershipId: state.membershipId },
      });
      const saved = await state.verify();
      if (!saved || JSON.stringify(saved.current) !== JSON.stringify(next)) {
        throw new Error("Access verification failed");
      }
      return { review: saved };
    }, { isolationLevel: "Serializable" });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2034") return stale;
    return { error: "Rechte konnten nicht bestätigt werden. Bitte neu laden." };
  }
}

export async function readAccessMatrix(tenantId: string, userId: string) {
  return run(tenantId, userId);
}

export async function saveAccessMatrix(tenantId: string, userId: string, revision: string, selected: PermissionKey[]) {
  return run(tenantId, userId, { revision, selected });
}

// Both preview and confirmation reload the exact actor and subject. The client
// cannot supply a role ID, tenant key, delta, or administrative authority.
export async function changeTenantAdmin(tenantId: string, userId: string, revision: string, confirmation: string | null) {
  try {
    if (typeof userId !== "string" || !userId.trim() || userId.length > 128 || !tenantId) return denied;
    const gate = await requireApiAnyPermission([P.USERS_MANAGE, P.USERS_VIEW]);
    if (!gate.ok) return denied;
    const user = gate.session.user;
    if (!user?.id || user.activeTenantId !== tenantId || user.isImpersonating ||
        (user.actorUserId && user.actorUserId !== user.id) ||
        (user.effectiveUserId && user.effectiveUserId !== user.id)) return denied;
    const actorId = user.id;
    return await prisma.$transaction(async tx => {
      const state = await inspect(tx, tenantId, actorId, userId);
      if (!state) return denied;
      if (state.review.revision !== revision) return stale;
      return tenantAdminChange(tx, actorId, state, confirmation);
    }, { isolationLevel: "Serializable" });
  } catch {
    return { error: "Rollenwechsel nicht bestätigt. Bitte neu laden." };
  }
}
