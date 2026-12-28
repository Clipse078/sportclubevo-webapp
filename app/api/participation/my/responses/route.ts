import { NextRequest, NextResponse } from "next/server";
import type { ParticipationResponseStatus } from "@prisma/client";
import { requireOwnAccountMembership } from "@/lib/auth/require-own-account-membership";
import { isOwnAccountMembershipActive } from "@/lib/auth/active-tenant-membership";
import { prisma } from "@/lib/db/prisma";
import {
  assertActorCanRespondForPerson,
} from "@/lib/participation/authorization";
import { respondToParticipation } from "@/lib/participation/participation-service";
import { toParticipationEventRef } from "@/lib/participation/event-reference";
import {
  ParticipationEventNotFoundError,
  ParticipationTenantMismatchError,
  ParticipationUnauthorizedError,
  ParticipationValidationError,
} from "@/lib/participation/errors";

import {
  AttendanceEventNotFoundError,
  AttendanceTenantMismatchError,
  AttendanceValidationError,
} from "@/lib/attendance/errors";

const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };

function mapParticipationError(error: unknown) {
  if (error instanceof ParticipationValidationError || error instanceof AttendanceValidationError) {
    return NextResponse.json({ error: error.message }, { status: 400, headers });
  }
  if (error instanceof ParticipationUnauthorizedError) {
    return NextResponse.json({ error: error.message }, { status: 403, headers });
  }
  if (error instanceof ParticipationTenantMismatchError || error instanceof AttendanceTenantMismatchError) {
    return NextResponse.json({ error: error.message }, { status: 403, headers });
  }
  if (error instanceof ParticipationEventNotFoundError || error instanceof AttendanceEventNotFoundError) {
    return NextResponse.json({ error: error.message }, { status: 404, headers });
  }
  throw error;
}

export async function POST(request: NextRequest) {
  const own = await requireOwnAccountMembership();
  if (!own.ok) {
    return NextResponse.json({ error: own.error }, { status: own.status, headers });
  }
  const { scope } = own;
  const { tenantId, userId: actorUserId } = scope;

  try {
    const body = await request.json();
    const personId = String(body.personId ?? "");
    const teamSeasonId = String(body.teamSeasonId ?? "");

    const actor = await assertActorCanRespondForPerson(tenantId, actorUserId, personId);

    const eventKind = body.eventKind;
    if (eventKind !== "TRAINING" && eventKind !== "MATCH" && eventKind !== "TOURNAMENT") {
      throw new ParticipationValidationError("Ungültige Teilnahme-Anfrage.");
    }
    const event = toParticipationEventRef({
      eventKind,
      trainingSessionId: body.trainingSessionId,
      eventId: body.eventId,
    });

    // Bind this command to the exact membership; do not substitute another
    // active membership after a longer validation or old session.
    if (!(await isOwnAccountMembershipActive(prisma, scope))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403, headers });
    }
    const response = await respondToParticipation(tenantId, actorUserId, {
      personId,
      teamSeasonId,
      event,
      status: body.status as ParticipationResponseStatus,
      note: body.note ?? null,
      responseSource: actor.source,
    }, scope);

    return NextResponse.json(response, { headers });
  } catch (error) {
    return mapParticipationError(error);
  }
}
