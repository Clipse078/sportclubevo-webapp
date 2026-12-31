// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { Children, isValidElement, type ComponentProps, type ReactNode } from "react";
import Page from "@/app/(admin)/dashboard/mein-programm/page";
import Calendar from "@/app/(admin)/dashboard/kalender/page";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";

const f=vi.hoisted(()=>({
  user:vi.fn(),tenant:vi.fn(),rights:vi.fn(),programme:vi.fn(),teams:vi.fn(),tasks:vi.fn(),menu:vi.fn(),
  invitation:vi.fn(),crest:vi.fn(),calendar:()=>null,list:()=>null,filter:()=>null,reply:()=>null,
}));
vi.mock("@/auth",()=>({auth:f.user}));
vi.mock("next/navigation",()=>({notFound:()=>{throw Error("notFound")},redirect:(path:string)=>{throw Error("redirect "+path)}}));
vi.mock("@/lib/tenants/active-tenant",()=>({getActiveTenant:f.tenant}));
vi.mock("@/lib/permissions/request-effective-permissions",()=>({getRequestEffectivePermissions:f.rights}));
vi.mock("@/lib/db/prisma",()=>({prisma:{team:{findMany:f.teams},task:{findMany:f.tasks}}}));
vi.mock("@/lib/server/request-cache",()=>({getTenantClubCrestUrlCached:f.crest}));
vi.mock("@/lib/sce/activity-create/build-activity-create-menu-props.server",()=>({buildSceActivityCreateMenuProps:f.menu}));
vi.mock("@/lib/personal-agenda/load-personal-programme",()=>({loadPersonalProgramme:f.programme}));
vi.mock("@/lib/personal-agenda/programme-month-range",()=>({resolvePersonalProgrammeMonthGridRange:({monthParam}:{monthParam:string})=>({
  monthWindow:{param:monthParam},rangeStart:new Date("2026-11-30T00:00:00Z"),rangeEnd:new Date("2027-01-11T00:00:00Z"),
})}));
vi.mock("@/lib/personal-agenda/build-calendar-time-labels",()=>({buildCalendarTimeLabelById:()=>({})}));
vi.mock("@/lib/calendar/invitation-reply",()=>({invitationContext:f.invitation}));
vi.mock("@/components/ui/calendar/InvitationReply",()=>({InvitationReply:f.reply}));
vi.mock("@/components/ui/calendar/AddToCalendar",()=>({AddToCalendar:()=>null}));
vi.mock("@/components/ui/page",()=>({PageShell:()=>null}));
vi.mock("@/components/admin/planning/PlanningActivitiesPageFrame",()=>({PlanningActivitiesPageFrame:()=>null}));
vi.mock("@/components/sce/workspace/SceWorkspaceChrome",()=>({SceWorkspaceChrome:()=>null}));
vi.mock("@/components/programme/ProgrammeViewSwitcher",()=>({default:()=>null}));
vi.mock("@/components/admin/mein-programm/PersonalProgrammeFilterBar",()=>({default:f.filter}));
vi.mock("@/components/admin/mein-programm/PersonalProgrammeListeView",()=>({default:f.list}));
vi.mock("next/link",()=>({default:()=>null}));
vi.mock("@/components/admin/kalender/PersonalKalenderMonthWorkspace",()=>({default:()=>null}));
vi.mock("@/lib/personal-agenda/calendar-range",()=>({
  parseMonthParam:()=>new Date(2026,11,1),formatMonthParam:(date:Date)=>String(date.getMonth()+1),
}));
vi.mock("@/components/admin/kalender/PersonalKalenderWorkspace",()=>({default:f.calendar}));
vi.mock("@/components/sce/activity-create/SceActivityCreateMenu",()=>({default:()=>null}));

function find<P>(node:ReactNode,component:unknown):P|undefined{
  for(const element of Children.toArray(node)){
    if(!isValidElement<{children?:ReactNode}>(element)) continue;
    if(element.type===component) return element.props as P;
    const result=find<P>(element.props.children,component);
    if(result)return result;
  }
}

function requiredProps<P>(node:ReactNode,component:unknown):P{
  const result=find<P>(node,component);
  if(!result)throw new Error("Expected fixture component");
  return result;
}
type CalendarProps=ComponentProps<typeof import("@/components/admin/kalender/PersonalKalenderWorkspace").default>;
type FilterProps=ComponentProps<typeof import("@/components/admin/mein-programm/PersonalProgrammeFilterBar").default>;
type ListProps=ComponentProps<typeof import("@/components/admin/mein-programm/PersonalProgrammeListeView").default>;
type ReplyProps=ComponentProps<typeof import("@/components/ui/calendar/InvitationReply").InvitationReply>;

const render=(query:Record<string,string>)=>Page({searchParams:Promise.resolve(query)});
const month={ansicht:"kalender",monat:"2026-12"};
beforeEach(()=>{
  vi.resetAllMocks();
  f.user.mockResolvedValue({user:{id:"member",effectiveUserId:"member",activeTenantId:"club"}});
  f.tenant.mockResolvedValue({id:"club",timezone:"Europe/Zurich",locale:"de-CH",name:"Club"});
  f.rights.mockResolvedValue({tenant:[P.TASKS_VIEW],platform:[]});
  f.teams.mockResolvedValue([{id:"t1",name:"U12"}]);
  f.programme.mockResolvedValue({supported:true,hasLinkedPerson:true,teamIds:["t1"],items:[{
    id:"training:1",sourceType:"TRAINING",title:"Termin",startsAt:new Date("2026-12-20T23:30:00Z"),
    typeLabel:"Training",deepLink:"/dashboard/training",programmeScopeTeamId:"t1",ariaLabel:"Test",
  }]});
  f.tasks.mockResolvedValue([{id:"own",status:"OPEN",title:"Test",dueAt:new Date("2026-12-21T13:00:00Z")}]);
  f.crest.mockResolvedValue("/crest.png");
  f.menu.mockResolvedValue({});
});
it("uses only the calendar range and scopes team choices to the current membership",async()=>{
  const tree=await render({...month,teams:"t1",quelle:"termine"});
  expect(f.programme).toHaveBeenCalledTimes(1);
  expect(f.programme).toHaveBeenCalledWith(expect.objectContaining({userId:"member",tenantId:"club",from:new Date("2026-11-30T00:00:00Z")}));
  expect(f.teams.mock.calls[0]![0].where).toEqual({tenantId:"club",id:{in:["t1"]}});
  expect(f.tasks).not.toHaveBeenCalled();
  expect(requiredProps<CalendarProps>(tree,f.calendar).itemsByDayKey["2026-12-21"][0].title).toBe("Termin");
  expect(requiredProps<FilterProps>(tree,f.filter).teamLabels).toEqual({t1:"U12"});
});
it("keeps tasks-only reads on the assignee query and skips sport and team queries",async()=>{
  const tree=await render({...month,teams:"other",typ:"MATCH",quelle:"aufgaben"});
  expect(f.programme).not.toHaveBeenCalled();
  expect(f.teams).not.toHaveBeenCalled();
  expect(f.tasks.mock.calls[0]![0].where).toMatchObject({tenantId:"club",assignees:{some:{tenantId:"club",userId:"member"}}});
  const items=requiredProps<CalendarProps>(tree,f.calendar).itemsByDayKey["2026-12-21"];
  expect(items).toHaveLength(1);
  expect(items[0].semanticType).toBe("TASK");
  expect(f.menu).not.toHaveBeenCalled();
});
it("never widens tasks to managed or tenant-wide deadlines",async()=>{
  f.rights.mockResolvedValue({tenant:["tasks.manage","tasks.view_all"],platform:[]});
  const tree=await render({...month,quelle:"aufgaben"});
  expect(f.tasks).not.toHaveBeenCalled();
  expect(f.programme).not.toHaveBeenCalled();
  expect(requiredProps<CalendarProps>(tree,f.calendar).supported).toBe(false);
});
it("keeps deadlines independent of team and activity filters",async()=>{
  const tree=await render({...month,typ:"MATCH",teams:"foreign"});
  const items=requiredProps<CalendarProps>(tree,f.calendar).itemsByDayKey["2026-12-21"];
  expect(items.map(item=>item.semanticType)).toEqual(["TASK"]);
  expect(items[0].deepLink).toContain("2026-12-21");
  expect(f.teams.mock.calls[0]![0].where.id.in).toEqual(["t1"]);
});
it("keeps list queries independent of the remembered calendar source",async()=>{
  const tree=await render({quelle:"aufgaben",teams:"t1"});
  expect(f.programme).toHaveBeenCalledTimes(1);
  expect(f.tasks).not.toHaveBeenCalled();
  expect(requiredProps<ListProps>(tree,f.list).items).toHaveLength(1);
  expect(find(tree,f.calendar)).toBeUndefined();
});
it("resolves the effective user once for the calendar, tasks and create menu",async()=>{
  f.user.mockResolvedValue({user:{id:"member",actorUserId:"operator",effectiveUserId:"member",activeTenantId:"club",isImpersonating:true}});
  f.rights.mockResolvedValue({tenant:[P.EVENTS_MANAGE,P.TASKS_VIEW],platform:[]});
  await render(month);
  expect(f.rights).toHaveBeenCalledWith("member","club");
  expect(f.crest).toHaveBeenCalledTimes(1);
  expect(f.menu).toHaveBeenCalledWith(expect.objectContaining({tenantId:"club",userId:"member",permissions:expect.objectContaining({training:false,match:true})}));
});
it.each([Page,Calendar])("rejects cross-tenant personal reads before lookup",async route=>{
  f.tenant.mockResolvedValue({id:"other"});
  await expect(route({})).rejects.toThrow("notFound");
  expect(f.programme).not.toHaveBeenCalled();
  expect(f.tasks).not.toHaveBeenCalled();
});
it("keeps the invitation guard and does not retrieve a calendar for a receipt",async()=>{
  f.user.mockResolvedValue({user:{id:"member",actorUserId:"operator",activeTenantId:"club",isImpersonating:true}});
  const tree=await render({antwort:"ja",einladung:"synthetic"});
  expect(requiredProps<ReplyProps>(tree,f.reply).view).toBeNull();
  expect(f.invitation).not.toHaveBeenCalled();
  expect(f.programme).not.toHaveBeenCalled();
});
it("retains the Termine-only source in a legacy redirect",async()=>{
  await expect(Calendar({searchParams:Promise.resolve({...month,quelle:"termine"})})).rejects.toThrow("monat=2026-12&quelle=termine");
  expect(f.tasks).not.toHaveBeenCalled();
});

it("retains the month, view and filters on the way out of an unavailable tasks-only calendar",async()=>{
  f.rights.mockResolvedValue({tenant:[],platform:[]});
  const tree=await render({...month,quelle:"aufgaben",typ:"MATCH",teams:"t1"});
  const {default:Workspace}=await vi.importActual<typeof import("@/components/admin/kalender/PersonalKalenderWorkspace")>(
    "@/components/admin/kalender/PersonalKalenderWorkspace",
  );
  const {default:Link}=await import("next/link");
  expect(find(tree,f.filter)).toBeUndefined();
  const recovery=requiredProps<{href:string}>(Workspace(requiredProps<CalendarProps>(tree,f.calendar)),Link);
  const params=new URL(recovery.href,"https://fixture.invalid").searchParams;
  expect(Object.fromEntries(params)).toEqual({...month,teams:"t1",typ:"MATCH"});
  expect(f.tasks).not.toHaveBeenCalled();
});
