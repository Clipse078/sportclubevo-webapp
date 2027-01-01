import type { Prisma } from "@prisma/client";
import { notFound } from "next/navigation";
import { getActiveTenantUserIds } from "@/lib/tenants/active-tenant";
import { activeTenantMembershipWhere } from "@/lib/auth/active-tenant-membership";
import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";
import { PERMISSIONS as P, type PermissionKey } from "@/lib/permissions/permissions";
import { currentTeamSeasonWhere } from "@/lib/teams/current-season";

export async function scope(db: Prisma.TransactionClient) {
  const ids = await getActiveTenantUserIds();
  const session = await getRequestAuthSession();
  const membershipId = session?.user?.activeMembershipId;
  if (!ids || !membershipId) notFound();
  const { tenantId, userId } = ids;
  const member = await db.tenantMembership.findFirst({
    where: { ...activeTenantMembershipWhere(userId, tenantId), id: membershipId },
    select: { tenant: { select: { key: true, timezone: true } } },
  });
  if (!member) notFound();
  const rights = await readFreshRecordSources(db, { ...ids, tenantKey: member.tenant.key });
  const has = (key: PermissionKey) => !!rights?.tenant.includes(key) && !rights.denied.has(key);
  if (!has(P.USERS_MANAGE_MEMBERSHIPS) || !has(P.TEAMS_VIEW)) notFound();
  const season = { ...currentTeamSeasonWhere(), status: "ACTIVE" as const, team: { tenantId, isActive: true } };
  return { tenantId, userId, season };
}
