import type { NextRequest } from "next/server";
import { listAttendanceEventOptions } from "@/lib/attendance/queries";
import { attendanceResponse } from "@/lib/attendance/team-read-access";

type Context = {
  params: Promise<{ teamId: string; teamSeasonId: string }>;
};

export async function GET(_request: NextRequest, context: Context) {
  const scope = await context.params;
  return attendanceResponse(scope, async tenantId => ({
    events: await listAttendanceEventOptions(tenantId, scope.teamSeasonId, scope.teamId),
  }));
}
