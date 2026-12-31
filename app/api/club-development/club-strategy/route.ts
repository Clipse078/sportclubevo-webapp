import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { resolvePrivateReferenceMembership } from "@/lib/workspace/reference/private-reference-session";
import {
  loadClubStrategyAuthoring,
  loadClubStrategyAssignment,
  upsertClubStrategyAuthoring,
} from "@/lib/club-development/club-strategy-service";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { requireStrategicApiContext } from "@/lib/permissions/require-strategic-api-context";

export async function GET(request: NextRequest) {
  if (request.nextUrl.searchParams.get("view") === "assignment") {
    const access = await requireStrategyEditAccess();
    if (!access.ok) return access.response;
    const selected = z.string().trim().min(1).max(128).safeParse(request.nextUrl.searchParams.get("clubStrategyId"));
    if (!selected.success) return NextResponse.json({ error: "Ungültige Strategie." }, { status: 400 });
    const assignment = await loadClubStrategyAssignment(access.context.actor, selected.data);
    if (!assignment) return NextResponse.json({ error: "Strategie nicht gefunden." }, { status: 404 });
    return NextResponse.json({ assignment }, { headers: { "Cache-Control": "private, no-store" } });
  }
  const access = await requireStrategicApiContext([
    PERMISSIONS.TARGETS_VIEW,
    PERMISSIONS.TARGETS_MANAGE,
    PERMISSIONS.INITIATIVES_VIEW,
    PERMISSIONS.INITIATIVES_MANAGE,
  ]);
  if (!access.ok) return access.response;

  const selected = request.nextUrl.searchParams.get("clubStrategyId")?.trim() || null;
  const membership = await resolvePrivateReferenceMembership({userId: access.context.actorUserId, tenantId: access.context.tenantId});
  const authoring = await loadClubStrategyAuthoring(access.context.actor, access.context.actorUserId, selected, membership);
  if (selected && authoring?.id !== selected) {
    return NextResponse.json({ error: "Strategie nicht gefunden." }, { status: 404 });
  }
  return NextResponse.json({ authoring }, {headers: {"Cache-Control": "private, no-store"}});
}

export async function PUT(request: NextRequest) {
  const access = await requireStrategicApiContext([PERMISSIONS.TARGETS_MANAGE]);
  if (!access.ok) return access.response;

  const body = await request.json().catch(() => ({}));
  try {
    const result = await upsertClubStrategyAuthoring(access.context.actor, access.context.actorUserId, {
      clubStrategyId: body?.clubStrategyId ?? body?.strategyId,
      title: body?.title,
      situationText: body?.situationText,
      alignmentText: body?.alignmentText,
      responsiblePersonId: body?.responsiblePersonId,
      periodLabel: body?.periodLabel,
      periodStartsAt: body?.periodStartsAt,
      periodEndsAt: body?.periodEndsAt,
      nextReviewAt: body?.nextReviewAt,
    });
    return NextResponse.json({ id: result.id, contentRevision: result.contentRevision });
  } catch (error) {
    if (error instanceof Error && error.message === "FORBIDDEN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (error instanceof Error && error.message === "STRATEGY_CLOSED") {
      return NextResponse.json({ error: "Abgeschlossene Strategien können erst nach dem Wiedereröffnen neu zugewiesen werden." }, { status: 409 });
    }
    if (error instanceof Error && error.message === "PERSON_NOT_FOUND") {
      return NextResponse.json({ error: "Verantwortliche Person nicht gefunden." }, { status: 404 });
    }
    console.error("club-strategy PUT failed", error);
    return NextResponse.json({ error: "Speichern fehlgeschlagen." }, { status: 500 });
  }
}

const titleEditInput = z.strictObject({
  clubStrategyId: z.string().trim().min(1).max(128),
  before: z.string().max(20_000).nullable(),
  title: z.string().trim().min(1).max(180),
});

async function requireStrategyEditAccess() {
  const session = await auth();
  const user = session?.user;
  if (!user?.id) return { ok: false as const, response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (user.isImpersonating || (user.effectiveUserId && user.effectiveUserId !== user.id) ||
      (user.actorUserId && user.actorUserId !== user.id)) {
    return { ok: false as const, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  const access = await requireStrategicApiContext([PERMISSIONS.TARGETS_MANAGE]);
  if (!access.ok) return access;
  if (access.context.actorUserId !== user.id || access.context.tenantId !== user.activeTenantId) {
    return { ok: false as const, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return access;
}

const ownerEditInput = z.strictObject({
  clubStrategyId: z.string().trim().min(1).max(128),
  field: z.literal("responsiblePersonId"),
  before: z.number().int().nonnegative(),
  responsiblePersonId: z.string().trim().min(1).max(128).nullable(),
});

export async function PATCH(request: NextRequest) {
  const access = await requireStrategyEditAccess();
  if (!access.ok) return access.response;
  const body = await request.json().catch(() => null);
  if (body?.field === "responsiblePersonId") {
    const parsed = ownerEditInput.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "Ungültige Zuweisung." }, { status: 400 });
    const { clubStrategyId, before, responsiblePersonId } = parsed.data;
    try {
      const result = await upsertClubStrategyAuthoring(access.context.actor, access.context.actorUserId, {
        clubStrategyId, responsiblePersonId, expectedOwnerRevision: before,
      });
      return NextResponse.json(result);
    } catch (error) {
      if (error instanceof Error && error.message === "FORBIDDEN") {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      if (error instanceof Error && ["STRATEGY_NOT_FOUND", "PERSON_NOT_FOUND"].includes(error.message)) {
        return NextResponse.json({ error: "Strategie oder Person nicht gefunden." }, { status: 404 });
      }
      if ((error instanceof Error && ["STRATEGY_OWNER_CONFLICT", "STRATEGY_CLOSED"].includes(error.message)) ||
          (error && typeof error === "object" && "code" in error && error.code === "P2034")) {
        return NextResponse.json({ error: "Die Strategie wurde inzwischen geändert oder abgeschlossen. Bitte neu laden." }, { status: 409 });
      }
      return NextResponse.json({ error: "Die Zuweisung konnte nicht gespeichert werden." }, { status: 500 });
    }
  }
  const parsed = titleEditInput.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Ungültiger Strategietitel." }, { status: 400 });

  const { clubStrategyId, before, title } = parsed.data;
  try {
    await upsertClubStrategyAuthoring(access.context.actor, access.context.actorUserId, {
      clubStrategyId, title, expectedTitle: before,
    });
    return NextResponse.json({ id: clubStrategyId, title });
  } catch (error) {
    if (error instanceof Error && error.message === "FORBIDDEN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (error instanceof Error && error.message === "STRATEGY_NOT_FOUND") {
      return NextResponse.json({ error: "Strategie nicht gefunden." }, { status: 404 });
    }
    if ((error instanceof Error && error.message === "STRATEGY_TITLE_CONFLICT") ||
        (error && typeof error === "object" && "code" in error && error.code === "P2034")) {
      return NextResponse.json({ error: "Der Strategietitel wurde inzwischen geändert. Bitte neu laden." }, { status: 409 });
    }
    return NextResponse.json({ error: "Der Titel konnte nicht gespeichert werden." }, { status: 500 });
  }
}
