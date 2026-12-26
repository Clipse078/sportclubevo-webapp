import type { Session } from "next-auth";
import type { EffectivePermissionsResult } from "@/lib/permissions/services/effective-permission-resolver";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";

/**
 * Return a request-local permission snapshot for server-rendered controls.
 * Never mutate the cached auth session or place another tenant's permissions
 * into a session whose active tenant is different.
 */
export async function requestPermissionSession(
  session: Session,
  checkedTenantId: string | undefined,
  checkedPermissions: EffectivePermissionsResult,
): Promise<Session> {
  const activeTenantId = session.user.activeTenantId ?? undefined;
  const permissions = checkedTenantId === activeTenantId
    ? checkedPermissions
    : await getRequestEffectivePermissions(
        session.user.effectiveUserId ?? session.user.id,
        activeTenantId,
      );

  return {
    ...session,
    user: {
      ...session.user,
      permissionKeys: [...new Set([...permissions.platform, ...permissions.tenant])].sort(),
    },
  };
}
