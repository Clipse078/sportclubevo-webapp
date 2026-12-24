import "server-only";
import type { Session } from "next-auth";
import { prisma } from "@/lib/db/prisma";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import { PERMISSIONS, type PermissionKey } from "@/lib/permissions/permissions";
import { NEWS_WRITE_PERMISSIONS, WEBSITE_WRITE_PERMISSIONS } from "@/lib/permissions/content-view-permissions";

/** Page and API must agree even when the session's cached grants are stale. */
export async function publishingAccess(session: Session) {
  const tenantId = session.user?.activeTenantId;
  const userId = session.user?.effectiveUserId ?? session.user?.id;
  if (!tenantId || !userId) return null;
  const [membership, rights] = await Promise.all([
    prisma.tenantMembership.findFirst({
      where: { tenantId, userId, isActive: true, user: { isActive: true }, tenant: { status: "ACTIVE" } },
      select: { id: true },
    }),
    getRequestEffectivePermissions(userId, tenantId),
  ]);
  if (!membership) return null;
  const allowed = (key: PermissionKey) => rights.tenant.includes(key) || rights.platform.includes(key);
  const canManageNews = NEWS_WRITE_PERMISSIONS.some(allowed);
  const canManagePages = WEBSITE_WRITE_PERMISSIONS.some(allowed);
  const canReadNews = canManageNews || allowed(PERMISSIONS.NEWS_VIEW);
  const canReadPages = canManagePages || allowed(PERMISSIONS.WEBSITE_VIEW);
  if (!canReadNews && !canReadPages) return null;
  return { tenantId, canManageNews, canManagePages, canReadNews, canReadPages,
    readOnly: !canManageNews && !canManagePages };
}
