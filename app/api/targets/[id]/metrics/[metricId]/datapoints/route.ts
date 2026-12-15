/**
 * POST /api/targets/[id]/metrics/[metricId]/datapoints
 *
 * Record a new data point for a metric and denormalize currentValue.
 * Uses centralized requireTargetAccess() guard.
 */

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { auth } from "@/auth";
import { getActorContext } from "@/lib/visibility/get-actor-context";
import { requireTargetAccess } from "@/lib/visibility/visibility-guards";


async function requireSession() {
  const session = await auth();
  if (!session?.user) {
    return { ok: false as const, status: 401, error: "Unauthorized" };
  }
  return { ok: true as const, session };
}

type RouteContext = { params: Promise<{ id: string; metricId: string }> };

export async function POST(request: NextRequest, { params }: RouteContext) {
  const check = await requireSession();
  if (!check.ok) {
    return NextResponse.json({ error: check.error }, { status: check.status });
  }

  const { id, metricId } = await params;
  const actor = await getActorContext(check.session.user, check.session.user?.activeTenantId ?? undefined);

  // Target access guard — also confirms Target exists
  const guard = await requireTargetAccess({ actor, id, access: "write" });
  if (!guard.ok) return guard.response;

  const metric = await prisma.targetMetric.findUnique({
    where: { id: metricId },
    select: { id: true, targetId: true, type: true },
  });

  if (!metric || metric.targetId !== id) {
    return NextResponse.json({ error: "Metrik nicht gefunden." }, { status: 404 });
  }

  try {
    const body = await request.json().catch(() => ({}));

    const rawValue = body?.value;
    if (rawValue === undefined || rawValue === null || rawValue === "") {
      return NextResponse.json({ error: "Wert ist erforderlich." }, { status: 400 });
    }

    const value = Number(rawValue);
    if (!Number.isFinite(value)) {
      return NextResponse.json({ error: "Wert muss eine Zahl sein." }, { status: 400 });
    }

    const measuredAt = body?.measuredAt ? new Date(body.measuredAt) : new Date();

    if (Number.isNaN(measuredAt.getTime()) || (metric.type === "BOOLEAN" && ![0,1].includes(value))) {
      return NextResponse.json({error:"Ungültiges Datum oder ungültiger Messwert."}, {status:400});
    }
    const dataPoint = await prisma.$transaction(async tx => {
      // Serialize measurements per metric so backdated entries never replace a newer reading.
      await tx.$queryRaw`SELECT id FROM "TargetMetric" WHERE id = ${metricId} AND "targetId" = ${id} FOR UPDATE`;
      const entry = await tx.targetDataPoint.create({
        data: { metricId, value, note: body?.note?.trim() || null, measuredAt },
        select: { id:true, value:true, note:true, measuredAt:true },
      });
      const newer = await tx.targetDataPoint.findFirst({where:{metricId,measuredAt:{gt:measuredAt}},select:{id:true}});
      if (!newer) await tx.targetMetric.update({where:{id:metricId},data:{currentValue:value}});
      await tx.auditLog.create({data:{tenantId:actor.tenantId,actorUserId:actor.userId,moduleKey:"targets",entityType:"Target",
        entityId:id,action:"DATAPOINT_CREATE",metadataJson:{metricId,value,measuredAt:measuredAt.toISOString()}}});
      return entry;
    });
    return NextResponse.json({ dataPoint }, { status: 201 });
  } catch (error) {
    console.error("Create datapoint failed:", error);
    return NextResponse.json({ error: "Messwert konnte nicht gespeichert werden." }, { status: 500 });
  }
}
