import { NextRequest,NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { requireTargetAccess } from "@/lib/visibility/visibility-guards";
import { requireStrategicApiContext } from "@/lib/permissions/require-strategic-api-context";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { loadTargetConnectedTasks } from "@/lib/club-development/target-connected-tasks";
import { CD_VEREINSENTWICKLUNG_TASK_STATUS_LABELS as labels } from "@/lib/club-development/vereinsentwicklung-task-status";

const events: Record<string,string> = {
  GOAL_CREATED:"Ziel erstellt", GOAL_ASSIGNED:"Verantwortung zugewiesen", GOAL_UNASSIGNED:"Zuweisung entfernt",
  DATAPOINT_CREATE:"Messwert erfasst", TASK_CREATED:"Aufgabe erstellt", TASK_UPDATED:"Aufgabe aktualisiert",
  TASK_COMPLETED:"Aufgabe erledigt", TASK_ASSIGNED:"Aufgabe zugewiesen",
};
const statusName = (data: unknown) => {
  const status = (data as {status?: keyof typeof labels} | null)?.status;
  return status && Object.hasOwn(labels,status) ? labels[status] : null;
};

export async function GET(_req:NextRequest, {params}:{params:Promise<{id:string}>}) {
  const access = await requireStrategicApiContext([PERMISSIONS.TARGETS_VIEW,PERMISSIONS.TARGETS_MANAGE]);
  if (!access.ok) return access.response;
  const { actor, tenantId } = access.context;
  const { id } = await params;
  const guard = await requireTargetAccess({actor,id,access:"read"});
  if (!guard.ok) return guard.response;
  const canReadTasks = actor.permissionKeys.some(k=>k===PERMISSIONS.TASKS_VIEW || k===PERMISSIONS.TASKS_MANAGE);
  const [tasks,metrics] = await Promise.all([
    canReadTasks ? loadTargetConnectedTasks(actor,id,"/vereinsleitung/strategie-und-ziele?ansicht=ziele") : [],
    prisma.targetMetric.findMany({where:{targetId:id},select:{id:true,label:true,unit:true}}),
  ]);
  const titles = new Map(tasks.map(t=>[t.id,t.title]));
  const rows = await prisma.auditLog.findMany({
    where:{tenantId, OR:[
      {moduleKey:"targets",entityType:"Target",entityId:id,action:{in:["GOAL_CREATED","GOAL_ASSIGNED","GOAL_UNASSIGNED","DATAPOINT_CREATE"]}},
      {moduleKey:"tasks",entityType:"Task",entityId:{in:[...titles.keys()]},action:{in:["TASK_CREATED","TASK_UPDATED","TASK_COMPLETED","TASK_ASSIGNED"]}},
    ]},
    take:30,orderBy:[{createdAt:"desc"},{id:"desc"}],
    select:{id:true,entityId:true,entityType:true,createdAt:true,action:true,beforeJson:true,afterJson:true,metadataJson:true,
      actorUser:{select:{firstName:true,lastName:true,isActive:true,person:{select:{imageUrl:true,isActive:true,tenantId:true}}}}},
  });
  const items = rows.map(row=>{
    const before = statusName(row.beforeJson), after = statusName(row.afterJson);
    const data = row.metadataJson as {metricId?:string;value?:number} | null;
    const metric = row.action === "DATAPOINT_CREATE" && metrics.find(m=>m.id===data?.metricId);
    const event = row.action === "TASK_UPDATED" && before && after && before !== after ? before+" → "+after : events[row.action];
    const person = row.actorUser?.person;
    const active = row.actorUser?.isActive && person?.isActive && person.tenantId===tenantId;
    return {id:row.id, at:row.createdAt, event,
      detail:row.entityType==="Task" ? titles.get(row.entityId) : metric && typeof data?.value==="number"
        ? metric.label+" · "+data.value.toLocaleString("de-CH")+" "+(metric.unit??"") : null,
      name:active ? [row.actorUser?.firstName,row.actorUser?.lastName].join(" ").trim() : null,
      imageUrl:active ? person?.imageUrl : null};
  });
  return NextResponse.json({items},{headers:{"Cache-Control":"private, no-store"}});
}
