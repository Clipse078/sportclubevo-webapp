import { NextResponse } from "next/server";
import { loadStrategyOverview } from "@/lib/club-development/strategy-overview";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import { requireStrategicApiContext } from "@/lib/permissions/require-strategic-api-context";

export async function GET() {
  const access = await requireStrategicApiContext([
    P.TARGETS_VIEW,
    P.TARGETS_MANAGE,
    P.INITIATIVES_VIEW,
    P.INITIATIVES_MANAGE,
  ]);
  if (!access.ok) return access.response;
  const overview = await loadStrategyOverview(access.context.actor);
  return NextResponse.json(overview);
}

import {writeAuditRecord} from "@/lib/audit/audit-record";


import { prisma } from "@/lib/db/prisma";
import { listClubStrategies } from "@/lib/club-development/club-strategy-service";

import { goalBranches } from "@/lib/club-development/goal-branches";
import { mergeOrder } from "@/lib/club-development/development-order";

export async function PUT(req:Request){
 const access=await requireStrategicApiContext([P.TARGETS_MANAGE]);
 if(!access.ok)return access.response;
 const {tenantId,actor}=access.context;
 if(actor.tenantId!==tenantId||!actor.permissionKeys.includes(P.TARGETS_MANAGE))return new Response(null,{status:403});
 const body=await req.json().catch(()=>null);
 const scope=body?.scope;
 if(typeof scope!=="string")return new Response(null,{status:400});
 const strategies=await listClubStrategies(actor,{skipDelivery:false});
 let rows:{id:string}[]=strategies;
 if(scope!=="root"){
   const {targets}=await loadStrategyOverview(actor,undefined,{includeStrategyMetadata:false});
   const {branches,independent}=goalBranches(strategies,targets);
   const goals=scope==="independent"?independent:branches.find(b=>"strategy:"+b.id===scope)?.goals;
   if(!goals)return new Response(null,{status:404});
   rows=goals;
 }
 const saved=await prisma.$transaction(async tx=>{
   await tx.$executeRaw`INSERT INTO "DevelopmentOrder" ("tenantId","scope","ids") VALUES (${tenantId},${scope},ARRAY[]::text[]) ON CONFLICT DO NOTHING`;
   const [row]=await tx.$queryRaw<{ids:string[]}[]>`SELECT ids FROM "DevelopmentOrder" WHERE "tenantId"=${tenantId} AND scope=${scope} FOR UPDATE`;
   const ids=mergeOrder(row.ids,rows.map(r=>r.id),body.before,body.orderedIds);
   if(!ids)return false;
   await tx.$executeRaw`UPDATE "DevelopmentOrder" SET ids=${ids}::text[] WHERE "tenantId"=${tenantId} AND scope=${scope}`;
   const previous=new Map<string,number>(body.before.map((id:string,i:number)=>[id,i+1]));
   const changes=body.orderedIds.flatMap((id:string,i:number)=>previous.get(id)===i+1?[]:[{
     tenantId,actorUserId:access.context.actorUserId,moduleKey:"targets",entityType:scope==="root"?"ClubStrategy":"Target",
     entityId:id,action:"ORDER_CHANGED",beforeJson:{position:previous.get(id)},afterJson:{position:i+1},metadataJson:{scope}
   }]);
   if(changes.length)await tx.auditLog.createMany({data:changes});
   return true;
 });
 return new Response(null,{status:saved?204:409});
}

export async function PATCH(req:Request){
 const access=await requireStrategicApiContext([P.TARGETS_MANAGE]);
 if(!access.ok)return access.response;
 const {actor,tenantId}=access.context;
 if(actor.tenantId!==tenantId||!actor.permissionKeys.includes(P.TARGETS_MANAGE))return new Response(null,{status:403});
 const body=await req.json().catch(()=>null);
 const states=["Geplant","Aktiv","Pausiert","Abgeschlossen"];
 if(typeof body?.id!=="string"||!states.includes(body.next)||(body.before!==null&&!states.includes(body.before)))return new Response(null,{status:400});
 if(!(await listClubStrategies(actor,{skipDelivery:true})).some(x=>x.id===body.id))return new Response(null,{status:404});
 const changed=await prisma.$transaction(async tx=>{
 const result=await tx.clubStrategy.updateMany({where:{tenantId,id:body.id,lifecycle:body.before},data:{lifecycle:body.next}});
 if(result.count)await writeAuditRecord(tx,{tenantId,actorUserId:access.context.actorUserId,moduleKey:"targets",entityType:"ClubStrategy",entityId:body.id,action:"STATUS_CHANGED",beforeJson:{status:body.before},afterJson:{status:body.next}});
 return result;
 });
 return new Response(null,{status:changed.count?204:409});
}
