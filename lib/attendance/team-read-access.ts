import type { Session } from "next-auth";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { activeTenantMembershipWhere } from "@/lib/auth/active-tenant-membership";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { requireApiAnyPermission } from "@/lib/permissions/require-api-any-permission";
import { readFreshRecordPermissions } from "@/lib/permissions/services/effective-permission-resolver";
import { currentTeamSeasonWhere } from "@/lib/teams/current-season";
import { AttendanceEventNotFoundError, AttendanceValidationError } from "./errors";

type TeamScope = { teamId: string; teamSeasonId: string };
const readKeys = [PERMISSIONS.TEAMS_VIEW, PERMISSIONS.TEAMS_MANAGE];
const forbidden = { ok: false, status: 403, error: "Kein Zugriff." } as const;

/** Apply after the cockpit or API gate. Discard the projection if authority changed while loading it. */
export async function readTeamAttendance<T>(
  user: Session["user"], { teamId, teamSeasonId }: TeamScope, read: (tenantId: string) => Promise<T>,
) {
  const { activeTenantId: tenantId, activeMembershipId: membershipId } = user;
  const userId = user.effectiveUserId ?? user.id;
  if (!tenantId || !membershipId || !userId || !teamId || !teamSeasonId ||
      (user.isImpersonating ? !user.actorUserId : userId !== user.id || (user.actorUserId && user.actorUserId !== user.id))) {
    return forbidden;
  }
  const membership = { ...activeTenantMembershipWhere(userId, tenantId), id: membershipId };
  const member = await prisma.tenantMembership.findFirst({
    where: membership, select: { tenant: { select: { key: true } } },
  });
  if (!member) return forbidden;

  const inScope = () => prisma.teamSeason.findFirst({
    where: {
      id: teamSeasonId, teamId, status: "ACTIVE", ...currentTeamSeasonWhere(),
      team: { tenantId, isActive: true, tenant: {
        status: "ACTIVE", tenantMemberships: { some: membership },
      } },
    },
    select: { id: true },
  });
  if (!await inScope()) return { ok: false, status: 404, error: "Team-Saison nicht gefunden." } as const;

  const data = await read(tenantId);
  const rights = await readFreshRecordPermissions(prisma, { tenantId, tenantKey: member.tenant.key, userId });
  if (!rights || !readKeys.some(key => rights.tenant.includes(key)) || !await inScope()) return forbidden;
  return { ok: true, data, canManage: rights.tenant.includes(PERMISSIONS.TEAMS_MANAGE) } as const;
}

export async function attendanceResponse<T>(scope: TeamScope, read: (tenantId: string) => Promise<T>) {
  const headers = { "Cache-Control": "private, no-store" };
  const access = await requireApiAnyPermission(readKeys);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status, headers });

  try {
    const result = await readTeamAttendance(access.session.user, scope, read);
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status, headers });
    return NextResponse.json(result.data, { headers });
  } catch (error) {
    if (error instanceof AttendanceEventNotFoundError || error instanceof AttendanceValidationError) {
      const status = error instanceof AttendanceValidationError ? 400 : 404;
      return NextResponse.json({ error: error.message }, { status, headers });
    }
    throw error;
  }
}
