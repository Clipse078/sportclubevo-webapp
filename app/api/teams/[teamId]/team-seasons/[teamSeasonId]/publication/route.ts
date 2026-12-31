import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { requireApiPermission } from "@/lib/permissions/require-api-permission";
import {
  updateTeamSeasonPublication,
  type UpdateTeamSeasonPublicationResult,
} from "@/lib/teams/team-season-service";
import { saveSeasonChange, seasonEditor } from "@/lib/teams/team-season-write";

type Context = { params: Promise<{ teamId: string; teamSeasonId: string }> };

const publicationSnapshot = z.object({ websiteVisible: z.boolean(), infoboardVisible: z.boolean(), showNextMatch: z.boolean(), showNextTournament: z.boolean(), standingsEnabled: z.boolean(), tournamentOnly: z.boolean(), squadWebsiteVisible: z.boolean(), trainerTeamWebsiteVisible: z.boolean(), trainingWebsiteVisible: z.boolean() }).strict();

const publicationUpdateSchema = z
  .object({
    expected: publicationSnapshot.optional(),
    websiteVisible: z.boolean().optional(),
    infoboardVisible: z.boolean().optional(),
    showNextMatch: z.boolean().optional(),
    showNextTournament: z.boolean().optional(),
    standingsEnabled: z.boolean().optional(),
    tournamentOnly: z.boolean().optional(),
    squadWebsiteVisible: z.boolean().optional(),
    trainerTeamWebsiteVisible: z.boolean().optional(),
    trainingWebsiteVisible: z.boolean().optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.websiteVisible !== undefined ||
      value.infoboardVisible !== undefined ||
      value.showNextMatch !== undefined ||
      value.showNextTournament !== undefined ||
      value.standingsEnabled !== undefined ||
      value.tournamentOnly !== undefined ||
      value.squadWebsiteVisible !== undefined ||
      value.trainerTeamWebsiteVisible !== undefined ||
      value.trainingWebsiteVisible !== undefined,
    { message: "Mindestens eine Veröffentlichungseinstellung ist erforderlich." },
  );

const ERROR_STATUS: Record<
  Exclude<UpdateTeamSeasonPublicationResult, { ok: true }>["code"],
  number
> = {
  TEAM_SEASON_NOT_FOUND: 404,
  TEAM_SEASON_TENANT_MISMATCH: 403,
  NO_FIELDS_SUPPLIED: 400,
  PUBLICATION_CHANGED: 409,
  UNKNOWN_ERROR: 500,
};

/**
 * PATCH /api/teams/[teamId]/team-seasons/[teamSeasonId]/publication
 *
 * Updates supplied seasonal publication controls and the standings capability.
 * Requires teams.manage and derives the tenant exclusively from the session.
 */
export async function PATCH(request: NextRequest, { params }: Context) {
  const access = await requireApiPermission(PERMISSIONS.TEAMS_MANAGE);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const editor = seasonEditor(access.session.user);
  if (!editor) {
    return NextResponse.json({ error: "Veröffentlichungen erfordern eine eigene Sitzung." }, { status: 403 });
  }

  const parsed = publicationUpdateSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Ungültiger Anfragetext." },
      { status: 400 },
    );
  }

  const changesSportMode = parsed.data.standingsEnabled !== undefined || parsed.data.tournamentOnly !== undefined;
  const changesVisibility = parsed.data.websiteVisible !== undefined || parsed.data.infoboardVisible !== undefined;
  const { teamId, teamSeasonId } = await params;
  if (!teamId || !teamSeasonId) {
    return NextResponse.json({ error: "Team-Saison nicht gefunden." }, { status: 404 });
  }
  const response = await saveSeasonChange(editor, async tx => {
    const result = await updateTeamSeasonPublication(tx, {
      tenantId: editor.tenantId, teamId, teamSeasonId, ...parsed.data,
    });
    if (!result.ok) {
      return NextResponse.json({ error: result.message }, { status: ERROR_STATUS[result.code] });
    }

    await writeAuditRecord(tx, {
      tenantId: editor.tenantId, actorUserId: editor.userId,
      moduleKey: "teams", entityType: "TeamSeason", entityId: teamSeasonId, action: "UPDATE",
      beforeJson: result.before, afterJson: result.publication,
      metadataJson: { teamId, fields: Object.keys(parsed.data).filter(field => field !== "expected") },
    });

    return NextResponse.json({
      message: changesSportMode || changesVisibility
        ? "Saisoneinstellungen wurden gespeichert."
        : "Website-Veröffentlichung wurde gespeichert.",
      publication: result.publication,
    });
  });
  if (response.ok) {
    revalidatePath("/dashboard/teams");
    revalidatePath(`/dashboard/teams/${teamId}`, "layout");
  }
  return response;
}
