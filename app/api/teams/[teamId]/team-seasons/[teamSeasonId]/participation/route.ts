import type { NextRequest } from "next/server";
import { participationResponse } from "@/lib/participation/team-read-access";
import { getUpcomingParticipationForTeam } from "@/lib/participation/queries";

type Context = {
  params: Promise<{ teamId: string; teamSeasonId: string }>;
};

export async function GET(_request: NextRequest, context: Context) {
  const scope = await context.params;
  return participationResponse(scope, tenantId =>
    getUpcomingParticipationForTeam(tenantId, scope.teamSeasonId, scope.teamId),
  );
}
