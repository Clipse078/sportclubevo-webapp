import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import { requestPermissionSession } from "@/lib/permissions/request-permission-session";
import type { PermissionKey } from "@/lib/permissions/permissions";

type AuthenticatedRequestSession = NonNullable<
  Awaited<ReturnType<typeof getRequestAuthSession>>
>;

export type ResolvedRequestAnyPermission =
  | { kind: "unauthenticated" }
  | { kind: "forbidden"; session: AuthenticatedRequestSession }
  | { kind: "granted"; session: AuthenticatedRequestSession };

/**
 * Live RBAC evaluation for route surfaces without redirecting. Used by embedded
 * Infoboard preview iframes that must render an explicit denial instead of
 * falling back to /dashboard inside the frame.
 */
export async function resolveRequestAnyPermission(
  permissionKeys: PermissionKey[],
  tenantId?: string,
): Promise<ResolvedRequestAnyPermission> {
  const session = await getRequestAuthSession();

  if (!session?.user) {
    return { kind: "unauthenticated" };
  }

  const effectiveUserId = session.user.effectiveUserId ?? session.user.id;
  const effectiveTenantId = tenantId ?? session.user.activeTenantId ?? undefined;

  const permissions = await getRequestEffectivePermissions(
    effectiveUserId,
    effectiveTenantId,
  );

  const allowed = permissionKeys.some(
    (key) => permissions.platform.includes(key) || permissions.tenant.includes(key),
  );

  if (!allowed) {
    return { kind: "forbidden", session: await requestPermissionSession(session, effectiveTenantId, permissions) };
  }

  return { kind: "granted", session: await requestPermissionSession(session, effectiveTenantId, permissions) };
}