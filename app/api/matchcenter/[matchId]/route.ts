/**
 * PATCH /api/matchcenter/[matchId]
 *
 * Updates locally managed operational fields of a match event.
 *
 * SFV-owned fields (homeAway, competitionLabel, title, location derived
 * from provider, externalMatchId, etc.) are NEVER updated here.
 *
 * Locally managed fields updated:
 *   - teamId          (internal FC Allschwil team assignment)
 *   - pitchCode       (Spielfeld)
 *   - homeDressingRoomCode
 *   - awayDressingRoomCode
 *   - websiteVisible
 *   - infoboardVisible
 *   - homepageVisible
 *   - wochenplanVisible
 *   - teamPageVisible
 *
 * Permission: EVENTS_MANAGE
 * Tenant isolation: tenantId resolved from session, never from request body.
 *
 * DELETE /api/matchcenter/[matchId] — ADMIN-DELETE-02A / ADMIN-DELETE-02A-C1
 * permanent hard delete. Requires PERMISSIONS.MATCHES_DELETE — deliberately
 * NOT EVENTS_MANAGE, which authorizes the PATCH above but must never imply
 * permanent deletion on its own.
 *
 * Authorization model (mirrors app/api/teams/[teamId]/route.ts DELETE,
 * ADMIN-DELETE-01B):
 *   1. The target match (Event, type=MATCH) and therefore its owning
 *      tenant is resolved strictly server-side from `matchId` — a
 *      client-supplied tenantId is never read or trusted for this decision.
 *   2. EffectivePermissionResolver.hasTenantDeletionAuthority() decides
 *      whether the caller may delete within that exact tenant.
 *
 * CORE PRODUCT RULE (ADMIN-DELETE-02A-C1): a matches.delete holder is NEVER
 * blocked from permanently deleting a match merely because an SFV/provider
 * mapping, a live/completed sporting state, or Weekplanner references
 * exist. Instead, this route implements a two-step "inspect impact →
 * explicit confirmation → atomic cleanup + delete" flow on the SAME
 * endpoint, driven by the `confirm` query parameter:
 *
 *   DELETE .../[matchId]            → PREVIEW: returns 200 with the impact
 *                                      (dependency counts) and
 *                                      requiresConfirmation: true. Deletes
 *                                      nothing.
 *   DELETE .../[matchId]?confirm=true → PERFORM: atomically cleans up owned/
 *                                        reference data, writes an
 *                                        SfvMatchDeletionTombstone when a
 *                                        provider mapping exists (so the
 *                                        next SFV sync never recreates it —
 *                                        SFV sync itself is unmodified), and
 *                                        permanently deletes the match. See
 *                                        lib/matchcenter/match-lifecycle-service.ts.
 *
 * Both steps require the same authorization check — the impact preview
 * never leaks dependency information to an unauthorized caller.
 */

import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { createEffectivePermissionResolver } from "@/lib/permissions/services/effective-permission-resolver";
import { createPlanningAuthorizationPolicy } from "@/lib/planning/planning-authorization-policy";
import { classifyMatchOperationalPatch } from "@/lib/planning/planning-operational-allocation-authorization";
import { logAction } from "@/lib/audit/log-action";
import {
  MatchNotFoundError,
  deleteMatchPermanently,
  getMatchDeletionImpact,
} from "@/lib/matchcenter/match-lifecycle-service";
import { matchSource } from "@/lib/matchcenter/match-move-source";
import { requestMatchMove, moveFailure } from "@/lib/training/training-move-requests";
import { loadMatchActivitySnapshot } from "@/lib/collaboration/match/match-activity-snapshot";
import { buildCollaborationMutationResponse } from "@/lib/collaboration/activity-change/collaboration-mutation-result";
import {
  parseCollaborationCycleBaselineFromBody,
  stripCollaborationCycleBaselineFromBody,
} from "@/lib/collaboration/activity-change/cycle-baseline";
import { buildMatchMutationCollaborationImpact } from "@/lib/collaboration/match/match-mutation-collaboration";
import { resolveTenantKeyForCollaboration } from "@/lib/collaboration/resolve-tenant-key";

type RouteContext = { params: Promise<{ matchId: string }> };

type PatchBody = {
  teamId?: string | null;
  startAt?: string;
  endAt?: string | null;
  pitchCode?: string | null;
  homeDressingRoomCode?: string | null;
  awayDressingRoomCode?: string | null;
  websiteVisible?: boolean;
  infoboardVisible?: boolean;
  homepageVisible?: boolean;
  wochenplanVisible?: boolean;
  teamPageVisible?: boolean;
  dressingRoomOccupancyMode?: "DEFAULT" | "CUSTOM";
  dressingRoomBeforeMinutes?: number | null;
  dressingRoomAfterMinutes?: number | null;
};

const ALLOWED_STRING_KEYS = [
  "teamId",
  "pitchCode",
  "homeDressingRoomCode",
  "awayDressingRoomCode",
] as const;

const ALLOWED_BOOLEAN_KEYS = [
  "websiteVisible",
  "infoboardVisible",
  "homepageVisible",
  "wochenplanVisible",
  "teamPageVisible",
] as const;

export async function PATCH(req: NextRequest, { params }: RouteContext) {
  // ORG-ACCESS-03: accept tenant-wide coordinators AND OrgUnit-scoped users.
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const tenantId = session.user.activeTenantId;
  if (!tenantId) {
    return NextResponse.json(
      { error: "Tenant context is required." },
      { status: 403 },
    );
  }

  const userId = session.user.effectiveUserId ?? session.user.id;
  if (!userId) {
    return NextResponse.json({ error: "User identity required." }, { status: 403 });
  }

  const { matchId } = await params;
  if (!matchId?.trim()) {
    return NextResponse.json({ error: "matchId is required." }, { status: 400 });
  }

  let body: PatchBody;
  try {
    body = (await req.json()) as PatchBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const cycleBaseline = parseCollaborationCycleBaselineFromBody(
    body as Record<string, unknown>,
    "MATCH",
    matchId,
  );
  const patchBody = stripCollaborationCycleBaselineFromBody(body as Record<string, unknown>) as PatchBody;

  // Load the event — include source, teamId, reviewStage for scope checks.
  const event = await prisma.event.findFirst({
    where: { id: matchId, tenantId, type: "MATCH" },
    select: { id: true, source: true, teamId: true, reviewStage: true, startAt: true },
  });

  if (!event) {
    return NextResponse.json(
      { error: "Match nicht gefunden." },
      { status: 404 },
    );
  }

  const planningPolicy = createPlanningAuthorizationPolicy(prisma);
  const planningRecord = {
    teamId: event.teamId,
    planningStage: event.reviewStage,
    source: event.source,
  };
  const planningCtx = { userId, tenantId };

  async function assertMatchPatchAuthorized(patchBody: PatchBody): Promise<Response | null> {
    const classification = classifyMatchOperationalPatch(
      patchBody as Record<string, unknown>,
    );
    if (classification === "empty") {
      return NextResponse.json({ error: "Keine gültigen Felder zum Aktualisieren." }, { status: 400 });
    }
    const allowed =
      classification === "operational_allocation_only"
        ? await planningPolicy.canManageOperationalAllocations(
            planningCtx,
            "match",
            planningRecord,
          )
        : await planningPolicy.canEditPlanningRecord(planningCtx, "match", planningRecord);
    if (!allowed) {
      return NextResponse.json(
        { error: "Keine Berechtigung zum Bearbeiten dieses Spiels." },
        { status: 403 },
      );
    }
    return null;
  }

  const patchAuthResponse = await assertMatchPatchAuthorized(patchBody);
  if (patchAuthResponse) return patchAuthResponse;

  if ("startAt" in patchBody || "endAt" in patchBody) {
    if (event.source!=="MANUAL" || userId!==session.user.id)
      return NextResponse.json({error:"Synchronisierte Spiele oder Stellvertretung sind ausgeschlossen."},{status:403});
    if (Object.keys(patchBody).some(k=>k!=="startAt"&&k!=="endAt") ||
      typeof patchBody.startAt!=="string" || typeof patchBody.endAt!=="string" ||
      ![patchBody.startAt,patchBody.endAt].every(v=>/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d{3})?)?Z$/.test(v)))
      return NextResponse.json({error:"Bitte nur den vollständigen Spieltermin anfragen."},{status:400});
    try{
      const source=await matchSource(tenantId,matchId,userId);
      const row=await requestMatchMove(tenantId,userId,source,new Date(patchBody.startAt),new Date(patchBody.endAt),req.headers.get("x-sce-move")==="direct");
      return NextResponse.json({id:row.id,status:row.status},{status:row.status==="DIRECT"?200:202});
    }catch(error){return moveFailure(error)}
  }
  const beforeSnapshot = await loadMatchActivitySnapshot({ tenantId, matchId });
  const data: Record<string, string | boolean | Date | null> = {};

  for (const key of ALLOWED_STRING_KEYS) {
    if (key in patchBody) {
      const value = patchBody[key];
      if (value === null || value === undefined) {
        data[key] = null;
      } else if (typeof value === "string") {
        data[key] = value.trim() || null;
      } else {
        return NextResponse.json(
          { error: `${key} muss ein String oder null sein.` },
          { status: 400 },
        );
      }
    }
  }

  for (const key of ALLOWED_BOOLEAN_KEYS) {
    if (key in patchBody) {
      const value = patchBody[key];
      if (typeof value !== "boolean") {
        return NextResponse.json(
          { error: `${key} muss ein Boolean sein.` },
          { status: 400 },
        );
      }
      data[key] = value;
    }
  }

  const hasOccupancyPatch =
    "dressingRoomOccupancyMode" in patchBody ||
    "dressingRoomBeforeMinutes" in patchBody ||
    "dressingRoomAfterMinutes" in patchBody;

  if (hasOccupancyPatch) {
    const { updateEventDressingRoomOccupancy } = await import(
      "@/lib/dressing-room-occupancy/event-occupancy-service"
    );
    try {
      await updateEventDressingRoomOccupancy(tenantId, matchId, {
        mode: patchBody.dressingRoomOccupancyMode ?? "DEFAULT",
        beforeMinutes: patchBody.dressingRoomBeforeMinutes,
        afterMinutes: patchBody.dressingRoomAfterMinutes,
      });
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Ungültige Belegungszeit" },
        { status: 400 },
      );
    }
  }

  if (Object.keys(data).length === 0 && !hasOccupancyPatch) {
    return NextResponse.json(
      { error: "Keine gültigen Felder zum Aktualisieren." },
      { status: 400 },
    );
  }

  if (Object.keys(data).length === 0) {
    revalidatePath("/dashboard/matchcenter");
    revalidatePath(`/dashboard/matchcenter/${matchId}`);
    revalidatePath("/dashboard/planner/week");
    return NextResponse.json({ ok: true, collaboration: null });
  }

  // Validate teamId belongs to the same tenant if provided
  if ("teamId" in data && data.teamId !== null) {
    const team = await prisma.team.findFirst({
      where: { id: data.teamId as string, tenantId },
      select: { id: true },
    });
    if (!team) {
      return NextResponse.json(
        { error: "Team nicht gefunden oder nicht zugreifbar." },
        { status: 404 },
      );
    }
  }

  // Compare and write in one statement. A prior read alone races another coordinator.
  const baseline = req.headers?.get?.("x-planner-allocation");
  let expected: { pitchCode: string | null; homeDressingRoomCode: string | null; awayDressingRoomCode: string | null } | undefined;
  if (baseline != null) {
    try {
      const codes = JSON.parse(decodeURIComponent(baseline));
      if (!Array.isArray(codes) || codes.length !== 3 ||
          codes.some(v => v !== null && typeof v !== "string")) throw new Error();
      expected = { pitchCode: codes[0], homeDressingRoomCode: codes[1], awayDressingRoomCode: codes[2] };
    } catch {
      return NextResponse.json({ error: "Ungültiger Belegungsstand." }, { status: 400 });
    }
  }
  const updated = await prisma.event.update({
    where: expected ? { id: matchId, tenantId, type: "MATCH", ...expected } : { id: matchId },
    data,
    select: {
      id: true,
      teamId: true,
      pitchCode: true,
      homeDressingRoomCode: true,
      awayDressingRoomCode: true,
      websiteVisible: true,
      infoboardVisible: true,
    },
  }).catch((err: unknown) => {
    if (expected && (err as { code?: string } | null)?.code === "P2025") return null;
    throw err;
  });
  if (!updated) {
    return NextResponse.json({
      error: "Die Belegung wurde inzwischen geändert. Bitte neu laden und die Zuteilung prüfen.",
    }, { status: 409 });
  }

  // Invalidate the admin Matchcenter pages so the next visit reflects the saved state.
  revalidatePath("/dashboard/matchcenter");
  revalidatePath(`/dashboard/matchcenter/${matchId}`);
  revalidatePath("/dashboard/planner/week");
  revalidatePath("/dashboard/wochenplan");

  const tenantKey = await resolveTenantKeyForCollaboration(tenantId);
  const collaborationResult = await buildMatchMutationCollaborationImpact({
    tenantId,
    tenantKey,
    userId,
    matchId,
    beforeSnapshot,
    cycleBaseline,
  });

  return NextResponse.json({
    ...updated,
    ...buildCollaborationMutationResponse(collaborationResult),
  });
}

export async function DELETE(req: NextRequest, { params }: RouteContext) {
  const session = await auth();

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { matchId } = await params;

  // Resolve the target match and its tenant strictly server-side — never
  // trust a client-supplied tenantId for a permanent-deletion decision.
  // Scoped to type: "MATCH" so this route can never delete a
  // TRAINING/TOURNAMENT/OTHER Event.
  const match = await prisma.event.findFirst({
    where: { id: matchId, type: "MATCH" },
    select: { id: true, tenantId: true },
  });

  if (!match || !match.tenantId) {
    return NextResponse.json({ error: "Match nicht gefunden." }, { status: 404 });
  }

  const matchTenantId = match.tenantId;

  const resolver = createEffectivePermissionResolver(prisma);
  const authorized = await resolver.hasTenantDeletionAuthority({
    userId: session.user.id,
    permission: PERMISSIONS.MATCHES_DELETE,
    tenantId: matchTenantId,
  });

  if (!authorized) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const confirmed = req.nextUrl.searchParams.get("confirm") === "true";

  if (!confirmed) {
    const impact = await getMatchDeletionImpact(matchTenantId, matchId);

    if (impact === null) {
      return NextResponse.json({ error: "Match nicht gefunden." }, { status: 404 });
    }

    return NextResponse.json({ impact, requiresConfirmation: true });
  }

  try {
    const deletedByUserId = session.user.effectiveUserId ?? session.user.id ?? null;
    const { deleted, impact } = await deleteMatchPermanently(
      matchTenantId,
      matchId,
      deletedByUserId,
    );

    await logAction({
      actorUserId: deletedByUserId,
      moduleKey: "matchcenter",
      entityType: "Match",
      entityId: matchId,
      action: "DELETE",
      beforeJson: { ...deleted, impact },
    });

    revalidatePath("/dashboard/matchcenter");

    return NextResponse.json({ message: "Match wurde endgültig gelöscht.", impact });
  } catch (error) {
    if (error instanceof MatchNotFoundError) {
      return NextResponse.json({ error: "Match nicht gefunden." }, { status: 404 });
    }

    console.error("Delete match failed:", error);
    return NextResponse.json({ error: "Match konnte nicht gelöscht werden." }, { status: 500 });
  }
}
