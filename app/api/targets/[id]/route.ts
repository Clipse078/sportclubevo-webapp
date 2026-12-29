import { notifyTargetOwner, prepareAssignmentRecipient } from "@/lib/notifications/target-producer";
import { z } from "zod";
import {auth} from "@/auth";
import {buildAuditData, writeAuditRecord} from "@/lib/audit/audit-record";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { TargetCategory, TargetStatus, TargetPeriod, VisibilityScope } from "@prisma/client";
import { requireTargetAccess } from "@/lib/visibility/visibility-guards";
import { bindDevelopmentActor } from "@/lib/club-development/history-actor";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { requireStrategicApiContext } from "@/lib/permissions/require-strategic-api-context";
import { normalizeTargetMetricsFromBody } from "@/lib/targets/target-metric-payload";
import { syncTargetMetricsForTarget } from "@/lib/targets/target-metric-sync";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, { params }: RouteContext) {
  const access = await requireStrategicApiContext([
    PERMISSIONS.TARGETS_VIEW,
    PERMISSIONS.TARGETS_MANAGE,
  ]);
  if (!access.ok) return access.response;

  const { id } = await params;
  const { actor, tenantId } = access.context;

  const guard = await requireTargetAccess({ actor, id, access: "read" });
  if (!guard.ok) return guard.response;

  // Fetch full target detail after access is confirmed
  const target = await prisma.target.findFirst({
    where: { id, tenantId },
    select: {
      id: true,
      title: true,
      description: true,
      category: true,
      status: true,
      period: true,
      periodLabel: true,
      moduleKey: true,
      sportCategory: true,
      ageGroupHint: true,
      startsAt: true,
      endsAt: true,
      nudgeJson: true,
      createdAt: true,
      updatedAt: true,
      metrics: {
        select: {
          id: true,
          label: true,
          type: true,
          direction: true,
          targetValue: true,
          currentValue: true,
          unit: true,
          notes: true,
          sortOrder: true,
          dataPoints: {
            select: { id: true, value: true, note: true, measuredAt: true },
            orderBy: { measuredAt: "desc" },
            take: 10,
          },
        },
        orderBy: { sortOrder: "asc" },
      },
    },
  });

  if (!target) {
    return NextResponse.json({ error: "Ziel nicht gefunden." }, { status: 404 });
  }

  return NextResponse.json({ target });
}

export async function PUT(request: NextRequest, { params }: RouteContext) {
  const access = await requireStrategicApiContext([PERMISSIONS.TARGETS_MANAGE]);
  if (!access.ok) return access.response;

  const { id } = await params;
  const { actor, tenantId } = access.context;

  const guard = await requireTargetAccess({ actor, id, access: "write" });
  if (!guard.ok) return guard.response;

  try {
    const body = await request.json().catch(() => ({}));

    const validCategories = Object.values(TargetCategory);
    const validStatuses = Object.values(TargetStatus);
    const validPeriods = Object.values(TargetPeriod);
    const validScopes = Object.values(VisibilityScope);

    let normalizedMetrics: Awaited<ReturnType<typeof normalizeTargetMetricsFromBody>> | null = null;
    if (body?.metrics !== undefined) {
      const metricsResult = normalizeTargetMetricsFromBody(body.metrics);
      if (!metricsResult.ok) {
        return NextResponse.json({ error: metricsResult.error }, { status: 400 });
      }
      normalizedMetrics = metricsResult;
    }

    const updated=await prisma.$transaction(async tx=>{
      await bindDevelopmentActor(tx, actor.userId);
    const select={id:true,title:true,status:true,startsAt:true,endsAt:true,periodLabel:true,description:true,category:true,reviewStage:true} as const;
    const previous = await tx.target.findFirst({ where: { id, tenantId }, select });
    if (!previous) return null;
    if (previous.status === "COMPLETED") return false;
    const next = await tx.target.update({
      where: { id, tenantId },
      data: {
        title: body?.title?.trim() || undefined,
        description: body?.description === undefined ? undefined : body.description?.trim() || null,
        category: validCategories.includes(body?.category as TargetCategory)
          ? (body.category as TargetCategory)
          : undefined,
        status: validStatuses.includes(body?.status as TargetStatus)
          ? (body.status as TargetStatus)
          : undefined,
        period: validPeriods.includes(body?.period as TargetPeriod)
          ? (body.period as TargetPeriod)
          : undefined,
        periodLabel: body?.periodLabel === undefined ? undefined : body.periodLabel?.trim() || null,
        moduleKey: body?.moduleKey === undefined ? undefined : body.moduleKey?.trim() || null,
        sportCategory: body?.sportCategory === undefined ? undefined : body.sportCategory?.trim() || null,
        ageGroupHint: body?.ageGroupHint === undefined ? undefined : body.ageGroupHint?.trim() || null,
        startsAt: body?.startsAt !== undefined ? (body.startsAt ? new Date(body.startsAt) : null) : undefined,
        endsAt: body?.endsAt !== undefined ? (body.endsAt ? new Date(body.endsAt) : null) : undefined,
        nudgeJson: body?.nudgeJson !== undefined ? body.nudgeJson : undefined,
        visibilityScope: validScopes.includes(body?.visibilityScope as VisibilityScope)
          ? (body.visibilityScope as VisibilityScope)
          : undefined,
        visibleOrgUnitRefs: Array.isArray(body?.visibleOrgUnitRefs) ? body.visibleOrgUnitRefs : undefined,
        visibleRoleRefs: Array.isArray(body?.visibleRoleRefs) ? body.visibleRoleRefs : undefined,
        visibleUserRefs: Array.isArray(body?.visibleUserRefs) ? body.visibleUserRefs : undefined,
        visibleTargetGroupRefs: Array.isArray(body?.visibleTargetGroupRefs) ? body.visibleTargetGroupRefs : undefined,
      },
      select,
    });
    // The replacement metrics, goal fields, and audit are one business change.
    // Do not report a failed save after committing only a subset of the edit.
    if (normalizedMetrics) {
      await syncTargetMetricsForTarget(tx, id, normalizedMetrics.metrics);
    }
    const {description:oldText,...before}=previous;
    const {description:newText,...after}=next;
    await writeAuditRecord(tx,{actorUserId:actor.userId,tenantId,moduleKey:"targets",entityType:"Target",entityId:id,
      action:"UPDATE",beforeJson:before,afterJson:oldText===newText?after:{...after,description:"changed"},
      ...(normalizedMetrics ? {metadataJson:{metricsReplaced:true,metricCount:normalizedMetrics.metrics.length}} : {})});
    return {id:next.id,title:next.title};
    },{isolationLevel:"Serializable"});

    if (updated === null) return NextResponse.json({ error: "Ziel nicht gefunden." }, { status: 404 });
    if (!updated) return NextResponse.json({ error: "Ziel zuerst wieder öffnen." }, { status: 409 });
    return NextResponse.json({ target: updated });
  } catch (error) {
    console.error("Update target failed:", error);
    return NextResponse.json({ error: "Ziel konnte nicht aktualisiert werden." }, { status: 500 });
  }
}

/** A single-field edit must not clear unrelated fields from the full PUT form. */
const summaryChange = z.strictObject({
  field: z.literal("summary"),
  before: z.string().datetime(),
  value: z.union([
    z.strictObject({ responsiblePersonId: z.string().trim().min(1).max(128).nullable() }),
    z.strictObject({ startsAt: z.string().date().nullable(), endsAt: z.string().date().nullable() })
      .refine(v => !v.startsAt || !v.endsAt || v.startsAt <= v.endsAt),
  ]),
});

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.user.isImpersonating) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const access = await requireStrategicApiContext([PERMISSIONS.TARGETS_MANAGE]);
  if (!access.ok) return access.response;
  const { id } = await params;
  const { actor, tenantId } = access.context;
  const guard = await requireTargetAccess({ actor, id, access: "write" });
  if (!guard.ok) return guard.response;
  const body = await request.json().catch(() => null);
  if (body?.field === "summary") {
    const parsed = summaryChange.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "Ungültige Angaben." }, { status: 400 });
    const { before, value } = parsed.data;
    const changingOwner = "responsiblePersonId" in value;
    const recipient = changingOwner ? await prepareAssignmentRecipient(tenantId, value.responsiblePersonId, actor.userId) : null;
    const result = await prisma.$transaction(async tx => {
      await bindDevelopmentActor(tx, actor.userId);
      const where = { tenantId, id, updatedAt: new Date(before), status: { not: TargetStatus.COMPLETED } };
      const current = await tx.target.findFirst({ where, select: {
        responsiblePersonId: true, startsAt: true, endsAt: true,
      } });
      if (!current) return false;
      if ("responsiblePersonId" in value && value.responsiblePersonId &&
        !await tx.person.findFirst({ where: { id: value.responsiblePersonId, tenantId, isActive: true }, select: { id: true } })) return false;
      const data = "responsiblePersonId" in value ? value : {
        startsAt: value.startsAt ? new Date(value.startsAt) : null,
        endsAt: value.endsAt ? new Date(value.endsAt) : null,
      };
      if (changingOwner && current.responsiblePersonId === value.responsiblePersonId) return true;
      if (!(await tx.target.updateMany({ where, data })).count) return false;
      const audit = await tx.auditLog.create({ data: buildAuditData({
        actorUserId: actor.userId, tenantId, moduleKey: "targets", entityType: "Target", entityId: id,
        action: "UPDATE", afterJson: value,
        beforeJson: "responsiblePersonId" in value ? { responsiblePersonId: current.responsiblePersonId } :
          { startsAt: current.startsAt?.toISOString() ?? null, endsAt: current.endsAt?.toISOString() ?? null },
      }) as never, select: { id: true } });
      if (changingOwner) {
        // Exactly one writer can consume this version via updateMany above.
        await notifyTargetOwner(tx, {
          tenantId, targetId: id, actorUserId: actor.userId,
          previousPersonId: current.responsiblePersonId, personId: value.responsiblePersonId,
          eventId: audit.id,
        }, recipient);
      }
      return true;
    });
    return result ? NextResponse.json({ ok: true }) :
      NextResponse.json({ error: "Ziel oder Person wurde geändert. Bitte neu laden." }, { status: 409 });
  }
  const field = body?.field;
  const before = body?.before;
  const value = body?.value;
  if (!["title", "description", "status"].includes(field) ||
      !(typeof before === "string" || (field === "description" && before === null)) ||
      !(typeof value === "string" || (field === "description" && value === null)) ||
      (field === "title" && (!value?.trim() || value.length > 180)) ||
      (field === "description" && typeof value === "string" && value.length > 20000) ||
      (field === "status" && !Object.values(TargetStatus).includes(value))) {
    return NextResponse.json({ error: "Ungültige Änderung." }, { status: 400 });
  }
  const next = field === "status" ? value : value?.trim() || null;
  const select = { id: true, title: true, description: true, status: true } as const;
  try {
    const target = await prisma.$transaction(async tx => {
      await bindDevelopmentActor(tx, actor.userId);
      const current = await tx.target.findFirst({ where: { id, tenantId }, select });
      if (!current || current.status === "COMPLETED" || current[field as "title" | "description" | "status"] !== before) return null;
      const data = field === "title" ? { title: next as string } :
        field === "description" ? { description: next } : { status: next as TargetStatus };
      const updated = await tx.target.update({ where: { id, tenantId }, data, select });
      await writeAuditRecord(tx, {
        actorUserId: actor.userId, tenantId, moduleKey: "targets", entityType: "Target", entityId: id,
        action: "UPDATE",
        beforeJson: { [field]: field === "description" ? "previous" : before },
        afterJson: { [field]: field === "description" ? "changed" : next },
      });
      return updated;
    }, { isolationLevel: "Serializable" });
    if (!target) return NextResponse.json({ error: "Das Ziel wurde inzwischen geändert. Bitte neu laden." }, { status: 409 });
    return NextResponse.json({ target });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2034") {
      return NextResponse.json({ error: "Das Ziel wurde inzwischen geändert. Bitte neu laden." }, { status: 409 });
    }
    return NextResponse.json({ error: "Änderung konnte nicht gespeichert werden. Bitte erneut versuchen." }, { status: 500 });
  }
}

export async function DELETE(_request: NextRequest, { params }: RouteContext) {
  const access = await requireStrategicApiContext([PERMISSIONS.TARGETS_MANAGE]);
  if (!access.ok) return access.response;

  const { id } = await params;
  const { actor, tenantId } = access.context;

  const guard = await requireTargetAccess({ actor, id, access: "delete" });
  if (!guard.ok) return guard.response;

  try {
    const deleted = await prisma.$transaction(async tx => {
      await bindDevelopmentActor(tx, actor.userId);
      const removed = await tx.target.deleteMany({
        where: { id, tenantId, status: { not: TargetStatus.COMPLETED } },
      });
      if (!removed.count) return false;
      await writeAuditRecord(tx, {
        tenantId, actorUserId: actor.userId, moduleKey: "targets", entityType: "Target",
        entityId: id, action: "DELETE", beforeJson: { id, reviewStage: guard.entity.reviewStage },
      });
      return true;
    });
    if (!deleted) return NextResponse.json({ error: "Ziel ist abgeschlossen oder nicht mehr verfügbar." }, { status: 409 });
    return NextResponse.json({ message: "Ziel wurde gelöscht." });
  } catch (error) {
    console.error("Delete target failed:", error);
    return NextResponse.json({ error: "Ziel konnte nicht gelöscht werden." }, { status: 500 });
  }
}
