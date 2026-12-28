"use server";

import { auth } from "@/auth";
import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import { requireStrategicApiContext } from "@/lib/permissions/require-strategic-api-context";
import { requireTargetAccess } from "@/lib/visibility/visibility-guards";
import { listClubStrategies } from "@/lib/club-development/club-strategy-service";
import { buildTaskServiceContextForActor } from "@/lib/tasks/server-context";
import { loadTaskWorkspace } from "@/lib/tasks/workspace-service";
import { z } from "zod";

export async function reopen(input: unknown): Promise<boolean> {
  const parsed = z.object({
    kind: z.enum(["ClubStrategy","Target","Task"]),
    id: z.string().min(1).max(128),
    reason: z.string().trim().min(1).max(500),
  }).strict().safeParse(input);
  if (!parsed.success) return false;
  const { kind, id, reason } = parsed.data;
  const session = await auth();
  if (!session?.user || session.user.isImpersonating) return false;
  const permission = kind === "Task" ? P.TASKS_MANAGE : P.TARGETS_MANAGE;
  const access = await requireStrategicApiContext([permission]);
  if (!access.ok) return false;
  const { actor, tenantId, actorUserId } = access.context;
  if (!actor.permissionKeys.includes(permission) || actor.tenantId !== tenantId ||
      session.user.activeTenantId !== tenantId || actorUserId !== session.user.id) return false;

  try {
    if (kind === "Target") {
      if (!(await requireTargetAccess({actor,id,access:"write"})).ok) return false;
    } else if (kind === "ClubStrategy") {
      if (!(await listClubStrategies(actor,{skipDelivery:true})).some(s=>s.id===id)) return false;
    } else {
      const ctx = await buildTaskServiceContextForActor(actorUserId, tenantId);
      if (!ctx || !(await loadTaskWorkspace(ctx,id,"de-CH","Europe/Zurich")).mayReopen) return false;
    }

    return await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT set_config('sce.actor',${actorUserId},true) AS actor,
        set_config('sce.reopen',${kind+":"+id},true) AS item, set_config('sce.reason',${reason},true) AS reason`;
      const result = kind === "Task"
        ? await tx.task.updateMany({where:{tenantId,id,contextType:"TARGET",status:"DONE"},data:{status:"OPEN",completedAt:null}})
        : kind === "Target"
        ? await tx.target.updateMany({where:{tenantId,id,status:"COMPLETED"},data:{status:"ACTIVE"}})
        : await tx.clubStrategy.updateMany({where:{tenantId,id,lifecycle:"Abgeschlossen"},data:{lifecycle:"Aktiv"}});
      if (result.count !== 1) return false;
      await tx.$executeRaw`SET CONSTRAINTS sce_dev_journal IMMEDIATE`;
      const events = await tx.$queryRaw<{id:string}[]>`SELECT id FROM "AuditLog" WHERE "tenantId"=${tenantId}
        AND "entityId"=${id} AND "entityType"=${kind} AND "actorUserId"=${actorUserId}
        AND "moduleKey"='development.lifecycle' AND action='REOPENED' AND xmin=pg_current_xact_id()::xid`;
      if (events.length !== 1) throw new Error("Verlauf fehlt");
      return true;
    }, {isolationLevel:"Serializable"});
  } catch { return false; }
}
