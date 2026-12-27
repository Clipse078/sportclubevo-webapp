import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import { workflowRolePrerequisites } from "@/lib/permissions/workflow-role-prerequisites";
import { requireActiveTenantId } from "@/lib/tenants/active-tenant";
import { noTenantDenial, tenantRoleGrant } from "../live-tenant-grant";

const viewKeys = workflowRolePrerequisites.rosterRead.keys;
const writeKeys = workflowRolePrerequisites.rosterManage.keys;

export async function rosterActor(tenantId: string, write = false) {
  if (await requireActiveTenantId() !== tenantId) return null;
  const session = await getRequestAuthSession();
  if (!session || session.user.isImpersonating ||
    (session.user.effectiveUserId && session.user.effectiveUserId !== session.user.id)) return null;
  const actor = session.user.id;
  const keys = write ? writeKeys : viewKeys;
  const effective = await getRequestEffectivePermissions(actor, tenantId);
  if (!keys.every(key => effective.tenant.includes(key))) return null;

  return liveRosterActor(prisma, tenantId, actor, write);
}

export async function liveRosterActor(db: Pick<Prisma.TransactionClient, "user">, tenantId: string, actor: string, write: boolean) {
  const keys = write ? writeKeys : viewKeys;
  const user = await db.user.findFirst({
    where: {
      id: actor, isActive: true,
      tenantMemberships: { some: { tenantId, isActive: true, tenant: { status: "ACTIVE" } } },
      ...noTenantDenial(tenantId, keys),
      AND: keys.map(key => ({ userRoles: { some: tenantRoleGrant(tenantId, key) } })),
    },
    select: { id: true },
  });
  return user?.id ?? null;
}
