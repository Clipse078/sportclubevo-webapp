import { requireApiSession } from "./require-api-session";
import { prisma } from "@/lib/db/prisma";
import {
  isOwnAccountMembershipActive,
  ownAccountMembershipScope,
  type OwnAccountMembershipScope,
} from "./active-tenant-membership";

type Result = { ok: true; scope: OwnAccountMembershipScope } |
  { ok: false; status: 401 | 403; error: string };

/** Own-account self-service only. Other admin and scoped actor APIs keep their
 * independent existing authorization. This does not authorize a team, child,
 * event or command: callers must apply those domain checks as well.
 */
export async function requireOwnAccountMembership(): Promise<Result> {
  const session = await requireApiSession();
  if (!session.ok) return { ok: false, status: 401, error: "Unauthorized" };
  const scope = ownAccountMembershipScope(session.session.user);
  if (!scope || !(await isOwnAccountMembershipActive(prisma, scope))) {
    return { ok: false, status: 403, error: "Forbidden" };
  }
  return { ok: true, scope };
}
