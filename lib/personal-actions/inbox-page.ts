import { PERMISSIONS } from "@/lib/permissions/permissions";
import { resolveLiveTaskDeadlineWindow } from "@/lib/tasks/live-task-deadline-window";
import { loadMyOpenTaskSnapshot } from "@/lib/tasks/my-open-tasks-personal-actions";
import { hasTaskPermission } from "@/lib/tasks/visibility";
import { getAuthorizedPersonIdsForUser } from "@/lib/participation/authorization";
import { resolvePersonalActionSourceContext } from "./load-context";
import { dedupePersonalActionsById, sortPersonalActions } from "./ordering";
import { attendancePersonalActionSource } from "./sources/attendance-source";
import { requirementPersonalActionSource } from "./sources/requirement-source";
import { mapTaskToPersonalAction } from "./sources/task-source";
import { PERSONAL_ACTION_INBOX_DEFAULT_LIMIT as size } from "./presentation";
import type { PersonalInboxFilterParam } from "./aufgaben-scope";
import type { LoadPersonalActionsArgs, PersonalAction } from "./types";

// Other sources can displace at most their own length of earlier task rows.
// A deep link never needs the preceding pages of full task graphs.
export function taskWindow(start:number, otherCount:number) {
  const offset = Math.max(0, start-otherCount);
  return {offset, take:start+size-offset, skip:start-offset};
}

export async function inboxPage(actor:LoadPersonalActionsArgs, filter:PersonalInboxFilterParam, rawPage:string|undefined, timeZone:string) {
  const ctx = await resolvePersonalActionSourceContext(actor);
  const page = rawPage && /^[1-9]\d{0,6}$/.test(rawPage) ? Number(rawPage) : 1;
  const start=(page-1)*size;
  const window=resolveLiveTaskDeadlineWindow(ctx.now,timeZone);
  const other:PersonalAction[]=[];
  if (filter!=="tasks") {
    const scope={...ctx,authorizedPersonIds:await getAuthorizedPersonIdsForUser(ctx.tenantId,ctx.userId)};
    const chunks=await Promise.all([
      filter==="requirements"?[]:attendancePersonalActionSource.loadActionable(scope),
      filter==="attendance"?[]:requirementPersonalActionSource.loadActionable(scope),
    ]);
    other.push(...sortPersonalActions(dedupePersonalActionsById(chunks.flat()),ctx.now));
  }
  const includeTasks=(filter==="tasks"||filter==="all") && hasTaskPermission(ctx,PERMISSIONS.TASKS_VIEW);
  const {offset,take,skip}=taskWindow(start,other.length);
  const snapshot=includeTasks ? await loadMyOpenTaskSnapshot(ctx,take,window,offset) : null;
  const total=other.length+(snapshot?.count??0);
  const pages=Math.max(1,Math.ceil(total/size));
  // Preserve the exact database order within each task bucket, including
  // assignment recency, tenant-local deadlines and priority for undated rows.
  const bucket=(due:string|null,assigned?:string)=>{
    const d=due?Date.parse(due):Infinity;
    if(d<window.todayStart.getTime())return 0;
    if(d<window.tomorrowStart.getTime())return 1;
    if(assigned && Date.parse(assigned)>=window.todayStart.getTime() && Date.parse(assigned)<window.tomorrowStart.getTime())return 2;
    return due?3:4;
  };
  const ranked=[
    ...(snapshot?.tasks??[]).map(t=>({item:mapTaskToPersonalAction(t),rank:bucket(t.dueAt,t.assignedAt)})),
    ...other.map(item=>({item,rank:bucket(item.dueAt)})),
  ];
  const items=ranked.sort((a,b)=>a.rank-b.rank).slice(skip,skip+size).map(r=>r.item);
  return {items,total,pages,page, mixed:filter!=="all" || new Set([...other.map(a=>a.sourceType),...(snapshot?.count?["TASK"]:[])]).size>1};
}
