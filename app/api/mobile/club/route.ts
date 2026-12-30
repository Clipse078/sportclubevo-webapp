import { auth } from "@/auth";
import { prisma } from "@/lib/db/prisma";
import { ownAccountActiveMembershipWhere, ownAccountMembershipScope } from "@/lib/auth/active-tenant-membership";
import { resolveTenantBranding } from "@/lib/tenant-runtime/branding";
import { nativeWorkReadEnabled } from "@/lib/mobile/native-work-runtime";
import { mobileReadRequestError, mobileReadResponse } from "@/lib/mobile/native-read-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!nativeWorkReadEnabled()) return mobileReadResponse({ error: "NOT_AVAILABLE" }, 404);
  const invalid = mobileReadRequestError(request);
  if (invalid) return invalid;
  try {
    const user = (await auth())?.user;
    if (!user?.id) return mobileReadResponse({ error: "UNAUTHENTICATED" }, 401);
    const scope = ownAccountMembershipScope(user);
    if (!scope) return mobileReadResponse({ error: "FORBIDDEN" }, 403);
    const row = await prisma.tenantMembership.findFirst({
      where: ownAccountActiveMembershipWhere(scope),
      select: { id: true, tenant: { select: { id: true, key: true, name: true, logoUrl: true, primaryColor: true, secondaryColor: true } } },
    });
    if (row?.id !== scope.membershipId || row.tenant.id !== scope.tenantId) {
      return mobileReadResponse({ error: "FORBIDDEN" }, 403);
    }
    return mobileReadResponse({
      id: row.tenant.id, key: row.tenant.key, name: row.tenant.name,
      ...resolveTenantBranding(row.tenant),
      membership: scope.membershipId, userId: scope.userId,
    });
  } catch {
    return mobileReadResponse({ error: "NOT_AVAILABLE" }, 503);
  }
}
