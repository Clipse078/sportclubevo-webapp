import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { createEffectivePermissionResolver } from "@/lib/permissions/services/effective-permission-resolver";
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
    await tx.$queryRaw`SELECT set_config('sce.actor',${access.context.actorUserId},true)`;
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
    await tx.$queryRaw`SELECT set_config('sce.actor',${access.context.actorUserId},true)`;
 const result=await tx.clubStrategy.updateMany({where:{tenantId,id:body.id,lifecycle:body.before},data:{lifecycle:body.next}});
 if(result.count)await writeAuditRecord(tx,{tenantId,actorUserId:access.context.actorUserId,moduleKey:"targets",entityType:"ClubStrategy",entityId:body.id,action:"STATUS_CHANGED",beforeJson:{status:body.before},afterJson:{status:body.next}});
 return result;
 });
 return new Response(null,{status:changed.count?204:409});
}

// A strategy owns links only. Never delete the goals, tasks or source documents.
export async function DELETE(req:Request){
 const access=await requireStrategicApiContext([P.TARGETS_MANAGE]);
 if(!access.ok)return access.response;
 const {actor,tenantId,actorUserId}=access.context;
 const deny=(status:number,error:string)=>NextResponse.json({error},{status});
 if(actor.tenantId!==tenantId||!actor.permissionKeys.includes(P.TARGETS_MANAGE)||
   !await createEffectivePermissionResolver(prisma).hasTenantDeletionAuthority({
     userId:actorUserId,tenantId,permission:P.TARGETS_DELETE
   }))return deny(403,"Keine Löschberechtigung.");
 const query=new URL(req.url).searchParams;
 const id=query.get("id");
 if(!id || !(await listClubStrategies(actor,{skipDelivery:true})).some(x=>x.id===id))
   return deny(404,"Strategie nicht gefunden.");
 return prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT set_config('sce.actor',${access.context.actorUserId},true)`;
   const row=await tx.clubStrategy.findFirst({where:{id,tenantId},select:{
     title:true,updatedAt:true,_count:{select:{focusTargets:true,documentReferences:true}}
   }});
   if(!row)return deny(404,"Strategie nicht gefunden.");
   const revision=[row.updatedAt.toISOString(),row._count.focusTargets,row._count.documentReferences].join("/");
   if(query.get("confirm")!=="true")return NextResponse.json({requiresConfirmation:true,revision,impact:row._count});
   if(query.get("revision")!==revision)return deny(409,"Strategie geändert. Bitte erneut prüfen.");
   const deleted=await tx.clubStrategy.deleteMany({where:{tenantId,id,updatedAt:row.updatedAt}});
   if(deleted.count!==1)return deny(409,"Strategie geändert. Bitte neu laden.");
   await writeAuditRecord(tx,{tenantId,actorUserId,moduleKey:"targets",entityType:"ClubStrategy",
     entityId:id,action:"DELETE",beforeJson:{title:row.title,links:row._count}});
   return NextResponse.json({ok:true});
 },{isolationLevel:"Serializable"});
}

/** Backlog membership is independent of rank, lifecycle and parent links. */
export async function POST(req:Request){
  if (!req.headers.get("content-type")?.startsWith("application/json")) return new Response(null,{status:415});
  const session=await getRequestAuthSession();
  if (!session?.user || session.user.isImpersonating) return new Response(null,{status:403});
  const body=await req.json().catch(()=>null);
  if(body?.scope==="backlog:rank"){
    const {before,orderedIds}=body;
    if(!Array.isArray(before)||before.length<2||new Set(before).size!==before.length||
       before.some(k=>typeof k!=="string"||!/^(ClubStrategy|Target|Task):[^:]{1,128}$/.test(k)))
      return new Response(null,{status:400});
    const access=await requireStrategicApiContext([P.TARGETS_MANAGE,P.TASKS_MANAGE]);
    if(!access.ok)return access.response;
    const {actor,tenantId,actorUserId}=access.context;
    const can=(p:typeof P.TARGETS_MANAGE|typeof P.TASKS_MANAGE|typeof P.TARGETS_VIEW)=>actor.permissionKeys.includes(p);
    if(tenantId!==session.user.activeTenantId||actorUserId!==session.user.id||actor.tenantId!==tenantId||
       !(can(P.TARGETS_VIEW)||can(P.TARGETS_MANAGE))||
       before.some(k=>!can(k.startsWith("Task:")?P.TASKS_MANAGE:P.TARGETS_MANAGE)))
      return new Response(null,{status:403});
    const allowed=new Set<string>();
    if(before.some(k=>k.startsWith("ClubStrategy:")))
      for(const b of await listClubStrategies(actor,{skipDelivery:true}))allowed.add("ClubStrategy:"+b.id);
    if(before.some(k=>!k.startsWith("ClubStrategy:"))){
      const overview=await loadStrategyOverview(actor,undefined,{includeStrategyMetadata:false,includeTicketIndex:before.some(k=>k.startsWith("Task:"))});
      for(const g of overview.targets){
        allowed.add("Target:"+g.id);
        for(const id of g.indexedTaskIds??[])allowed.add("Task:"+id);
      }
    }
    if(before.some(k=>!allowed.has(k)))return new Response(null,{status:404});
    const scope="backlog:rank";
    const saved=await prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT set_config('sce.actor',${access.context.actorUserId},true)`;
      await tx.$executeRaw`INSERT INTO "DevelopmentOrder" ("tenantId","scope","ids") VALUES (${tenantId},${scope},ARRAY[]::text[]) ON CONFLICT DO NOTHING`;
      const orders=await tx.$queryRaw<{scope:string;ids:string[]}[]>`SELECT scope,ids FROM "DevelopmentOrder" WHERE "tenantId"=${tenantId} AND scope LIKE 'backlog:%' ORDER BY scope FOR UPDATE`;
      const membership=new Set(orders.filter(r=>r.scope!==scope).flatMap(r=>r.ids.map(id=>r.scope.slice(8)+":"+id)));
      if(before.some(k=>!membership.has(k)))return false;
      const stored=orders.find(r=>r.scope===scope)!.ids.filter(k=>membership.has(k));
      const ids=mergeOrder(stored,before,before,orderedIds);
      if(!ids)return false;
      await tx.$executeRaw`UPDATE "DevelopmentOrder" SET ids=${ids}::text[] WHERE "tenantId"=${tenantId} AND scope=${scope}`;
      const positions=new Map(orderedIds.map((id:string,i:number)=>[id,i] as const));
      const changes=before.flatMap((key:string,i:number)=>{
        const [entityType,entityId]=key.split(":");
        const next=positions.get(key) as number;
        return next===i?[]:[{tenantId,actorUserId,moduleKey:"targets",entityType,entityId,action:"ORDER_CHANGED",beforeJson:{position:i+1},afterJson:{position:next+1},metadataJson:{scope}}];
      });
      if(changes.length)await tx.auditLog.createMany({data:changes});
      return true;
    });
    return new Response(null,{status:saved?204:409});
  }
  const kind=body?.kind, id=body?.id, parked=body?.parked;
  if ((kind!=="ClubStrategy" && kind!=="Target" && kind!=="Task") ||
      typeof id!=="string" || !id || id.length>128 || typeof parked!=="boolean")
    return new Response(null,{status:400});
  const permission=kind==="Task"?P.TASKS_MANAGE:P.TARGETS_MANAGE;
  const access=await requireStrategicApiContext([permission]);
  if(!access.ok)return access.response;
  const {actor,tenantId,actorUserId}=access.context;
  if(tenantId!==session.user.activeTenantId || actorUserId!==session.user.id ||
     actor.tenantId!==tenantId || !actor.permissionKeys.includes(permission) ||
     !(actor.permissionKeys.includes(P.TARGETS_VIEW)||actor.permissionKeys.includes(P.TARGETS_MANAGE)))
    return new Response(null,{status:403});
  const allowed=kind==="ClubStrategy"
    ? (await listClubStrategies(actor,{skipDelivery:true})).some(s=>s.id===id)
    : (await loadStrategyOverview(actor,undefined,{includeStrategyMetadata:false,includeTicketIndex:kind==="Task"}))
        .targets.some(g=>kind==="Target"?g.id===id:g.indexedTaskIds?.includes(id));
  if(!allowed)return new Response(null,{status:404});
  const scope="backlog:"+kind;
  const changed=await prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT set_config('sce.actor',${access.context.actorUserId},true)`;
    await tx.$executeRaw`INSERT INTO "DevelopmentOrder" ("tenantId","scope","ids") VALUES (${tenantId},${scope},ARRAY[]::text[]) ON CONFLICT DO NOTHING`;
    const [row]=await tx.$queryRaw<{ids:string[]}[]>`SELECT ids FROM "DevelopmentOrder" WHERE "tenantId"=${tenantId} AND scope=${scope} FOR UPDATE`;
    if(row.ids.includes(id)===parked)return false;
    const ids=parked?[...row.ids,id]:row.ids.filter(x=>x!==id);
    await tx.$executeRaw`UPDATE "DevelopmentOrder" SET ids=${ids}::text[] WHERE "tenantId"=${tenantId} AND scope=${scope}`;
    await tx.auditLog.create({data:{tenantId,actorUserId,moduleKey:"targets",entityType:kind,
      entityId:id,action:"BACKLOG_CHANGED",beforeJson:{parked:!parked},afterJson:{parked}}});
    return true;
  });
  return new Response(null,{status:changed?204:409});
}
