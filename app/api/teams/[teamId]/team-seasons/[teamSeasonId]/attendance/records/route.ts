import { hasStaffAccess } from "@/lib/teams/staff-service";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ATTENDANCE_STATUSES } from "@/lib/attendance/types";
import { requireApiPermission } from "@/lib/permissions/require-api-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { AttendanceConflictError, bulkUpsertEventAttendance, upsertAttendanceRecord } from "@/lib/attendance/attendance-service";
import { assertTeamSeasonAccess } from "@/lib/attendance/route-helpers";
import {
  AttendanceEventNotFoundError,
  AttendanceTenantMismatchError,
  AttendanceValidationError,
} from "@/lib/attendance/errors";

type Context = {
  params: Promise<{ teamId: string; teamSeasonId: string }>;
};

const id = z.string().trim().min(1);
const eventRef = z.discriminatedUnion("eventKind", [
  z.object({ eventKind: z.literal("TRAINING"), trainingSessionId: id, eventId: z.null().optional() }),
  z.object({ eventKind: z.literal("MATCH"), eventId: id, trainingSessionId: z.null().optional() }),
  z.object({ eventKind: z.literal("TOURNAMENT"), eventId: id, trainingSessionId: z.null().optional() }),
]);
const entry = z.object({ personId: id, status: z.enum(ATTENDANCE_STATUSES), note: z.string().nullish() });
const payload = z.intersection(eventRef, z.union([
  z.object({ entries: z.array(entry).min(1), personId: z.never().optional() }),
  entry.extend({ entries: z.never().optional() }),
]));

function mapAttendanceError(error: unknown) {
  if (error instanceof AttendanceConflictError || (error && typeof error === "object" && "code" in error &&
      ["P2002", "P2025", "P2034"].includes(String(error.code)))) {
    return NextResponse.json({ error: "Konflikt beim Speichern. Bitte neu laden." }, { status: 409 });
  }
  if (error instanceof AttendanceValidationError) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  if (error instanceof AttendanceTenantMismatchError) {
    return NextResponse.json({ error: error.message }, { status: 403 });
  }
  if (error instanceof AttendanceEventNotFoundError) {
    return NextResponse.json({ error: error.message }, { status: 404 });
  }
  throw error;
}

export async function POST(request: NextRequest, context: Context) {
  const manager = await requireApiPermission(PERMISSIONS.TEAMS_MANAGE);
  const access = manager.ok ? manager : await requireApiPermission(PERMISSIONS.TEAMS_VIEW);

  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const tenantId = access.session?.user.activeTenantId;
  if (!tenantId) {
    return NextResponse.json({ error: "Kein Mandant aktiv." }, { status: 400 });
  }

  const { teamId, teamSeasonId } = await context.params;
  const userId = access.session.user.effectiveUserId ?? access.session.user.id;
  if (!manager.ok && !await hasStaffAccess({ tenantId, teamId, teamSeasonId, userId }, "recordAttendance")) {
    return NextResponse.json({ error: "Kein Zugriff." }, { status: 403 });
  }
  const teamSeason = await assertTeamSeasonAccess(teamId, teamSeasonId, tenantId);

  if (!teamSeason) {
    return NextResponse.json({ error: "Team-Saison nicht gefunden." }, { status: 404 });
  }

  const { activeMembershipId, isImpersonating, actorUserId, id: sessionId } = access.session.user;
  if (!activeMembershipId || !userId || (isImpersonating && !actorUserId) ||
      (!isImpersonating && (userId !== sessionId || (actorUserId && actorUserId !== sessionId)))) {
    return NextResponse.json({ error: "Kein Zugriff." }, { status: 403 });
  }
  const actor = {
    userId, actorUserId: isImpersonating && actorUserId ? actorUserId : sessionId,
    teamId, membershipId: activeMembershipId, manager: manager.ok,
  };
  const parsed = payload.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Ungültige Anwesenheitsdaten." }, { status: 400 });
  }

  try {
    const body = parsed.data;
    const event = body.eventKind === "TRAINING"
      ? { eventKind: body.eventKind, trainingSessionId: body.trainingSessionId }
      : { eventKind: body.eventKind, eventId: body.eventId };
    if (body.entries) {
      return NextResponse.json(await bulkUpsertEventAttendance(tenantId, actor, teamSeasonId, event, body.entries));
    }
    return NextResponse.json(await upsertAttendanceRecord(tenantId, actor, {
      personId: body.personId, teamSeasonId, event, status: body.status, note: body.note,
    }));
  } catch (error) {
    return mapAttendanceError(error);
  }
}
