import { saveGoalTaskOrder, orderedVisibleTasks, taskRanks } from "@/lib/club-development/goal-task-order";
import { prisma } from "@/lib/db/prisma";
import { loadTargetConnectedTasks } from "@/lib/club-development/target-connected-tasks";
import { NextRequest, NextResponse } from "next/server";
import { TaskContextType } from "@prisma/client";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { requireStrategicApiContext } from "@/lib/permissions/require-strategic-api-context";
import { requireTargetAccess } from "@/lib/visibility/visibility-guards";
import { createTaskWithContextDefaults } from "@/lib/tasks/contextual-task-create";
import { buildTaskServiceContextForActor } from "@/lib/tasks/server-context";
import { TaskValidationError } from "@/lib/tasks/errors";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: RouteContext) {
  const access = await requireStrategicApiContext([
    PERMISSIONS.TARGETS_VIEW,
    PERMISSIONS.TASKS_MANAGE,
  ]);
  if (!access.ok) return access.response;

  const { id: targetId } = await params;
  const targetGuard = await requireTargetAccess({
    actor: access.context.actor,
    id: targetId,
    access: "read",
  });
  if (!targetGuard.ok) {
    return NextResponse.json({ error: "Ziel nicht gefunden." }, { status: 404 });
  }

  const taskCtx = await buildTaskServiceContextForActor(
    access.context.actorUserId,
    access.context.tenantId,
  );
  if (!taskCtx) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const title = typeof body?.title === "string" ? body.title.trim() : "";
  if (!title) {
    return NextResponse.json({ error: "Titel ist erforderlich." }, { status: 400 });
  }

  try {
    const task = await createTaskWithContextDefaults(taskCtx, {
      task: {
        title,
        description: typeof body?.description === "string" ? body.description.trim() : undefined,
      },
      trustedContext: {
        contextType: TaskContextType.TARGET,
        contextId: targetId,
      },
    });
    return NextResponse.json({ task });
  } catch (err) {
    if (err instanceof TaskValidationError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }
}
export async function GET(_req: NextRequest, { params }: RouteContext) {
  const access = await requireStrategicApiContext([PERMISSIONS.TARGETS_VIEW, PERMISSIONS.TARGETS_MANAGE]);
  if (!access.ok) return access.response;
  const { id } = await params;
  const { actor } = access.context;
  const guard = await requireTargetAccess({ actor, id, access: "read" });
  if (!guard.ok || !actor.permissionKeys.some(k => k === PERMISSIONS.TASKS_VIEW || k === PERMISSIONS.TASKS_MANAGE)) {
    return NextResponse.json({ error: "Keine Berechtigung." }, { status: 403 });
  }
  const tasks = await loadTargetConnectedTasks(actor, id, "/vereinsleitung/strategie-und-ziele?ansicht=ziele");
  if (tasks.length > 1) {
    const ids = orderedVisibleTasks(tasks.map(t=>t.id),await taskRanks(prisma,access.context.tenantId,id));
    const positions = new Map(ids.map((key,i)=>[key,i]));
    tasks.sort((a,b)=>positions.get(a.id)!-positions.get(b.id)!);
  }
  return NextResponse.json({ tasks }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function PUT(req:NextRequest,{params}:RouteContext) {
  const access = await requireStrategicApiContext([PERMISSIONS.TARGETS_VIEW, PERMISSIONS.TASKS_MANAGE]);
  if (!access.ok) return access.response;
  const {id} = await params;
  const {actor,tenantId} = access.context;
  if (actor.tenantId !== tenantId || !(await requireTargetAccess({actor,id,access:"read"})).ok)
    return NextResponse.json({error:"Keine Berechtigung."},{status:403});
  const body = await req.json().catch(()=>null);
  return saveGoalTaskOrder(actor,id,body?.before,body?.orderedIds);
}
