import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { auth } from "@/auth";
import { getActorContext } from "@/lib/visibility/get-actor-context";
import { requireMeetingAccess } from "@/lib/visibility/visibility-guards";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { buildTaskServiceContextForActor } from "@/lib/tasks/server-context";
import { loadMeetingPendenzenSnapshot } from "@/lib/meetings/load-meeting-pendenzen";

type Params = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Params) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: meetingId } = await params;
  const actor = await getActorContext(session.user, session.user?.activeTenantId ?? undefined);
  const tenantId = actor.tenantId;
  if (!tenantId) {
    return NextResponse.json({ error: "Tenant fehlt" }, { status: 400 });
  }

  const guard = await requireMeetingAccess({ actor, id: meetingId, access: "read" });
  if (!guard.ok) return guard.response;
  const { id, title, slug, meetingDate } = guard.entity;
  const [tenant, taskCtx] = await Promise.all([
    prisma.tenant.findUnique({where: {id:tenantId}, select: {timezone:true}}),
    actor.permissionKeys.includes(PERMISSIONS.TASKS_VIEW) && session.user.id
      ? buildTaskServiceContextForActor(session.user.id, tenantId)
      : null,
  ]);
  const snapshot = await loadMeetingPendenzenSnapshot({
    meeting: { id, title, slug, meetingDate },
    timeZone: tenant?.timezone ?? "Europe/Zurich",
    taskCtx,
  });

  return NextResponse.json({
    items: snapshot.items.map((row) => ({
      ...row,
      meetingDate: row.meetingDate.toISOString(),
      deadline: row.deadline?.toISOString() ?? null,
    })),
    openCount: snapshot.openCount,
    overdueCount: snapshot.overdueCount,
  });
}
