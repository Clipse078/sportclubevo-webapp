import { NextResponse } from "next/server";
import { requireApiAnyPermission } from "@/lib/permissions/require-api-any-permission";
import { readTeamSeasonData, teamSeasonReadKeys, type TeamScope } from "@/lib/teams/team-season-read-access";
import { AttendanceEventNotFoundError, AttendanceValidationError } from "./errors";

export { readTeamSeasonData as readTeamAttendance };

export async function attendanceResponse<T>(scope: TeamScope, read: (tenantId: string) => Promise<T>) {
  const headers = { "Cache-Control": "private, no-store" };
  const access = await requireApiAnyPermission(teamSeasonReadKeys);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status, headers });

  try {
    const result = await readTeamSeasonData(access.session.user, scope, read);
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
