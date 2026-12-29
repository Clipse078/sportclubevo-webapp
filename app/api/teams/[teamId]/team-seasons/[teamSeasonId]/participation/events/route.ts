import { NextRequest, NextResponse } from "next/server";
import {
  AttendanceEventNotFoundError, AttendanceTenantMismatchError, AttendanceValidationError,
} from "@/lib/attendance/errors";
import { requireApiAnyPermission } from "@/lib/permissions/require-api-any-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { currentParticipationSeason, getParticipationForEvent } from "@/lib/participation/queries";
import { toParticipationEventRef } from "@/lib/participation/event-reference";
import {
  ParticipationEventNotFoundError,
  ParticipationTenantMismatchError,
  ParticipationValidationError,
} from "@/lib/participation/errors";

type Context = {
  params: Promise<{ teamId: string; teamSeasonId: string }>;
};

function mapParticipationError(error: unknown) {
  if (error instanceof ParticipationValidationError || error instanceof AttendanceValidationError) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  if (error instanceof ParticipationTenantMismatchError || error instanceof AttendanceTenantMismatchError) {
    return NextResponse.json({ error: error.message }, { status: 403 });
  }
  if (error instanceof ParticipationEventNotFoundError || error instanceof AttendanceEventNotFoundError) {
    return NextResponse.json({ error: error.message }, { status: 404 });
  }
  throw error;
}

export async function GET(request: NextRequest, context: Context) {
  const access = await requireApiAnyPermission([
    PERMISSIONS.TEAMS_VIEW,
    PERMISSIONS.TEAMS_MANAGE,
    PERMISSIONS.TEAMS_DELETE,
  ]);

  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const tenantId = access.session?.user.activeTenantId;
  if (!tenantId) {
    return NextResponse.json({ error: "Kein Mandant aktiv." }, { status: 400 });
  }

  const { teamId, teamSeasonId } = await context.params;
  const teamSeason = await currentParticipationSeason(tenantId, teamSeasonId, teamId);

  if (!teamSeason) {
    return NextResponse.json({ error: "Team-Saison nicht gefunden." }, { status: 404 });
  }

  const searchParams = request.nextUrl.searchParams;
  const eventKind = searchParams.get("eventKind");
  const trainingSessionId = searchParams.get("trainingSessionId");
  const eventId = searchParams.get("eventId");
  if (
    (eventKind !== "TRAINING" && eventKind !== "MATCH" && eventKind !== "TOURNAMENT") ||
    (eventKind === "TRAINING" ? !trainingSessionId?.trim() || eventId : !eventId?.trim() || trainingSessionId)
  ) {
    return NextResponse.json({ error: "Ungültiger Teamtermin." }, { status: 400 });
  }

  try {
    const event = toParticipationEventRef({ eventKind, trainingSessionId, eventId });
    const data = await getParticipationForEvent(tenantId, teamSeasonId, event);
    return NextResponse.json(data);
  } catch (error) {
    return mapParticipationError(error);
  }
}
