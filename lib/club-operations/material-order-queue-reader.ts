import "server-only";
import { notFound } from "next/navigation";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { inventoryContext } from "./access";
import { currentOperationAuthority } from "./mutation-authority";
import { buildMaterialQueue, MATERIAL_QUEUE_LIMIT, type QueueInput, type QueueStock, type MaterialQueue } from "./material-order-queue";
const required={material:true,teams:true,people:true} as const;

/** Same existing request visibility: owner or explicitly assigned reviewer.
 * No private notes/person IDs reach the UI. Both ledgers share a snapshot. */
export async function readMaterialQueue(ctx:Awaited<ReturnType<typeof inventoryContext>>):Promise<MaterialQueue>{
  if(!ctx.teams||!ctx.people)notFound();
  const result=await prisma.$transaction(async (tx):Promise<MaterialQueue>=>{
    if(!await currentOperationAuthority(tx,ctx.t,ctx.user,required))notFound();
    const rows=await tx.$queryRaw<QueueInput[]>`
      SELECT id,changed,body->>'title' AS title,body->>'owner'=${ctx.user} AS mine,
        (coalesce(body->>'owner','')<>'' AND coalesce(body->>'reviewer','')<>''
          AND body->>'owner'<>body->>'reviewer'
          AND (body->>'assignedReviewer' IS NULL OR body->>'assignedReviewer'=body->>'reviewer')
          AND coalesce(body->>'archived','false')='false') AS "workflowValid",
        (body->'material')-'personId'-'allocationId' AS material
      FROM (SELECT DISTINCT ON (id) id,changed,body FROM "ClubOperation"
        WHERE tenant=${ctx.t} AND kind='request' ORDER BY id,revision DESC) latest
      WHERE body->>'state'='submitted' AND jsonb_typeof(body->'material')='object'
        AND (body->>'owner'=${ctx.user} OR body->>'reviewer'=${ctx.user})
      ORDER BY changed DESC,id ASC LIMIT ${MATERIAL_QUEUE_LIMIT+1}`;
    if(rows.length>MATERIAL_QUEUE_LIMIT)return {ok:false,reason:"limit"};
    if(!rows.length)return {ok:true,rows:[]};
    const articles=[...new Set(rows.map(r=>r.material.article))],teams=[...new Set(rows.map(r=>r.material.team))];
    const seasons=[...new Set(rows.flatMap(r=>r.material.teamSeasonId?[r.material.teamSeasonId]:[]))];
    if(![...articles,...teams,...seasons].every(v=>typeof v==="string"&&/^[\w-]{1,110}$/.test(v)))return {ok:false,reason:"integrity"};
    const [items,teamRows,seasonRows]=await Promise.all([
      tx.$queryRaw<QueueStock[]>`
        SELECT id,jsonb_build_object('title',body->'title','location',body->'location','variant',body->'variant',
          'archived',body->'archived','sample',body->'sample','trackingMode',body->'trackingMode','serialNumber',body->'serialNumber','stock',body->'stock','lots',body->'lots') AS body
        FROM (SELECT DISTINCT ON (id) id,body FROM "ClubOperation"
          WHERE tenant=${ctx.t} AND kind='stock' AND id IN (${Prisma.join(articles)}) ORDER BY id,revision DESC) latest`,
      tx.team.findMany({where:{tenantId:ctx.t,id:{in:teams}},select:{id:true,name:true,isActive:true}}),
      tx.teamSeason.findMany({where:{id:{in:seasons},team:{tenantId:ctx.t}},select:{id:true,teamId:true,status:true,season:{select:{id:true,name:true}}}}),
    ]);
    return buildMaterialQueue(rows,items,teamRows,seasonRows,ctx.today);
  },{isolationLevel:"RepeatableRead"});
  const fresh=await inventoryContext();
  if(fresh.t!==ctx.t||fresh.user!==ctx.user||fresh.today!==ctx.today||!fresh.teams||!fresh.people||
     !await currentOperationAuthority(prisma,ctx.t,ctx.user,required))notFound();
  return result;
}
