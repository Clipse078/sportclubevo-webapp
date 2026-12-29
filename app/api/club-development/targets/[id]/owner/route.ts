import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { requireStrategicApiContext } from "@/lib/permissions/require-strategic-api-context";
import { notifyTargetOwner, prepareAssignmentRecipient } from "@/lib/notifications/target-producer";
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
  try {
    const recipient = body.personId === body.previousId ? null
      : await prepareAssignmentRecipient(tenantId, body.personId, actor.userId);
    const updated = await prisma.$transaction(async tx => {
      const person = body.personId === null ? null : await tx.person.findFirst({
        where: { id: body.personId, tenantId, isActive: true }, select: { id: true },
      });
      if (body.personId !== null && !person) return "missing";
      const personId = person?.id ?? null;
      const where = { id, tenantId, responsiblePersonId: body.previousId, status: { not: "COMPLETED" as const } };

      if (personId === body.previousId) {
        // A retry of an unchanged selection must not create another audit or delivery.
        return await tx.target.findFirst({ where, select: { id: true } }) ? "ok" : "stale";
      }

      // Transaction-local actor is compatible with the archive Verlauf guards.
      await tx.$queryRaw`SELECT set_config('sce.actor', ${actor.userId}, true)`;
      if (!(await tx.target.updateMany({ where, data: { responsiblePersonId: personId } })).count) return "stale";
      const change = await tx.auditLog.create({
        data: { tenantId, actorUserId: actor.userId, moduleKey: "targets", entityType: "Target", entityId: id,
          action: person ? "GOAL_ASSIGNED" : "GOAL_UNASSIGNED",
          beforeJson: { personId: body.previousId }, afterJson: { personId } },
        select: { id: true },
      });
      await notifyTargetOwner(tx, {
        tenantId, targetId: id, actorUserId: actor.userId,
        previousPersonId: body.previousId, personId, eventId: change.id,
      }, recipient);
      return "ok";
    }, { isolationLevel: "Serializable" });
    if (updated === "missing") return fail("Person nicht verfügbar.", 404);
    if (updated === "stale") return fail("Ziel oder Zuweisung wurde geändert. Bitte neu laden.", 409);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if ((error && typeof error === "object" && "code" in error && error.code === "P2034") ||
        (error instanceof Error && /\bSCE_ARCHIVED(?:_PARENT)?\b/.test(error.message))) {
      return fail("Ziel oder Zuweisung wurde geändert. Bitte neu laden.", 409);
    }
    return fail("Zuweisung konnte nicht gespeichert werden. Bitte erneut versuchen.", 500);
  }
}
