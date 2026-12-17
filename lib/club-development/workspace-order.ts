import "server-only";
import { prisma } from "@/lib/db/prisma";
import { applyVisibilityFilter, buildVisibilityWhere } from "@/lib/visibility/visibility-filter";
import type { ActorContext } from "@/lib/visibility/actor-context";
import { comparePlannedSprintsByRank } from "./sprints/planned-sprint-rank-ordering";
import { NextResponse } from "next/server";

export function validMove(before: unknown, after: unknown) {
  if (!Array.isArray(before) || !Array.isArray(after) || before.length < 2 || before.length !== after.length) return false;
  const allowed = new Set(before);
  return allowed.size === before.length && after.every(id => typeof id === "string" && !!id.trim() && allowed.delete(id));
}

class Conflict extends Error {}

export async function writeWorkspaceOrder(actor: ActorContext, kind: "goals" | "phases", before: string[], after: string[]) {
  const tenantId = actor.tenantId;
  if (!tenantId || !(kind === "goals" ? actor.permissionKeys.includes("targets.manage") :
    actor.permissionKeys.some(k => k === "initiatives.manage" || k === "tasks.manage"))) {
    return NextResponse.json({error:"Keine Berechtigung."},{status:403});
  }
  if (!validMove(before, after)) return NextResponse.json({error:"Ungültige Reihenfolge."},{status:400});
  try {
    await prisma.$transaction(async tx => {
      const [lock] = await tx.$queryRaw<{ok:boolean}[]>`SELECT pg_try_advisory_xact_lock(hashtextextended(${"sce:"+kind+":"+tenantId}::text,0)) AS ok`;
      if (!lock?.ok) throw new Conflict();
      let current: string[];
      if (kind === "goals") {
        const rows = await tx.target.findMany({
          where:{tenantId,...buildVisibilityWhere(actor)},
          select:{id:true,visibilityScope:true,createdByUserId:true,visibleRoleRefs:true,visibleUserRefs:true,
            visibleTeamRefs:true,visibleOrgUnitRefs:true,visiblePersonRefs:true,visibleTargetGroupRefs:true},
          orderBy:[{workspaceRank:"asc"},{status:"asc"},{createdAt:"desc"},{id:"asc"}],
        });
        current = applyVisibilityFilter(rows,actor).map(r=>r.id);
      } else {
        const rows = await tx.developmentSprint.findMany({
          where:{tenantId,status:"PLANNED"},
          select:{id:true,status:true,startsAt:true,plannedWorkspaceRank:{select:{rank:true}}},
        });
        const ranks = new Map(rows.flatMap(r=>r.plannedWorkspaceRank ? [[r.id,r.plannedWorkspaceRank.rank] as const] : []));
        current = rows.map(r=>({...r,startsAt:r.startsAt?.toISOString() ?? null}))
          .sort((a,b)=>comparePlannedSprintsByRank(a,b,ranks)).map(r=>r.id);
      }
      if (current.length !== before.length || current.some((id,i)=>id!==before[i])) throw new Conflict();
      const ids = JSON.stringify(after);
      if (kind === "goals") {
        await tx.$executeRaw`UPDATE "Target" t SET "workspaceRank"=v.n::int
          FROM jsonb_array_elements_text(${ids}::jsonb) WITH ORDINALITY v(id,n)
          WHERE t."tenantId"=${tenantId} AND t.id=v.id AND t."workspaceRank" IS DISTINCT FROM v.n`;
      } else {
        await tx.$executeRaw`INSERT INTO "DevelopmentPlannedSprintRank" (id,"tenantId","sprintId",rank,"updatedAt")
          SELECT gen_random_uuid()::text,${tenantId},v.id,v.n::int*1000,timezone('UTC',now())
          FROM jsonb_array_elements_text(${ids}::jsonb) WITH ORDINALITY v(id,n)
          ON CONFLICT ("tenantId","sprintId") DO UPDATE SET rank=excluded.rank,"updatedAt"=excluded."updatedAt"
          WHERE "DevelopmentPlannedSprintRank".rank IS DISTINCT FROM excluded.rank`;
      }
    },{isolationLevel:"Serializable"});
    return NextResponse.json({ok:true,changed:after.length});
  } catch(error) {
    const db=error as {code?:string;meta?:{code?:string}};
    if (error instanceof Conflict || db?.code==="P2034" || (db?.code==="P2010" && ["40001","40P01"].includes(db.meta?.code??""))) {
      return NextResponse.json({error:"Die Liste wurde geändert. Bitte neu laden und erneut prüfen."},{status:409});
    }
    throw error;
  }
}
