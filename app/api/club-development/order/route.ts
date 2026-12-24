import { requireStrategicApiContext } from "@/lib/permissions/require-strategic-api-context";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import { prisma } from "@/lib/db/prisma";
import { listClubStrategies } from "@/lib/club-development/club-strategy-service";
import { loadStrategyOverview } from "@/lib/club-development/strategy-overview";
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
 const changed=await prisma.clubStrategy.updateMany({where:{tenantId,id:body.id,lifecycle:body.before},data:{lifecycle:body.next}});
 return new Response(null,{status:changed.count?204:409});
}
