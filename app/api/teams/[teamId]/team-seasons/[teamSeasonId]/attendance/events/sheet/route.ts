import type { NextRequest } from "next/server";
import { AttendanceValidationError } from "@/lib/attendance/errors";
import { toAttendanceEventRef } from "@/lib/attendance/event-reference";
import { getEventAttendanceSheet } from "@/lib/attendance/queries";
import { attendanceResponse } from "@/lib/attendance/team-read-access";

type Context = {
  params: Promise<{ teamId: string; teamSeasonId: string }>;
};

export async function GET(request: NextRequest, context: Context) {
  const scope = await context.params;
  return attendanceResponse(scope, async tenantId => {
    const params = request.nextUrl.searchParams;
    const eventKind = params.get("eventKind");
    const trainingSessionId = params.get("trainingSessionId");
    const eventId = params.get("eventId");
    if (
      (eventKind !== "TRAINING" && eventKind !== "MATCH" && eventKind !== "TOURNAMENT") ||
      (eventKind === "TRAINING" ? !trainingSessionId?.trim() || eventId : !eventId?.trim() || trainingSessionId)
    ) {
      throw new AttendanceValidationError("Ungültiger Teamtermin.");
    }
    const event = toAttendanceEventRef({ eventKind, trainingSessionId, eventId });
    return getEventAttendanceSheet(tenantId, scope.teamSeasonId, event);
  });
}
