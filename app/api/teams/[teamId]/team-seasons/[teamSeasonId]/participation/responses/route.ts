import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiPermission } from "@/lib/permissions/require-api-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { assertTeamSeasonAccess } from "@/lib/participation/route-helpers";
import { PARTICIPATION_STATUSES } from "@/lib/participation/types";
import { saveTeamResponse, TeamResponseConflictError } from "@/lib/participation/save-team-response";
import {
  AttendanceEventNotFoundError, AttendanceTenantMismatchError, AttendanceValidationError,
} from "@/lib/attendance/errors";

type Context = {
  params: Promise<{ teamId: string; teamSeasonId: string }>;
};

const id = z.string().trim().min(1);
const entry = z.object({ personId: id, status: z.enum(PARTICIPATION_STATUSES), note: z.string().nullish() });
const payload = z.discriminatedUnion("eventKind", [
  entry.extend({ eventKind: z.literal("TRAINING"), trainingSessionId: id, eventId: z.null().optional() }),
  entry.extend({ eventKind: z.literal("MATCH"), eventId: id, trainingSessionId: z.null().optional() }),
  entry.extend({ eventKind: z.literal("TOURNAMENT"), eventId: id, trainingSessionId: z.null().optional() }),
]);

function fail(status: number, error: string) {
  return NextResponse.json({ error }, { status });
}

export async function POST(request: NextRequest, context: Context) {
  const access = await requireApiPermission(PERMISSIONS.TEAMS_MANAGE);
  if (!access.ok) return fail(access.status, access.error);

  const user = access.session.user;
  const { activeTenantId: tenantId, activeMembershipId: membershipId } = user;
  const userId = user.effectiveUserId ?? user.id;
  const actorUserId = user.isImpersonating ? user.actorUserId : user.id;
  if (!tenantId) return fail(400, "Kein Mandant aktiv.");
  if (!membershipId || !actorUserId || !userId || (!user.isImpersonating &&
      (userId !== user.id || (user.actorUserId && user.actorUserId !== user.id)))) {
    return fail(403, "Kein Zugriff.");
  }

  const { teamId, teamSeasonId } = await context.params;
  if (!await assertTeamSeasonAccess(teamId, teamSeasonId, tenantId)) {
    return fail(404, "Team-Saison nicht gefunden.");
  }

  const parsed = payload.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(400, "Ungültige Teilnahme-Rückmeldung.");
  const body = parsed.data;
  const event = body.eventKind === "TRAINING"
    ? { eventKind: body.eventKind, trainingSessionId: body.trainingSessionId }
    : { eventKind: body.eventKind, eventId: body.eventId };

  try {
    const result = await saveTeamResponse(tenantId, { membershipId, actorUserId, userId, teamId }, {
      personId: body.personId, teamSeasonId, event, status: body.status, note: body.note,
    });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof TeamResponseConflictError || (error && typeof error === "object" && "code" in error &&
        ["P2002", "P2025", "P2034"].includes(String(error.code)))) {
      return fail(409, "Konflikt beim Speichern. Bitte neu laden.");
    }
    if (error instanceof AttendanceTenantMismatchError) return fail(403, error.message);
    if (error instanceof AttendanceEventNotFoundError) return fail(404, error.message);
    if (error instanceof AttendanceValidationError) return fail(400, error.message);
    throw error;
  }
}
