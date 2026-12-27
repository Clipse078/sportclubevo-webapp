import { cache } from "react";
import { redirect } from "next/navigation";
import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { prisma } from "@/lib/db/prisma";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";
import { PERMISSIONS, type PermissionKey } from "@/lib/permissions/permissions";
import { FinanceDomainError } from "@/lib/finance/errors";
import { hasFinancePermission, type FinanceAuthContext } from "@/lib/finance/finance-authorization";

const noAccess = (status: 401 | 403) => new FinanceDomainError(
  "FINANCE_FORBIDDEN", "Kein Zugriff auf die Finanzdaten.", status,
);

/**
 * Resolve one exact active-tenant membership from the current session.
 * Read-only render requests use the effective user, never the impersonator's
 * rights. Write-capable requests reject impersonation entirely. Neither path
 * trusts a JWT permission snapshot or the preview permission batching cache.
 */
export async function resolveFinanceIdentity(
  mode: "read" | "action",
  required: readonly PermissionKey[] = [PERMISSIONS.FINANCE_VIEW],
) {
  const session = await getRequestAuthSession();
  if (!session?.user?.id) throw noAccess(401);
  const { user } = session;
  const userId = user.effectiveUserId ?? user.id;
  if (mode === "action" && (
    user.isImpersonating || userId !== user.id ||
    (user.actorUserId && user.actorUserId !== user.id)
  )) throw noAccess(403);
  const tenant = await getActiveTenant();
  if (!tenant || tenant.id !== user.activeTenantId) throw noAccess(403);
  const snapshot = await readFreshRecordSources(prisma, { tenantId: tenant.id, tenantKey: tenant.key, userId });
  if (!snapshot) throw noAccess(403);
  // Explicit tenant DENY must not be silently resurrected by a platform grant.
  const permissionKeys = new Set([...snapshot.platform, ...snapshot.tenant].filter(key => !snapshot.denied.has(key)));
  const ctx: FinanceAuthContext = { tenantId: tenant.id, userId, permissionKeys, deniedPermissionKeys: snapshot.denied };
  if (!required.some(key => hasFinancePermission(ctx, key))) throw noAccess(403);
  return { session, tenant, ctx };
}

/** Request-local RSC reuse only; mutation callers never use this cache. */
export const loadFinanceReadIdentity = cache(async () => {
  try {
    return await resolveFinanceIdentity("read");
  } catch (error) {
    if (error instanceof FinanceDomainError && error.code === "FINANCE_FORBIDDEN") {
      redirect(error.status === 401 ? "/login" : "/dashboard");
    }
    throw error;
  }
});
