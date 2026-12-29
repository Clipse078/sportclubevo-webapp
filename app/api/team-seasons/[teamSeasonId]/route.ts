import { NextRequest, NextResponse } from "next/server";
import { requireApiPermission } from "@/lib/permissions/require-api-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { patchSeasonProfile } from "@/lib/teams/team-season-write";

type Context = {
  params: Promise<{ teamSeasonId: string }>;
};

export async function PATCH(request: NextRequest, context: Context) {
  const access = await requireApiPermission(PERMISSIONS.TEAMS_MANAGE);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }
  const { teamSeasonId } = await context.params;
  return patchSeasonProfile(request, access.session.user, teamSeasonId);
}
