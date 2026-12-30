import { prisma } from "@/lib/db/prisma";
import { isOwnAccountMembershipActive } from "@/lib/auth/active-tenant-membership";
import { resolvePrivateReferenceMembership } from "@/lib/workspace/reference/private-reference-session";
import { buildTaskServiceContextForActor } from "./server-context";

/** The general task context also serves unrelated page/actions. Keep the
 * stricter self-account document policy scoped to the reference boundary.
 */
export async function getTaskReferenceSession() {
  const membership = await resolvePrivateReferenceMembership();
  if (!membership) return null;
  const ctx = await buildTaskServiceContextForActor(membership.userId, membership.tenantId, { includeReferenceCode: false });
  if (!ctx || !await isOwnAccountMembershipActive(prisma, membership)) return null;
  return { ctx, membership };
}
