import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { requireApiPermission } from "@/lib/permissions/require-api-permission";
import { z } from "zod";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import { saveSeasonChange, seasonEditor } from "@/lib/teams/team-season-write";
import {
  setTeamSeasonCompetition,
  type SetTeamSeasonCompetitionErrorCode,
} from "@/lib/teams/team-season-service";

type Context = { params: Promise<{ teamId: string; teamSeasonId: string }> };

const ERROR_STATUS: Record<SetTeamSeasonCompetitionErrorCode, number> = {
  TEAM_SEASON_NOT_FOUND: 404,
  TEAM_SEASON_TENANT_MISMATCH: 403,
  COMPETITION_NOT_FOUND: 404,
  COMPETITION_TENANT_MISMATCH: 403,
  COMPETITION_ARCHIVED: 409,
  COMPETITION_NOT_ALLOWED: 400,
  UNKNOWN_ERROR: 500,
};

const competitionUpdate = z.object({
  competitionId: z.string().trim().max(128).nullable().transform(value => value || null),
}).strict();

/**
 * PATCH /api/teams/[teamId]/team-seasons/[teamSeasonId]/competition
 *
 * TEAMCENTER-UX-01C: (Re-)assigns or clears the primary Wettbewerb/Liga
 * (TeamSeasonCompetition) for an existing TeamSeason — the only prior write
 * path was the registration wizard (team-registration-service.ts), which
 * could not be used again once a Team already existed. This route is a thin
 * wrapper around the canonical `setTeamSeasonCompetition` service; no
 * business rules are duplicated here.
 *
 * Body: `{ competitionId: string | null }` — explicit null/empty clears the
 * assignment. Strictly tenant-scoped; requires TEAMS_MANAGE.
 */
export async function PATCH(request: NextRequest, { params }: Context) {
  const access = await requireApiPermission(PERMISSIONS.TEAMS_MANAGE);

  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const { teamId, teamSeasonId } = await params;

  const editor = seasonEditor(access.session.user);
  if (!editor) return NextResponse.json({ error: "Keine Berechtigung für diese Änderung." }, { status: 403 });
  if (!teamId || !teamSeasonId) return NextResponse.json({ error: "Team-Saison nicht gefunden." }, { status: 404 });
  const parsed = competitionUpdate.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Wettkampf prüfen." }, { status: 400 });

  const response = await saveSeasonChange(editor, async tx => {
    const result = await setTeamSeasonCompetition({
      tenantId: editor.tenantId, teamId, teamSeasonId, competitionId: parsed.data.competitionId,
    }, tx);
    if (!result.ok) return NextResponse.json({ error: result.message }, { status: ERROR_STATUS[result.code] });
    await writeAuditRecord(tx, {
      tenantId: editor.tenantId, actorUserId: editor.userId,
      moduleKey: "teams", entityType: "TeamSeasonCompetition", entityId: teamSeasonId, action: "UPDATE",
      afterJson: { teamId, teamSeasonId, competitionId: result.competition?.id ?? null,
        competitionName: result.competition?.officialName ?? null },
    });
    return NextResponse.json({
      message: result.competition ? "Wettbewerb wurde zugeordnet." : "Wettbewerb-Zuordnung wurde entfernt.",
      competition: result.competition,
    }, { headers: { "Cache-Control": "private, no-store" } });
  });
  if (response.ok) {
    revalidatePath("/dashboard/teams");
    revalidatePath("/dashboard/teams/" + teamId);
  }
  return response;
}
