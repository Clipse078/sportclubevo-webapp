import { auth } from "@/auth";
import { prisma } from "@/lib/db/prisma";
import {
  isOwnAccountMembershipActive,
  ownAccountMembershipScope,
  type OwnAccountMembershipScope,
} from "@/lib/auth/active-tenant-membership";

/** Private hierarchy reference operations never borrow an impersonated or
 * different club membership, even when the strategic API gate allows a role.
 * Resolve from the server session, and require the exact active row.
 */
export async function resolvePrivateReferenceMembership(
  expected?: { userId: string; tenantId: string },
): Promise<OwnAccountMembershipScope | null> {
  const user = (await auth())?.user;
  const scope = user ? ownAccountMembershipScope(user) : null;
  if (!scope || (expected && (scope.userId !== expected.userId || scope.tenantId !== expected.tenantId))) {
    return null;
  }
  return await isOwnAccountMembershipActive(prisma, scope) ? scope : null;
}
