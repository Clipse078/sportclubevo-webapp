import type { Prisma } from "@prisma/client";
import { notFound } from "next/navigation";
import { getActiveTenantUserIds } from "@/lib/tenants/active-tenant";
import { activeTenantMembershipWhere } from "@/lib/auth/active-tenant-membership";
import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";
import { PERMISSIONS as P, type PermissionKey } from "@/lib/permissions/permissions";
import { currentTeamSeasonWhere } from "@/lib/teams/current-season";
import { PERSON_FUNCTION_GROUPS } from "@/lib/people/functions";
import { personAssignmentTenantWhere } from "@/lib/people/person-assignment-boundary";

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
  if (!has(P.USERS_MANAGE_MEMBERSHIPS) || !has(P.PEOPLE_VIEW)) notFound();
  const teams = has(P.TEAMS_VIEW);
  const season = { ...currentTeamSeasonWhere(), status: "ACTIVE" as const, team: { tenantId, isActive: true } };
  const trainers = { status: "ACTIVE" as const, teamSeason: season };
  const assignments = { ...personAssignmentTenantWhere(tenantId), status: "ACTIVE" as const,
    AND: [{ OR: [{ seasonId: null }, { season: { isActive: true } }] }],
    functionKey: { in: [...PERSON_FUNCTION_GROUPS.TRAINER_STAFF] } };
  const people: Prisma.PersonWhereInput = { tenantId, isActive: true, OR: [
    { isTrainer: true }, { personAssignments: { some: assignments } },
    ...(teams ? [{ trainerTeamMembers: { some: trainers } }, { staffAssignments: { some: { teamSeason: season } } }] : []),
  ] };
  return { ...ids, membershipId, people, season, trainers, assignments, teams,
    edit: has(P.PEOPLE_MANAGE), allocate: teams && has(P.TEAMS_MANAGE),
    documents: has(P.PEOPLE_PRIVATE_DOCUMENTS_VIEW),
    today: new Intl.DateTimeFormat("sv-SE", { timeZone: member.tenant.timezone || "Europe/Zurich" }).format(new Date()) };
}
