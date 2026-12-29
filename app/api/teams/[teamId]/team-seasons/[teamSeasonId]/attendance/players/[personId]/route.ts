import type { NextRequest } from "next/server";
import { getPlayerAttendanceHistory } from "@/lib/attendance/queries";
import { attendanceResponse } from "@/lib/attendance/team-read-access";

type Context = {
  params: Promise<{ teamId: string; teamSeasonId: string; personId: string }>;
};

export async function GET(_request: NextRequest, context: Context) {
  const scope = await context.params;
  return attendanceResponse(scope, async tenantId => ({
    history: await getPlayerAttendanceHistory(tenantId, scope.teamSeasonId, scope.personId),
  }));
}
