import { NextRequest, NextResponse } from "next/server";
import { bindDevelopmentActor } from "@/lib/club-development/history-actor";
import { prisma } from "@/lib/db/prisma";
import { TargetCategory, TargetStatus, TargetPeriod, VisibilityScope } from "@prisma/client";
import { getTargets } from "@/lib/targets/queries";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { requireStrategicApiContext } from "@/lib/permissions/require-strategic-api-context";
import { normalizeTargetMetricsFromBody } from "@/lib/targets/target-metric-payload";
import {
  allocateSceRecordReferenceFields,
  linkTenantRecordPublicReference,
} from "@/lib/tenant-public-reference/sce-tenant-record-reference-allocation";
import {
  loadTenantPublicReferenceShortCode,
  resolveTenantPublicReferenceDisplay,
} from "@/lib/tenant-public-reference/sce-tenant-public-reference";
import { SceTenantPublicRecordKind } from "@prisma/client";

export async function GET() {
  const access = await requireStrategicApiContext([
    PERMISSIONS.TARGETS_VIEW,
    PERMISSIONS.TARGETS_MANAGE,
  ]);
  if (!access.ok) return access.response;
  const targets = await getTargets(access.context.actor);
  return NextResponse.json({ targets });
}

export async function POST(request: NextRequest) {
  const access = await requireStrategicApiContext([PERMISSIONS.TARGETS_MANAGE]);
  if (!access.ok) return access.response;
  const { actor, tenantId } = access.context;

  try {
    const body = await request.json().catch(() => ({}));

    const title = (body?.title ?? "").trim();
    if (!title) {
      return NextResponse.json({ error: "Titel ist erforderlich." }, { status: 400 });
    }

    const validCategories = Object.values(TargetCategory);
    const category: TargetCategory = validCategories.includes(body?.category)
      ? (body.category as TargetCategory)
      : TargetCategory.SPORTLICHE_ENTWICKLUNG;

    const validStatuses = Object.values(TargetStatus);
    const status: TargetStatus = validStatuses.includes(body?.status)
      ? (body.status as TargetStatus)
      : TargetStatus.ACTIVE;

    const validPeriods = Object.values(TargetPeriod);
    const period: TargetPeriod = validPeriods.includes(body?.period)
      ? (body.period as TargetPeriod)
      : TargetPeriod.SEASON;

    const validScopes = Object.values(VisibilityScope);
    const visibilityScope: VisibilityScope = validScopes.includes(body?.visibilityScope as VisibilityScope)
      ? (body.visibilityScope as VisibilityScope)
      : VisibilityScope.ORGANISATION;

    const metricsResult = normalizeTargetMetricsFromBody(body?.metrics);
    if (!metricsResult.ok) {
      return NextResponse.json({ error: metricsResult.error }, { status: 400 });
    }

    const tenantShortCode = await loadTenantPublicReferenceShortCode(prisma, tenantId);

    const strategyId = typeof body?.strategyId === "string" ? body.strategyId.trim() : "";
    if (strategyId && !await prisma.clubStrategy.findFirst({where: {id: strategyId, tenantId}, select: {id:true}})) {
      return NextResponse.json({error: "Strategie nicht verfügbar."}, {status: 404});
    }
    if (body.startsAt && body.endsAt && new Date(body.endsAt) < new Date(body.startsAt)) {
      return NextResponse.json({error: "Enddatum liegt vor dem Start."}, {status: 400});
    }
    const created = await prisma.$transaction(async (tx) => {
      await bindDevelopmentActor(tx, access.context.actorUserId);
      const refs = await allocateSceRecordReferenceFields(tx, tenantId);
      const row = await tx.target.create({
      data: {
        tenantId,
        scePublicNumber: refs.scePublicNumber,
        tenantPublicNumber: refs.tenantPublicNumber,
        title,
        description: body?.description?.trim() || null,
        category,
        status,
        period,
        periodLabel: body?.periodLabel?.trim() || null,
        moduleKey: body?.moduleKey?.trim() || null,
        sportCategory: body?.sportCategory?.trim() || null,
        ageGroupHint: body?.ageGroupHint?.trim() || null,
        startsAt: body?.startsAt ? new Date(body.startsAt) : null,
        endsAt: body?.endsAt ? new Date(body.endsAt) : null,
        nudgeJson: body?.nudgeJson ?? null,
        visibilityScope,
        createdByUserId: actor.userId,
        visibleOrgUnitRefs: Array.isArray(body?.visibleOrgUnitRefs) ? body.visibleOrgUnitRefs : undefined,
        visibleRoleRefs: Array.isArray(body?.visibleRoleRefs) ? body.visibleRoleRefs : undefined,
        visibleUserRefs: Array.isArray(body?.visibleUserRefs) ? body.visibleUserRefs : undefined,
        // Phase D: target group refs for resolved-member visibility
        visibleTargetGroupRefs: Array.isArray(body?.visibleTargetGroupRefs) ? body.visibleTargetGroupRefs : undefined,
        metrics: {
          create: metricsResult.metrics.map((m) => ({
            label: m.label,
            type: m.type,
            direction: m.direction,
            targetValue: m.targetValue,
            currentValue: m.currentValue,
            unit: m.unit,
            notes: m.notes,
            sortOrder: m.sortOrder,
          })),
        },
      },
      select: { id: true, title: true, scePublicNumber: true, tenantPublicNumber: true },
    });
      if (refs.tenantPublicNumber != null) {
        await linkTenantRecordPublicReference(tx, {
          tenantId,
          tenantPublicNumber: refs.tenantPublicNumber,
          recordKind: SceTenantPublicRecordKind.TARGET,
          entityId: row.id,
        });
      }
      if (strategyId) {
        const sortOrder = await tx.clubStrategyFocusTarget.count({where:{tenantId, clubStrategyId:strategyId}});
        await tx.clubStrategyFocusTarget.create({data:{tenantId, clubStrategyId:strategyId, targetId:row.id, sortOrder}});
      }
      await tx.auditLog.create({data:{tenantId,actorUserId:access.context.actorUserId,moduleKey:"targets",
        entityType:"Target",entityId:row.id,action:"GOAL_CREATED",metadataJson:{strategyId:strategyId || null}}});
      return row;
    });

    const publicReference = resolveTenantPublicReferenceDisplay({
      tenantShortCode,
      tenantPublicNumber: created.tenantPublicNumber,
      legacyScePublicNumber: created.scePublicNumber,
    });

    return NextResponse.json({ target: { id: created.id, title: created.title, publicReference, scePublicNumber: created.scePublicNumber?.toString() ?? null, tenantPublicNumber: created.tenantPublicNumber?.toString() ?? null } }, { status: 201 });
  } catch (error) {
    console.error("Create target failed:", error);
    return NextResponse.json({ error: "Ziel konnte nicht erstellt werden." }, { status: 500 });
  }
}
