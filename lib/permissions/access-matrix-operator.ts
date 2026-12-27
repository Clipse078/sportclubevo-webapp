import "server-only";
import type { Prisma } from "@prisma/client";
import { PERMISSIONS as P } from "./permissions";
import { readFreshRecordSources } from "./services/effective-permission-resolver";
import { getTenantClubAdminRoleKey } from "@/lib/roles/tenant-role-keys";

/** Same fail-closed live gate for the workspace, its linked entry points and every operation. */
export async function readAccessMatrixOperator(
  db: Pick<Prisma.TransactionClient, "tenantMembership" | "userRole" | "userPermissionOverride">,
  context: { tenantId: string; tenantKey: string; userId: string },
) {
  const actor = await readFreshRecordSources(db, context);
  if (!actor) return null;
  const platform = actor.platform.includes(P.USERS_MANAGE);
  const tenant = actor.tenant.includes(P.USERS_MANAGE_MEMBERSHIPS) && actor.tenant.includes(P.USERS_VIEW);
  if (!platform && !tenant) return null;
  const canonical = await db.userRole.findFirst({
    where: {
      userId: context.userId, orgUnitId: null, scopeMode: null,
      OR: [
        ...(platform ? [{ tenantId: null, role: { key: "super_admin", scope: "PLATFORM" as const,
          tenantId: null, isSystem: true, isTemplate: false, isArchived: false } }] : []),
        ...(tenant ? [{ tenantId: context.tenantId, role: { key: getTenantClubAdminRoleKey(context.tenantKey),
          scope: "TENANT" as const, tenantId: context.tenantId, isSystem: true,
          isTemplate: false, isArchived: false } }] : []),
      ],
    },
    select: { id: true },
  });
  return canonical ? { actor, actorRole: canonical } : null;
}
