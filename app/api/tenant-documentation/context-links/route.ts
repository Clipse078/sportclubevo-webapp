import { NextResponse } from "next/server";
import { TenantDocumentationAccessLevel } from "@prisma/client";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import { prisma } from "@/lib/db/prisma";
import { requireTenantDocumentationReadActor } from "@/lib/tenant-documentation/tenant-documentation-api-actor";
import { resolvePageEffectiveAccess } from "@/lib/tenant-documentation/page-access-service";
import { accessLevelPermits } from "@/lib/tenant-documentation/authorization";
import { parseDocumentationContextType, type DocumentationContextType } from "@/lib/tenant-documentation/context-links";
import { getActorContext } from "@/lib/visibility/get-actor-context";
import { canAccessOrgUnit } from "@/lib/visibility/org-unit-access";
import { getOrgUnits } from "@/lib/org/queries";
import { requireStrategicApiContext } from "@/lib/permissions/require-strategic-api-context";
import { listClubStrategies } from "@/lib/club-development/club-strategy-service";
import { getTargetOverviewCards } from "@/lib/targets/queries";
import { getMeetingCards } from "@/lib/meetings/queries";
import { buildTaskServiceContextForActor } from "@/lib/tasks/server-context";
import { buildTaskReadWhere } from "@/lib/tasks/visibility";
import { taskWorkspaceHref } from "@/lib/tasks/task-navigation";

type ContextRow = {id:string; label:string; destination:string};
const noStore = { "Cache-Control": "private, no-store" };
const empty = () => NextResponse.json({options:[]},{headers:noStore});
const missing = () => NextResponse.json({error:"Not found"},{status:404,headers:noStore});

export async function GET(request:Request) {
  const access = await requireTenantDocumentationReadActor();
  if (!access.ok) return NextResponse.json({error:access.error},{status:access.status,headers:noStore});
  const params = new URL(request.url).searchParams;
  const type = parseDocumentationContextType(params.get("type"));
  const id = params.get("id");
  const q = (params.get("q") ?? "").trim();
  if (!type || (id !== null && (!id || id.length > 128)) || q.length > 120) {
    return NextResponse.json({error:"Invalid context"},{status:400,headers:noStore});
  }
  if (id === null) {
    // Browsing is an authoring operation: require an active editable page.
    const pageId = params.get("pageId");
    if (!pageId || pageId.length > 128 || !access.permissionKeys.includes(P.TENANT_DOCUMENTATION_EDIT)) return missing();
    const page = await prisma.tenantDocumentationPage.findFirst({
      where:{id:pageId,tenantId:access.tenantId,archivedAt:null,trashedAt:null},select:{id:true},
    });
    if (!page || !accessLevelPermits(await resolvePageEffectiveAccess(access.actor,page.id),TenantDocumentationAccessLevel.EDIT)) return missing();
  }
  const rows = await loadContext(type, access, id, q);
  if (id !== null) {
    const match = rows.find(row=>row.id===id);
    if (!match) return missing();
    // Destination comes only from the server's canonical record routes. Relative
    // Location avoids trusting a proxy/host header and keeps links tenant-local.
    return new Response(null,{status:303,headers:{...noStore,Location:match.destination}});
  }
  const normalized = q.toLocaleLowerCase("de-CH");
  const options = rows.filter(row=>row.label.toLocaleLowerCase("de-CH").includes(normalized))
    .slice(0,20).map(({id,label})=>({id,label}));
  return options.length ? NextResponse.json({options},{headers:noStore}) : empty();
}

type Access = Extract<Awaited<ReturnType<typeof requireTenantDocumentationReadActor>>, {ok:true}>;
async function loadContext(type:DocumentationContextType,access:Access,id:string|null,q:string):Promise<ContextRow[]> {
  const {tenantId,actorUserId,permissionKeys} = access;
  const has=(...keys:string[])=>keys.some(key=>permissionKeys.includes(key));
  const queryWhere = id ? {id} : {};
  const titleWhere = q ? {contains:q,mode:"insensitive" as const} : undefined;
  const row = (id:string,label:string,destination:string):ContextRow=>({id,label,destination});
  const enc = encodeURIComponent;
  switch(type) {
    case "org": {
      const actor = await getActorContext(access.session.user,tenantId);
      if(actor.userId!==actorUserId || actor.tenantId!==tenantId) return [];
      const liveActor={...actor,permissionKeys:actor.permissionKeys.filter(key=>permissionKeys.includes(key))};
      return (await getOrgUnits(tenantId)).filter(unit=>(!id||unit.id===id)&&canAccessOrgUnit(unit.id,liveActor))
        .map(unit=>row(unit.id,unit.name,"/dashboard/org-units/"+enc(unit.id)));
    }
    case "team": {
      if (!has(P.TEAMS_VIEW,P.TEAMS_MANAGE)) return [];
      const teams=await prisma.team.findMany({where:{tenantId,isActive:true,...queryWhere,...(titleWhere?{name:titleWhere}:{})},
        select:{id:true,name:true},orderBy:{name:"asc"},take:20});
      return teams.map(team=>row(team.id,team.name,"/dashboard/teams/"+enc(team.id)));
    }
    case "task": {
      if (!has(P.TASKS_VIEW)) return [];
      const ctx=await buildTaskServiceContextForActor(actorUserId,tenantId,{includeReferenceCode:false});
      if(!ctx || !ctx.permissionKeys.includes(P.TASKS_VIEW))return [];
      const scoped={...ctx,permissionKeys:ctx.permissionKeys.filter(key=>permissionKeys.includes(key))};
      const tasks=await prisma.task.findMany({where:{AND:[buildTaskReadWhere(scoped),queryWhere,...(titleWhere?[{title:titleWhere}]:[])]},
        select:{id:true,title:true},orderBy:{updatedAt:"desc"},take:20});
      return tasks.map(task=>row(task.id,task.title,taskWorkspaceHref(task.id)));
    }
    case "strategy":
    case "goal":
    case "meeting": {
      const rights=type==="meeting"?[P.MEETINGS_VIEW,P.MEETINGS_MANAGE]:[P.TARGETS_VIEW,P.TARGETS_MANAGE];
      if (!has(...rights)) return [];
      const strategic=await requireStrategicApiContext(rights);
      if(!strategic.ok || strategic.context.tenantId!==tenantId || strategic.context.actorUserId!==actorUserId)return [];
      const actor=strategic.context.actor;
      if(type==="strategy")return (await listClubStrategies(actor,{skipDelivery:true})).filter(item=>!id||item.id===id)
        .map(item=>row(item.id,item.title,"/vereinsleitung/club-entwicklung?"+new URLSearchParams({strategyId:item.id})));
      if(type==="goal")return (await getTargetOverviewCards(actor)).filter(item=>!id||item.id===id)
        .map(item=>row(item.id,item.title,"/vereinsleitung/targets/"+enc(item.id)));
      return (await getMeetingCards(actor)).filter(item=>!id||item.id===id)
        .map(item=>row(item.id,item.title,"/vereinsleitung/meetings/"+enc(item.slug)));
    }
  }
}
