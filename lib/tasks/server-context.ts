import { auth } from "@/auth";
import { prisma } from "@/lib/db/prisma";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import type { TaskServiceContext } from "./types";
import { loadTaskAuthScope } from "./task-authorization";

export async function buildTaskServiceContextForActor(
  userId: string,
  tenantId: string,
  options?: { includeReferenceCode?: boolean },
): Promise<TaskServiceContext | null> {
  if (!userId || !tenantId) return null;

  const [{ platform, tenant }, taskAuth, tenantRow] = await Promise.all([
    getRequestEffectivePermissions(userId, tenantId),
    loadTaskAuthScope(userId, tenantId),
    options?.includeReferenceCode === false ? null : prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { publicReferenceShortCode: true },
    }),
  ]);

  return {
    tenantId,
    userId,
    permissionKeys: [...platform, ...tenant],
    tenantPublicReferenceShortCode: tenantRow?.publicReferenceShortCode ?? null,
    auth: taskAuth,
  };
}

export async function getTaskServiceContext(mode?: "own-account"): Promise<TaskServiceContext | null> {
  const session = await auth();
  const tenantId = session?.user?.activeTenantId;
  const userId = session?.user?.id;

  if (!session?.user || !tenantId || !userId) {
    return null;
  }

  if (mode === "own-account" && (
    session.user.isImpersonating ||
    (session.user.effectiveUserId && session.user.effectiveUserId !== userId) ||
    (session.user.actorUserId && session.user.actorUserId !== userId)
  )) return null;

  return buildTaskServiceContextForActor(userId, tenantId);
}
