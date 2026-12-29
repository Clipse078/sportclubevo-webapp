import { NextResponse } from "next/server";
import { requireApiAnyPermission } from "@/lib/permissions/require-api-any-permission";
import { readTeamSeasonData, teamSeasonReadKeys, type TeamScope } from "@/lib/teams/team-season-read-access";
import {
  AttendanceEventNotFoundError, AttendanceTenantMismatchError, AttendanceValidationError,
} from "@/lib/attendance/errors";
import { ParticipationEventNotFoundError, ParticipationTenantMismatchError, ParticipationValidationError } from "./errors";

export async function participationResponse<T>(scope: TeamScope, read: (tenantId: string) => Promise<T>) {
  const headers = { "Cache-Control": "private, no-store" };
  const fail = (status: number, error: string) => NextResponse.json({ error }, { status, headers });
  const access = await requireApiAnyPermission(teamSeasonReadKeys);
  if (!access.ok) return fail(access.status, access.error);

  try {
    const result = await readTeamSeasonData(access.session.user, scope, read);
    if (!result.ok) return fail(result.status, result.error);
    return NextResponse.json(result.data, { headers });
  } catch (error) {
    if (error instanceof ParticipationValidationError || error instanceof AttendanceValidationError) {
      return fail(400, error.message);
    }
    if (error instanceof ParticipationTenantMismatchError || error instanceof AttendanceTenantMismatchError) {
      return fail(403, error.message);
    }
    if (error instanceof ParticipationEventNotFoundError || error instanceof AttendanceEventNotFoundError) {
      return fail(404, error.message);
    }
    throw error;
  }
}
