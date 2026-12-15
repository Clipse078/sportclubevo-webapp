import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { requireStrategicApiContext } from "@/lib/permissions/require-strategic-api-context";
import { requireTargetAccess } from "@/lib/visibility/visibility-guards";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const access = await requireStrategicApiContext([PERMISSIONS.TARGETS_MANAGE]);
  if (!access.ok) return access.response;
  const { actor, tenantId } = access.context;
  if (!actor.permissionKeys.some(k => k === PERMISSIONS.PEOPLE_VIEW || k === PERMISSIONS.TEAMS_MANAGE)) {
    return NextResponse.json({ error: "Keine Berechtigung für Personen." }, { status: 403 });
  }
  const { id } = await params;
  const guard = await requireTargetAccess({ actor, id, access: "write" });
  const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
  if (!guard.ok) return fail("Ziel nicht verfügbar.", 403);
  if (!req.headers.get("content-type")?.startsWith("application/json")) return fail("JSON erforderlich.", 415);
  const body = await req.json().catch(() => null);
  const valid = (v: unknown) => v === null || (typeof v === "string" && v.trim() && v.length < 150);
  if (!valid(body?.personId) || !valid(body?.previousId)) return fail("Ungültige Auswahl.", 400);
  const person = body.personId === null ? null : await prisma.person.findFirst({
    where: { id: body.personId, tenantId, isActive: true }, select: { id: true },
  });
  if (body.personId !== null && !person) return fail("Person nicht verfügbar.", 404);
  const updated = await prisma.$transaction(async tx => {
    const result = await tx.target.updateMany({
    where: { id, tenantId, responsiblePersonId: body.previousId },
    data: { responsiblePersonId: person?.id ?? null },
  });
    if (result.count) await tx.auditLog.create({data:{tenantId, actorUserId:access.context.actorUserId,
      moduleKey:"targets", entityType:"Target", entityId:id, action:person ? "GOAL_ASSIGNED" : "GOAL_UNASSIGNED",
      beforeJson:{personId:body.previousId}, afterJson:{personId:person?.id ?? null}}});
    return result;
  });
  if (!updated.count) return fail("Zuweisung wurde geändert. Bitte neu laden.", 409);
  return NextResponse.json({ ok: true });
}
