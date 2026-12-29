import "server-only";
import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import type { ActorContext } from "@/lib/visibility/actor-context";
import { validMove } from "./workspace-order";
import { readTargetDelivery } from "./vereinsentwicklung-workspace-progress";

export function orderedVisibleTasks(visible: string[], ranked: string[]) {
  const remaining = new Set(visible);
  return [...ranked.filter(id => remaining.delete(id)), ...Array.from(remaining).sort()];
}

// Leave invisible or temporarily disconnected tasks in their original slots.
export function mergeTaskOrder(ranked: string[], ordered: string[]) {
  const visible = new Set(ordered);
  let i = 0;
  return ranked.map(id => visible.has(id) ? ordered[i++] : id).concat(ordered.slice(i));
}

export async function taskRanks(db: Prisma.TransactionClient, tenant: string, goal: string) {
  const rows = await db.$queryRaw<{taskId:string}[]>`SELECT "taskId" FROM "GoalTaskRank"
    WHERE "tenantId"=${tenant} AND "targetId"=${goal} ORDER BY rank, "taskId"`;
  return rows.map(row=>row.taskId);
}

class Conflict extends Error {}

export async function saveGoalTaskOrder(actor: ActorContext, goal:string, before:string[], after:string[]) {
  const tenant = actor.tenantId;
  if (!tenant || !actor.permissionKeys.includes("tasks.manage") || !actor.permissionKeys.includes("targets.view"))
    return NextResponse.json({error:"Keine Berechtigung."},{status:403});
  if (!validMove(before,after)) return NextResponse.json({error:"Ungültige Reihenfolge."},{status:400});
  try {
    await prisma.$transaction(async tx=>{
      await tx.$queryRaw`SELECT set_config('sce.actor',${actor.userId},true)`;
      const [lock] = await tx.$queryRaw<{ok:boolean}[]>`SELECT pg_try_advisory_xact_lock(hashtextextended(${"goal-tasks:"+tenant+":"+goal}::text,0)) AS ok`;
      if (!lock?.ok) throw new Conflict();
      const progress = await readTargetDelivery(actor,[goal],tx);
      const ranked = await taskRanks(tx,tenant,goal);
      const current = orderedVisibleTasks(progress([goal]).contributingTaskIds,ranked);
      if (current.length !== before.length || current.some((id,i)=>before[i]!==id)) throw new Conflict();
      const ids = JSON.stringify(mergeTaskOrder(ranked,after));
      await tx.$executeRaw`INSERT INTO "GoalTaskRank" ("tenantId","targetId","taskId",rank)
        SELECT ${tenant},${goal},v.id,v.n::int FROM jsonb_array_elements_text(${ids}::jsonb) WITH ORDINALITY v(id,n)
        JOIN "Task" t ON t.id=v.id AND t."tenantId"=${tenant}
        WHERE t."contextType" IS DISTINCT FROM 'TARGET' OR t.status <> 'DONE'
        ON CONFLICT ("tenantId","targetId","taskId") DO UPDATE SET rank=excluded.rank
        WHERE "GoalTaskRank".rank IS DISTINCT FROM excluded.rank`;
      const previous=new Map(before.map((id,i)=>[id,i+1]));
      const changes=after.flatMap((id,i)=>previous.get(id)===i+1?[]:[{
        tenantId:tenant,actorUserId:actor.userId,moduleKey:"tasks",entityType:"Task",entityId:id,
        action:"ORDER_CHANGED",beforeJson:{position:previous.get(id)!},afterJson:{position:i+1},metadataJson:{targetId:goal}
      }]);
      if(changes.length)await tx.auditLog.createMany({data:changes});
    },{isolationLevel:"Serializable"});
    return NextResponse.json({changed:after.filter((id,i)=>id!==before[i]).length});
  } catch(error) {
    const db=error as {code?:string;meta?:{code?:string}};
    if (error instanceof Conflict || db?.code==="P2034" || (db?.code==="P2010" && ["40001","40P01"].includes(db.meta?.code??"")))
      return NextResponse.json({error:"Die Liste wurde geändert. Bitte neu laden und erneut prüfen."},{status:409});
    throw error;
  }
}
