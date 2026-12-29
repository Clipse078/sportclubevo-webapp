import type { NextRequest } from "next/server";
import { participationResponse } from "@/lib/participation/team-read-access";
import { getParticipationForEvent } from "@/lib/participation/queries";
import { toParticipationEventRef } from "@/lib/participation/event-reference";
import { ParticipationValidationError } from "@/lib/participation/errors";

type Context = {
  params: Promise<{ teamId: string; teamSeasonId: string }>;
};

export async function GET(request: NextRequest, context: Context) {
  const scope = await context.params;
  return participationResponse(scope, async tenantId => {
    const { searchParams } = request.nextUrl;
    const eventKind = searchParams.get("eventKind");
    const trainingSessionId = searchParams.get("trainingSessionId");
    const eventId = searchParams.get("eventId");
    if (
      (eventKind !== "TRAINING" && eventKind !== "MATCH" && eventKind !== "TOURNAMENT") ||
      (eventKind === "TRAINING" ? !trainingSessionId?.trim() || eventId : !eventId?.trim() || trainingSessionId)
    ) {
      throw new ParticipationValidationError("Ungültiger Teamtermin.");
    }
    const event = toParticipationEventRef({ eventKind, trainingSessionId, eventId });
    return getParticipationForEvent(tenantId, scope.teamSeasonId, event);
  });
}
