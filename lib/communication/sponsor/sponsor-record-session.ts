import "server-only";
import { auth } from "@/auth";
import { getActiveTenant } from "@/lib/tenants/active-tenant";

export const safeId = (raw: unknown): raw is string => typeof raw === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(raw);

// The rendering identity only narrows a new request. It can never supply
// authority. Reject an old tab after an account or active club change.
export type RenderIdentity = {tenantId: string; actorUserId: string};
export async function resolveScope(expected: RenderIdentity, rawSponsorId: unknown) {
  if (!safeId(rawSponsorId) || !safeId(expected?.tenantId) || !safeId(expected?.actorUserId)) return null;
  const session = await auth();
  const user = session?.user;
  if (!user?.id || user.isImpersonating || (user.effectiveUserId && user.effectiveUserId !== user.id)) return null;
  if (user.id !== expected.actorUserId || user.activeTenantId !== expected.tenantId) return null;
  const actorUserId = user.id;
  const tenant = await getActiveTenant();
  if (!tenant || user.activeTenantId !== tenant.id) return null;
  return { tenantId: tenant.id, tenantKey: tenant.key, actorUserId, targetId: rawSponsorId };
}
