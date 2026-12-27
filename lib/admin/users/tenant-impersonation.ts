/**
 * Tenant-scoped impersonation authorization (Club Admin "Als Benutzer ansehen").
 */

import type { PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { userHasPlatformSystemIdentity } from "@/lib/admin/people-access/platform-identity";
import { createEffectivePermissionResolver } from "@/lib/permissions/services/effective-permission-resolver";
import { PERMISSIONS } from "@/lib/permissions/permissions";

export type ImpersonationGateResult =
  | { ok: true; actorUserId: string; targetUserId: string; tenantId: string }
  | { ok: false; status: number; error: string; reasonCode?: string };

export async function assertCanImpersonateTenantMember(input: {
  actorUserId: string;
  actorTenantId: string | null | undefined;
  targetUserId: string;
}, db: Pick<PrismaClient, "user" | "tenantMembership"> = prisma): Promise<ImpersonationGateResult> {
  const { actorUserId, targetUserId } = input;
  const tenantId = input.actorTenantId ?? null;

  if (!tenantId) {
    return {
      ok: false,
      status: 403,
      error: "Kein aktiver Mandant.",
      reasonCode: "MISSING_TENANT",
    };
  }

  if (actorUserId === targetUserId) {
    return {
      ok: false,
      status: 400,
      error: "Dieser Benutzer ist bereits aktiv.",
      reasonCode: "SELF_TARGET",
    };
  }

  const now = new Date();

  const targetUser = await db.user.findUnique({
    where: { id: targetUserId },
    select: {
      id: true,
      isActive: true,
      passwordResetTokens: {
        where: {
          isInvitation: true,
          usedAt: null,
          expiresAt: { gt: now },
        },
        select: { id: true },
        take: 1,
      },
      userRoles: {
        where: { role: { scope: "PLATFORM" } },
        select: { role: { select: { key: true, scope: true } } },
      },
    },
  });

  if (!targetUser?.isActive) {
    return {
      ok: false,
      status: 404,
      error: "Benutzer nicht gefunden oder inaktiv.",
      reasonCode: "TARGET_INACTIVE",
    };
  }

  if (targetUser.passwordResetTokens.length > 0) {
    return {
      ok: false,
      status: 403,
      error: "Einladung ausstehend — Impersonation ist erst nach Annahme möglich.",
      reasonCode: "PENDING_INVITATION",
    };
  }

  const platformRoles = targetUser.userRoles.map((ur) => ur.role);
  if (userHasPlatformSystemIdentity(platformRoles)) {
    return {
      ok: false,
      status: 403,
      error: "Dieser Benutzer kann nicht imitiert werden.",
      reasonCode: "PLATFORM_TARGET",
    };
  }

  const membership = await db.tenantMembership.findFirst({
    where: {
      tenantId,
      userId: targetUserId,
      isActive: true,
      tenant: { status: "ACTIVE" },
    },
    select: { id: true },
  });

  if (!membership) {
    return {
      ok: false,
      status: 404,
      error: "Benutzer ist kein aktives Mitglied dieses Vereins.",
      reasonCode: "CROSS_TENANT_OR_INACTIVE_MEMBERSHIP",
    };
  }

  return { ok: true, actorUserId, targetUserId, tenantId };
}

/** Live DB check: REAL actor holds tenant impersonation in the active tenant. */
export async function actorHasImpersonateTenantPermission(
  actorUserId: string,
  tenantId: string | null | undefined,
  db: PrismaClient = prisma,
): Promise<boolean> {
  if (!actorUserId || !tenantId) return false;

  const resolver = createEffectivePermissionResolver(db);
  return resolver.hasPermission({
    userId: actorUserId,
    permission: PERMISSIONS.USERS_IMPERSONATE_TENANT,
    tenantId,
  });
}
