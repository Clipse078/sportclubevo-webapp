/**
 * app/api/seasons/[seasonId]/team-rollover/route.ts
 *
 * ADMIN-MASTERDATA-UX-01-C2 — "Teams übernehmen" bulk Season Team rollover.
 *
 * GET  → candidate existing active tenant Teams not yet registered for this
 *        Season (lib/teams/team-registration-service.ts#getBulkRolloverCandidateTeams).
 * POST → establishes the TeamSeason relationship for every selected Team in
 *        one operation, by calling the canonical registerTeamSeason()
 *        primitive once per Team
 *        (lib/teams/team-registration-service.ts#bulkRegisterExistingTeamsForSeason).
 *        No parallel TeamSeason write path is introduced.
 *
 * Gated by teams.manage — same permission as the single-Team registration
 * wizard (POST /api/teams/register), since this is the same canonical
 * TeamSeason materialization, just applied to multiple Teams at once.
 *
 * Works for an arbitrary target Season regardless of Season.isActive — see
 * lib/teams/team-registration-service.ts for the eligibility rules.
 */

import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { requireApiPermission } from "@/lib/permissions/require-api-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { logAction } from "@/lib/audit/log-action";
import {
  bulkRegisterExistingTeamsForSeason,
  getBulkRolloverCandidateTeams,
} from "@/lib/teams/team-registration-service";

type Context = {
  params: Promise<{ seasonId: string }>;
};

export async function GET(_: NextRequest, context: Context) {
  const access = await requireApiPermission(PERMISSIONS.TEAMS_MANAGE);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const tenantId = access.session.user.activeTenantId;
  if (!tenantId) {
    return NextResponse.json(
      { error: "Kein aktiver Mandant ausgewählt." },
      { status: 403 },
    );
  }

  const { seasonId } = await context.params;
  try {
    const candidates = await getBulkRolloverCandidateTeams(tenantId, seasonId);
    return NextResponse.json({ candidates });
  } catch (error) {
    if (error instanceof Error && error.message === "SEASON_NOT_FOUND") {
      return NextResponse.json({ error: "Saison nicht gefunden." }, { status: 404 });
    }
    return NextResponse.json({ error: "Teams konnten nicht geladen werden." }, { status: 500 });
  }
}

export async function POST(request: NextRequest, context: Context) {
  const access = await requireApiPermission(PERMISSIONS.TEAMS_MANAGE);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const tenantId = access.session.user.activeTenantId;
  if (!tenantId) {
    return NextResponse.json(
      { error: "Kein aktiver Mandant ausgewählt." },
      { status: 403 },
    );
  }

  const { seasonId } = await context.params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Ungültiger Anfragekörper." }, { status: 400 });
  }

  const fields = body && typeof body === "object" ? body as Record<string, unknown> : {};
  const rawTeamIds: unknown[] = Array.isArray(fields.teamIds) ? fields.teamIds : [];
  const { carrySportOffer } = fields;
  if (carrySportOffer !== undefined && typeof carrySportOffer !== "boolean") {
    return NextResponse.json({ error: "Ungültige Einstellung für das Sportangebot." }, { status: 400 });
  }
  if (carrySportOffer && access.session.user.isImpersonating) {
    return NextResponse.json(
      { error: "Sportangebot-Einstellungen erfordern eine eigene Sitzung." },
      { status: 403 },
    );
  }

  const teamIds = rawTeamIds
    .filter((id): id is string => typeof id === "string" && id.trim().length > 0)
    .map((id) => id.trim());

  if (teamIds.length === 0) {
    return NextResponse.json(
      { error: "Mindestens ein Team muss ausgewählt sein." },
      { status: 400 },
    );
  }

  let sourceRevisions: Record<string,string> | undefined;
  if (fields.sourceRevisions !== undefined) {
    if (!fields.sourceRevisions || typeof fields.sourceRevisions !== "object" || Array.isArray(fields.sourceRevisions)) {
      return NextResponse.json({error:"Ungültiger Quellenstand."},{status:400});
    }
    const revisions=fields.sourceRevisions as Record<string,unknown>;
    if (Object.keys(revisions).length !== new Set(teamIds).size || teamIds.some(id=>!Object.hasOwn(revisions,id) ||
      typeof revisions[id] !== "string" || !/^[a-f0-9]{64}$/.test(revisions[id]))) {
      return NextResponse.json({error:"Bitte die Team-Auswahl neu laden."},{status:400});
    }
    sourceRevisions=Object.fromEntries(teamIds.map(id=>[id,revisions[id] as string]));
  }
  let result;
  try {
    result = await bulkRegisterExistingTeamsForSeason({
      tenantId,
      seasonId,
      teamIds,
      ...(carrySportOffer && { carrySportOffer }),
      ...(sourceRevisions && {sourceRevisions}),
    });
  } catch (error) {
    if (error instanceof Error && error.message === "SEASON_NOT_FOUND") {
      return NextResponse.json({ error: "Saison nicht gefunden." }, { status: 404 });
    }
    return NextResponse.json(
      { error: "Teams konnten nicht übernommen werden." },
      { status: 500 },
    );
  }

  revalidatePath("/dashboard/seasons");
  revalidatePath("/dashboard/teams");
  revalidatePath("/dashboard/training/new");

  await logAction({
    actorUserId: access.session.user?.effectiveUserId ?? access.session.user?.id ?? null,
    moduleKey: "teams",
    entityType: "Season",
    entityId: seasonId,
    action: "UPDATE",
    afterJson: {
      seasonId,
      tenantId,
      requestedTeamIds: teamIds,
      carrySportOffer: carrySportOffer === true,
      sportOfferCarriedCount: result.sportOfferCarriedCount,
      createdCount: result.createdCount,
      alreadyPresentCount: result.alreadyPresentCount,
      rejectedCount: result.rejectedCount,
    },
  });

  return NextResponse.json(result);
}
