"use server";

import { isSerializationFailure } from "@/lib/consent/transaction-retry";
import { tenantAdminChange } from "./tenant-admin-change";
import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import { getTenantClubAdminRoleKey } from "@/lib/roles/tenant-role-keys";
import { requireApiAnyPermission } from "./require-api-any-permission";
import { readAccessMatrixOperator } from "./access-matrix-operator";
import { readFreshRecordSources } from "./services/effective-permission-resolver";
import { PERMISSIONS as P, type PermissionKey } from "./permissions";
import { separateKeys } from "./access-catalog";
import { domainCapabilityReview } from "./domain-access-policy";
import { editableKeys, ordinaryGrantKeys, validateSelection, type Review } from "./access-matrix";
import { activeRootedOrgUnitWhere } from "@/lib/org/active-unit-tree";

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
  const operator = await readAccessMatrixOperator(tx, { ...context, userId: actorId });
  if (!operator) return null;
  const { actor, actorRole } = operator;
  const adminKey = getTenantClubAdminRoleKey(tenant.key);
  const target = actorId === userId ? actor : await readFreshRecordSources(tx, { ...context, userId });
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
  const actorCanViewRoles = actor.tenant.includes(P.ROLES_VIEW) || actor.tenant.includes(P.ROLES_MANAGE);
  const canEditScope = !locked && canChangeAdmin && actor.tenant.includes(P.ROLES_ASSIGN);
  const scoped = assignments.flatMap(a => a.tenantId === tenantId && a.orgUnitId && a.scopeMode && !a.role.isTemplate
    ? [{ id: a.orgUnitId, assignmentId: a.id, includesChildren: a.scopeMode === "THIS_ORG_UNIT_AND_DESCENDANTS" }]
    : []);
  const canSeeUnits = actor.tenant.includes(P.ORG_VIEW);
  const units = canSeeUnits && scoped.length ? await tx.orgUnit.findMany({
    where: { ...activeRootedOrgUnitWhere(tenantId), id: { in: scoped.map(s => s.id) } },
    select: { id: true, name: true }, orderBy: [{ name: "asc" }, { id: "asc" }],
  }) : [];
  // Scope changes are limited to ordinary feature grants. Resolve the actual
  // role contents instead of inferring capabilities from the role name.
  const eligible = canSeeUnits && canEditScope && units.length ? await tx.userRole.findMany({
    where: { tenantId, userId, id: { in: scoped.map(s => s.assignmentId) },
      orgUnitId: { in: units.map(u => u.id) }, scopeMode: { not: null },
      role: { tenantId, scope: "TENANT", isArchived: false, isTemplate: false, isSystem: false } },
    select: { id: true, roleId: true, orgUnitId: true, scopeMode: true, role: { select: {
      name: true, rolePermissions: { select: { permission: {
        select: { key: true, scope: true, grantableByAdmin: true },
      } } },
    } } }, orderBy: { id: "asc" },
  }) : [];
  const scopeOptions = eligible.flatMap(row => {
    const grants = row.role.rolePermissions.map(item => item.permission);
    const keys = ordinaryGrantKeys.filter(key => grants.some(g => g.key === key));
    if (!grants.length || keys.length !== grants.length || grants.some(g =>
      g.scope !== "TENANT" || !g.grantableByAdmin || !actor.tenant.includes(g.key))) return [];
    return [{ id: row.id, roleName: row.role.name, keys }];
  });
  const scopedAssignments = canSeeUnits ? units.flatMap(u =>
    scoped.filter(s => s.id === u.id).map(s => ({
      unit: u.name, includesChildren: s.includesChildren,
      ...(scopeOptions.some(option => option.id === s.assignmentId)
        ? { edit: scopeOptions.find(option => option.id === s.assignmentId) } : {}),
    }))) : null;
  const known = [...editableKeys, ...separateKeys];
  const installedRows = await tx.permission.findMany({
    where: { scope: "TENANT", key: { in: known } },
    select: { id: true, key: true, grantableByAdmin: true }, orderBy: { key: "asc" },
  });
  const installed = new Set(installedRows.map(p => p.key));
  const grantable = installedRows.filter(p => p.grantableByAdmin === true);
  const catalog = grantable.filter(p => ordinaryGrantKeys.some(k => k === p.key));
  const editable = locked ? [] : ordinaryGrantKeys.filter(key =>
    actor.tenant.includes(key) && catalog.some(p => p.key === key));
  const permissionNames = new Map(grantable.map(p => [p.id, p.key]));

  // The actor, roles and catalogue are immutable within this serializable operation.
  // Re-read the subject's actual grants, overrides and audit history after writes.
  async function project(snapshot: NonNullable<Awaited<ReturnType<typeof readFreshRecordSources>>>) {
    const effective = snapshot.tenant;
    const inherited = known.filter(key => installed.has(key) && snapshot.inherited.has(key));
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
      tenantId, actorId, userId, actorRole, memberships, assignments, units, eligible, scopeOptions, current, editable, overrides, catalog,
      effective: [...effective].sort(), installedRows, inherited,
      denied: [...snapshot.denied].sort(), platformRights: [...snapshot.platform].sort(),
      inheritedRights: [...snapshot.inherited].sort(), legacyDomainAdmin: snapshot.legacyDomainAdmin,
    })).digest("hex");
    const review: Review = {
      tenantId, userId, revision, current, editable,
      temporaryReads: process.env.NODE_ENV === "test" && process.env.SCE_TEMPORARY_READ_REHEARSAL === "1" && !locked && editable.length > 0,
      canChangeAdmin, canAssignUnit: canSeeUnits && canEditScope && actorCanViewRoles,
      role: platform ? "SCE_SUPERADMIN" : admin ? "TENANT_ADMIN" : "USER",
      individual: known.filter(k => individual.has(k)), inherited,
      installed: known.filter(k => installed.has(k)),
      scopedAssignments,
      unavailableScopedAssignments: canSeeUnits ? scoped.length - (scopedAssignments?.length ?? 0) : undefined,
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
      domainCapabilities: domainCapabilityReview(snapshot, snapshot.legacyDomainAdmin),
    };
    return review;
  }

  return {
    review: await project(target),
    catalog,
    eligible, membershipId: subject.id, tenantKey: tenant.key, held: actor.tenant,
    async verify(next: PermissionKey[], changed: PermissionKey[]) {
      const saved = await readFreshRecordSources(tx, { ...context, userId });
      if (!saved) return null;
      const expectedTenant = new Set(target.tenant);
      const expectedDenied = new Set(target.denied);
      for (const key of changed) {
        if (next.includes(key)) {
          expectedTenant.add(key);
          expectedDenied.delete(key);
        } else {
          expectedTenant.delete(key);
          expectedDenied.add(key);
        }
      }
      const sameKeys = (left: Iterable<string>, right: Iterable<string>) =>
        JSON.stringify([...left].sort()) === JSON.stringify([...right].sort());
      // An ordinary edit may change only the exact reviewed keys. In particular,
      // event read/manage also changes the event-audience capability. Other
      // sensitive domain capabilities and every independent source must stay put.
      if (!sameKeys(saved.tenant, expectedTenant) || !sameKeys(saved.denied, expectedDenied) ||
          !sameKeys(saved.inherited, target.inherited) || !sameKeys(saved.platform, target.platform) ||
          saved.legacyDomainAdmin !== target.legacyDomainAdmin) return null;
      const expected = domainCapabilityReview({
        ...target, tenant: [...expectedTenant], denied: expectedDenied,
      }, target.legacyDomainAdmin);
      const before = domainCapabilityReview(target, target.legacyDomainAdmin);
      const { clubEventAudience: expectedAudience, ...expectedSensitive } = expected;
      const { clubEventAudience: beforeAudience, ...beforeSensitive } = before;
      if (JSON.stringify(expectedSensitive) !== JSON.stringify(beforeSensitive) ||
          (JSON.stringify(expectedAudience) !== JSON.stringify(beforeAudience) &&
            !changed.some(key => key === P.EVENTS_VIEW || key === P.EVENTS_MANAGE)) ||
          JSON.stringify(domainCapabilityReview(saved, saved.legacyDomainAdmin)) !== JSON.stringify(expected)) return null;
      return project(saved);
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
      const saved = await state.verify(next, changed);
      if (!saved || JSON.stringify(saved.current) !== JSON.stringify(next) ||
          JSON.stringify(saved.separate) !== JSON.stringify(review.separate)) {
        throw new Error("Access verification failed");
      }
      return { review: saved };
    }, { isolationLevel: "Serializable" });
  } catch (error) {
    if (isSerializationFailure(error)) return stale;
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

export async function changeUnitScope(tenantId: string, userId: string, revision: string, assignmentId: string, includeChildren: boolean | "remove") {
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
      if ((typeof includeChildren !== "boolean" && includeChildren !== "remove") || typeof assignmentId !== "string") return denied;
      const assignment = state.review.scopedAssignments?.find(s => s.edit?.id === assignmentId);
      const row = state.eligible.find(item => item.id === assignmentId);
      if (!assignment || !row?.orgUnitId || !row.scopeMode || includeChildren === assignment.includesChildren) return denied;
      const removing = includeChildren === "remove";
      const scopeMode = includeChildren === true ? "THIS_ORG_UNIT_AND_DESCENDANTS" : "THIS_ORG_UNIT";
      const where = { tenantId, userId, id: assignmentId, orgUnitId: row.orgUnitId, roleId: row.roleId, scopeMode: row.scopeMode };
      const updated = removing
        ? await tx.userRole.deleteMany({ where })
        : await tx.userRole.updateMany({ where, data: { scopeMode } });
      if (updated.count !== 1) throw new Error("Scope changed");
      const saved = await inspect(tx, tenantId, actorId, userId);
      if (!saved || !saved.review.scopedAssignments ||
          JSON.stringify(saved.review.current) !== JSON.stringify(state.review.current) ||
          JSON.stringify(saved.review.separate) !== JSON.stringify(state.review.separate)) {
        throw new Error("Club access changed");
      }
      const expected = state.review.scopedAssignments!.flatMap(s => {
        if (s.edit?.id !== assignmentId) return [s];
        return includeChildren === "remove" ? [] : [{ ...s, includesChildren: includeChildren }];
      });
      if (JSON.stringify(saved.review.scopedAssignments) !== JSON.stringify(expected)) {
        throw new Error("Scope verification failed");
      }
      await writeAuditRecord(tx, {
        tenantId, actorUserId: actorId, effectiveUserId: actorId, entityId: assignmentId, entityType: "UserRole",
        moduleKey: "users", action: removing ? "UNIT_ACCESS_REMOVED" : "UNIT_SCOPE_CHANGE",
        beforeJson: { scopeMode: row.scopeMode }, afterJson: removing ? { removed: true } : { scopeMode },
        metadataJson: { membershipId: state.membershipId, orgUnitId: row.orgUnitId, roleId: row.roleId },
      });
      return { review: saved.review };
    }, { isolationLevel: "Serializable" });
  } catch {
    return { error: "Geltungsbereich nicht bestätigt. Bitte neu laden." };
  }
}

export async function assignUnitAccess(tenantId: string, userId: string, revision: string,
  choice: { roleId: string; unitId: string; descendants: boolean; catalogue: string } | null) {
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
      if (!state.review.canAssignUnit) return denied;
      const units = await tx.orgUnit.findMany({
        where: activeRootedOrgUnitWhere(tenantId),
        select: { id: true, name: true }, orderBy: [{ name: "asc" }, { id: "asc" }],
      });
      const candidates = await tx.role.findMany({
        where: { tenantId, scope: "TENANT", isArchived: false, isTemplate: false, isSystem: false },
        select: { id: true, name: true, key: true, rolePermissions: { select: { permission: {
          select: { key: true, scope: true, grantableByAdmin: true },
        } } } }, orderBy: [{ name: "asc" }, { id: "asc" }],
      });
      const roles = candidates.flatMap(role => {
        if (role.key === "club_admin" || role.key === getTenantClubAdminRoleKey(state.tenantKey)) return [];
        const grants = role.rolePermissions.map(item => item.permission);
        const keys = ordinaryGrantKeys.filter(key => grants.some(g => g.key === key));
        if (!keys.length || keys.length !== grants.length || grants.some(g =>
          g.scope !== "TENANT" || !g.grantableByAdmin || !state.held.includes(g.key))) return [];
        return [{ id: role.id, name: role.name, keys }];
      });
      const catalogue = createHash("sha256").update(JSON.stringify([revision, units, roles])).digest("hex");
      if (choice === null) return { options: { units, roles, catalogue } };
      if (!choice || choice.catalogue !== catalogue || typeof choice.descendants !== "boolean" ||
          !roles.some(role => role.id === choice.roleId) || !units.some(unit => unit.id === choice.unitId)) return stale;
      const identity = { tenantId, userId, roleId: choice.roleId, orgUnitId: choice.unitId };
      const existing = await tx.userRole.findFirst({ where: identity, select: { id: true } });
      if (existing) return { error: "Diese Zuweisung besteht bereits. Bitte den Geltungsbereich prüfen." };
      const scopeMode = choice.descendants ? "THIS_ORG_UNIT_AND_DESCENDANTS" : "THIS_ORG_UNIT";
      const created = await tx.userRole.create({ data: { ...identity, scopeMode }, select: { id: true } });
      const saved = await inspect(tx, tenantId, actorId, userId);
      if (!saved?.review.scopedAssignments?.some(s => s.edit?.id === created.id &&
          s.includesChildren === choice.descendants) ||
          JSON.stringify(saved.review.current) !== JSON.stringify(state.review.current) ||
          JSON.stringify(saved.review.separate) !== JSON.stringify(state.review.separate)) {
        throw new Error("Unit assignment verification failed");
      }
      await writeAuditRecord(tx, {
        tenantId, actorUserId: actorId, effectiveUserId: actorId, entityId: created.id, entityType: "UserRole",
        moduleKey: "users", action: "UNIT_ACCESS_ASSIGNED", afterJson: { ...identity, scopeMode },
        metadataJson: { membershipId: state.membershipId },
      });
      return { review: saved.review };
    }, { isolationLevel: "Serializable" });
  } catch {
    return { error: "Zuweisung nicht bestätigt. Bitte neu laden." };
  }
}
