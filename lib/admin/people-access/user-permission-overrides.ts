import { createHash } from "node:crypto";
import type { PermissionOverrideEffect, Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { getTenantClubAdminRoleKey } from "@/lib/roles/tenant-role-keys";
import { readFreshRecordPermissions } from "@/lib/permissions/services/effective-permission-resolver";
import { requestAuditIdentity, writeAuditRecord } from "@/lib/audit/log-action";
import {
  overrideRowsFromRecord,
  type PermissionOverrideRow,
} from "@/lib/permissions/apply-permission-overrides";
import { assertTenantDelegationAllowed } from "@/lib/roles/delegation";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { createEffectivePermissionResolver } from "@/lib/permissions/services/effective-permission-resolver";

export type PermissionOverrideInput = {
  permissionKey: string;
  effect: PermissionOverrideEffect;
};

export class UserPermissionOverrideError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UserPermissionOverrideError";
  }
}

async function assertActorCanManageAccess(
  db: PrismaClient,
  tenantId: string,
  actorUserId: string,
): Promise<void> {
  const resolver = createEffectivePermissionResolver(db);
  const allowed = await resolver.hasAnyPermission({
    userId: actorUserId,
    tenantId,
    permissions: [PERMISSIONS.USERS_MANAGE, PERMISSIONS.USERS_MANAGE_MEMBERSHIPS],
  });
  if (!allowed) {
    throw new UserPermissionOverrideError("Keine Berechtigung für Zugriffsverwaltung.");
  }
}

async function validateOverrideTargets(
  db: PrismaClient,
  tenantId: string,
  actorUserId: string,
  overrides: readonly PermissionOverrideInput[],
): Promise<Map<string, string>> {
  const deduped = new Map<string, PermissionOverrideEffect>();
  for (const row of overrides) {
    deduped.set(row.permissionKey, row.effect);
  }

  const keys = Array.from(deduped.keys());
  if (keys.length === 0) return new Map();

  const permissions = await db.permission.findMany({
    where: {
      key: { in: keys },
      scope: "TENANT",
      grantableByAdmin: true,
    },
    select: { id: true, key: true },
  });

  if (permissions.length !== keys.length) {
    throw new UserPermissionOverrideError("Ungültige oder nicht zuweisbare Berechtigung.");
  }

  const allowKeys = keys.filter((key) => deduped.get(key) === "ALLOW");
  if (allowKeys.length > 0) {
    await assertTenantDelegationAllowed({
      tenantId,
      actorUserId,
      permissionKeys: allowKeys,
    });
  }

  return new Map(permissions.map((p) => [p.key, p.id]));
}

export async function listUserPermissionOverrides(
  tenantId: string,
  userId: string,
): Promise<PermissionOverrideRow[]> {
  const rows = await prisma.userPermissionOverride.findMany({
    where: { tenantId, userId },
    select: {
      effect: true,
      permission: { select: { key: true } },
    },
  });
  return rows.map((row) => ({
    permissionKey: row.permission.key,
    effect: row.effect,
  }));
}

export class OverrideReviewConflict extends Error {}

async function loadOverrideReview(
  db: Prisma.TransactionClient, tenantId: string, userId: string,
) {
  const membership = await db.tenantMembership.findUnique({
    where: { tenantId_userId: { tenantId, userId } },
    select: { id: true, updatedAt: true, user: { select: { userPermissionOverrides: {
      where: { tenantId, userId }, orderBy: { id: "asc" },
      select: { id: true, updatedAt: true, effect: true, permission: { select: { key: true } } },
    } } } },
  });
  if (!membership) return null;
  const revision = createHash("sha256").update(JSON.stringify([tenantId, userId, membership])).digest("hex");
  const overrides = membership.user.userPermissionOverrides.map(row => ({
    permissionKey: row.permission.key, effect: row.effect,
  }));
  return { overrides, revision };
}

export function readOverrideReview(tenantId: string, userId: string) {
  return loadOverrideReview(prisma, tenantId, userId);
}

export async function syncUserPermissionOverrides(input: {
  tenantId: string;
  userId: string;
  actorUserId: string;
  overrides: readonly PermissionOverrideInput[];
  source?: "invitation";
  revision?: string;
  db?: PrismaClient;
}) {
  const db = input.db ?? prisma;
  const { tenantId, userId, actorUserId, overrides } = input;

  await assertActorCanManageAccess(db, tenantId, actorUserId);

  const membership = await db.tenantMembership.findUnique({
    where: { tenantId_userId: { tenantId, userId } },
    select: { id: true },
  });
  if (!membership) {
    throw new UserPermissionOverrideError("Benutzer gehört nicht zu diesem Verein.");
  }

  const keyToId = await validateOverrideTargets(db, tenantId, actorUserId, overrides);

  if (keyToId.size !== overrides.length || userId === actorUserId) {
    throw new UserPermissionOverrideError("Diese Anpassung ist nicht möglich.");
  }
  const audit = await requestAuditIdentity({ tenantId, actorUserId });
  return db.$transaction(async tx => {
    const tenant = await tx.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { key: true } });
    const actor = await readFreshRecordPermissions(tx, { tenantId, tenantKey: tenant.key, userId: actorUserId });
    const denied = new UserPermissionOverrideError("Berechtigungen bitte in der Zugriffsverwaltung prüfen.");
    if (!actor || !(actor.platform.includes(PERMISSIONS.USERS_MANAGE) ||
        actor.tenant.includes(PERMISSIONS.USERS_MANAGE_MEMBERSHIPS))) throw denied;
    const target = await tx.tenantMembership.findUnique({
      where: { tenantId_userId: { tenantId, userId } }, select: { id: true },
    });
    if (!target || target.id !== membership.id) throw denied;
    const protectedRole = await tx.userRole.findFirst({
      where: { userId, OR: [
        { role: { scope: "PLATFORM", tenantId: null } },
        { tenantId, role: { tenantId, key: getTenantClubAdminRoleKey(tenant.key) } },
      ] }, select: { id: true },
    });
    if (protectedRole) throw denied;

    const review = await loadOverrideReview(tx, tenantId, userId);
    if (!review || (input.source !== "invitation" && review.revision !== input.revision)) {
      throw new OverrideReviewConflict();
    }
    const current = new Map(review.overrides.map(row => [row.permissionKey, row.effect]));
    const next = input.source === "invitation" ? new Map(current) : new Map<string, PermissionOverrideEffect>();
    for (const { permissionKey: key, effect } of overrides) {
      if (input.source === "invitation" && current.has(key) && current.get(key) !== effect) throw denied;
      next.set(key, effect);
    }
    const changed = [...new Set([...current.keys(), ...next.keys()])].filter(key => current.get(key) !== next.get(key));
    if (!changed.length) return { revision: review.revision };
    // Removing a deny can restore inherited access. Apply the same ceiling as for an allow.
    const eligible = await tx.permission.findMany({
      where: { key: { in: changed }, scope: "TENANT", grantableByAdmin: true },
      select: { id: true, key: true },
    });
    if (eligible.length !== changed.length) throw denied;
    for (const { id: permissionId, key } of eligible) {
      const effect = next.get(key);
      if ((effect === "ALLOW" || current.get(key) === "DENY") && !actor.tenant.includes(key)) throw denied;
      const identity = { tenantId, userId, permissionId };
      if (!effect) {
        await tx.userPermissionOverride.delete({ where: { tenantId_userId_permissionId: identity } });
      } else {
        await tx.userPermissionOverride.upsert({
          where: { tenantId_userId_permissionId: identity },
          create: { ...identity, effect, createdByUserId: actorUserId, updatedByUserId: actorUserId },
          update: { effect, updatedByUserId: actorUserId },
        });
      }
    }
    const diff = (entries: typeof current) => changed.map(key => ({ key, effect: entries.get(key) ?? null }));
    await writeAuditRecord(tx, {
      ...audit, moduleKey: "users", entityType: "UserPermissionOverride",
      entityId: userId, action: "PERMISSION_OVERRIDES_SYNC",
      beforeJson: diff(current), afterJson: diff(next),
      metadataJson: { targetUserId: userId, overrideCount: next.size },
    });
    const saved = await loadOverrideReview(tx, tenantId, userId);
    if (!saved) throw new OverrideReviewConflict();
    return { revision: saved.revision };
  }, { isolationLevel: "Serializable" });
}

export async function resetUserPermissionOverrides(input: {
  revision: string;
  tenantId: string;
  userId: string;
  actorUserId: string;
}): Promise<void> {
  await syncUserPermissionOverrides({ ...input, overrides: [] });
}

export function permissionOverrideInputsFromRecord(
  record: Readonly<Record<string, PermissionOverrideEffect>>,
): PermissionOverrideInput[] {
  return overrideRowsFromRecord(record).map((row) => ({
    permissionKey: row.permissionKey,
    effect: row.effect,
  }));
}
