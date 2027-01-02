import { prisma } from "@/lib/db/prisma";
import { capacityPreview } from "@/lib/db/preview-capacity";
import { getActiveRenderMembership } from "@/lib/permissions/active-render-membership";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import { getRenderPermissionSnapshot } from "@/lib/permissions/services/render-permission-snapshot";

// Render only: the ordinary shell and effective permission resolver already
// validate active membership in the same request-scoped MVCC snapshot.
// The experimental capacity path uses its own batch resolver and retains the
// existing explicit live membership check. No JWT authority or row filters.
export async function getDashboardActor(userId: string, tenantId: string) {
  const denied = { userId, tenantId, permissionKeys: [] as string[] };
  try {
    if (!userId || !tenantId) return denied;
    const membership = capacityPreview()
      ? (await getActiveRenderMembership(prisma, userId, tenantId))?.id
      : (await getRenderPermissionSnapshot(prisma, userId, tenantId)).membershipId;
    if (!membership) return denied;
    const effective = await getRequestEffectivePermissions(userId, tenantId);
    return { userId, tenantId, permissionKeys: [...effective.platform, ...effective.tenant] };
  } catch {
    return denied;
  }
}
