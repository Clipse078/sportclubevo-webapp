import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import {
  loadClubStrategyAuthoring,
  upsertClubStrategyAuthoring,
} from "@/lib/club-development/club-strategy-service";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { requireStrategicApiContext } from "@/lib/permissions/require-strategic-api-context";

export async function GET(request: NextRequest) {
  const access = await requireStrategicApiContext([
    PERMISSIONS.TARGETS_VIEW,
    PERMISSIONS.TARGETS_MANAGE,
    PERMISSIONS.INITIATIVES_VIEW,
    PERMISSIONS.INITIATIVES_MANAGE,
  ]);
  if (!access.ok) return access.response;

  const selected = request.nextUrl.searchParams.get("clubStrategyId")?.trim() || null;
  const authoring = await loadClubStrategyAuthoring(access.context.actor, access.context.actorUserId, selected);
  if (selected && authoring?.id !== selected) {
    return NextResponse.json({ error: "Strategie nicht gefunden." }, { status: 404 });
  }
  return NextResponse.json({ authoring });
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
    return NextResponse.json(result);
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

export async function PATCH(request: NextRequest) {
  const session = await auth();
  const user = session?.user;
  if (!user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (user.isImpersonating || (user.effectiveUserId && user.effectiveUserId !== user.id) ||
      (user.actorUserId && user.actorUserId !== user.id)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const access = await requireStrategicApiContext([PERMISSIONS.TARGETS_MANAGE]);
  if (!access.ok) return access.response;
  if (access.context.actorUserId !== user.id || access.context.tenantId !== user.activeTenantId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const parsed = titleEditInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Ungültiger Strategietitel." }, { status: 400 });

  const { clubStrategyId, before, title } = parsed.data;
  try {
    await upsertClubStrategyAuthoring(access.context.actor, access.context.actorUserId, {
      clubStrategyId, title, expectedTitle: before,
    });
    return NextResponse.json({ title });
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
