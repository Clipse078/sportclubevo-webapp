"use server";

import { prisma } from "@/lib/db/prisma";
import { requireApiAnyPermission } from "./require-api-any-permission";
import { PERMISSIONS as P } from "./permissions";
import { issueTemporaryRead } from "./services/temporary-read-issue";

export async function temporaryReadAction(tenantId: string, userId: string, key: string,
  deadline: string, confirmation: string | null) {
  const denied = { status: "unavailable" } as const;
  if (process.env.NODE_ENV !== "test" || process.env.SCE_TEMPORARY_READ_REHEARSAL !== "1") return denied;
  if (![tenantId, userId, key].every(v => typeof v === "string" && v.trim() && v.length <= 128) ||
      typeof deadline !== "string" || deadline.length !== 24 ||
      (confirmation !== null && (typeof confirmation !== "string" || !/^[a-f0-9]{64}$/.test(confirmation)))) return denied;
  const expiresAt = new Date(deadline);
  if (!Number.isFinite(expiresAt.getTime()) || expiresAt.toISOString() !== deadline) return denied;
  try {
    const access = await requireApiAnyPermission([P.USERS_MANAGE, P.USERS_VIEW]);
    if (!access.ok) return denied;
    const actor = access.session.user;
    if (!actor?.id || actor.activeTenantId !== tenantId || actor.isImpersonating ||
        (actor.actorUserId && actor.actorUserId !== actor.id) ||
        (actor.effectiveUserId && actor.effectiveUserId !== actor.id)) return denied;
    const tenant = await prisma.tenant.findFirst({ where: { id: tenantId, status: "ACTIVE" }, select: { key: true } });
    if (!tenant) return denied;
    return await issueTemporaryRead(prisma, {
      actorId: actor.id, tenantId, tenantKey: tenant.key, impersonating: false,
    }, { userId, key, expiresAt, confirmation });
  } catch {
    return { status: "unconfirmed" } as const;
  }
}
