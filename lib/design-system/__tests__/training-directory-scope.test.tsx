// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { Children, isValidElement, type ComponentProps, type ReactNode } from "react";
import type TrainingManagementWorkspace from "@/components/admin/training/TrainingManagementWorkspace";
import type { SceActivityCreateMenuProps } from "@/components/sce/activity-create/SceActivityCreateMenu";
import TrainingCenterPage from "@/app/(admin)/dashboard/training/page";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import type { TrainingSeriesDto } from "@/lib/training/types";

const f = vi.hoisted(() => ({
  auth:vi.fn(), tenant:vi.fn(), live:vi.fn(), drafts:vi.fn(), series:vi.fn(), menu:vi.fn(),
  teams:vi.fn(), display:vi.fn(), allocations:vi.fn(), projected:vi.fn(),
}));

vi.mock("@/lib/auth/get-request-auth-session",()=>({getRequestAuthSession:f.auth}));
vi.mock("@/lib/permissions/request-effective-permissions",()=>({getRequestEffectivePermissions:f.live}));
vi.mock("@/lib/tenants/active-tenant",()=>({getActiveTenant:f.tenant}));
vi.mock("@/lib/training/training-service",()=>({listTrainingSeries:f.series}));
vi.mock("@/lib/training/management-data",()=>({
  listTeamSeasonDisplayNamesForManagement:f.display,listTeamSeasonFilterOptions:f.teams,
}));
vi.mock("@/lib/training/training-allocation-service",()=>({listAllocationsGroupedBySeries:f.allocations}));
vi.mock("@/lib/server/request-cache",()=>({getTenantClubCrestUrlCached:async()=>"/club.png"}));
vi.mock("@/lib/planning-hub/admin-server-timing",()=>({isScePerfTimingEnabled:()=>false}));
vi.mock("@/lib/planning-hub/training-planungsraster-redirect",()=>({buildWochenplanerResourcesHrefFromLegacyTrainingParams:()=>"/legacy"}));
vi.mock("@/lib/training/composer/list-composer-drafts-for-management-view",()=>({listTrainingComposerDraftsForManagementView:f.drafts}));
vi.mock("@/lib/sce/activity-create/build-activity-create-menu-props.server",()=>({buildSceActivityCreateMenuProps:f.menu}));
vi.mock("@/lib/sporting-activity-presentation/management-adapters",async importOriginal=>{
  const real=await importOriginal<typeof import("@/lib/sporting-activity-presentation/management-adapters")>();
  return { attachTrainingManagementActivityPresentations(...args:Parameters<typeof real.attachTrainingManagementActivityPresentations>){
    f.projected(args[0].length);
    return real.attachTrainingManagementActivityPresentations(...args);
  }};
});
vi.mock("next/navigation",()=>({notFound:()=>{throw Error("notFound")},redirect:(path:string)=>{throw Error("redirect "+path)}}));
vi.mock("next/link",()=>({default:()=>null}));
vi.mock("@/components/icons/domain-sce-icon-components",()=>({ArchiveSceIcon:()=>null}));
vi.mock("@/components/admin/planning/PlanningActivitiesPageFrame",()=>({PlanningActivitiesPageFrame:()=>null}));
vi.mock("@/components/admin/training/TrainingMoves",()=>({TrainingMoveQueue:()=>null}));
vi.mock("@/components/admin/training/TrainingManagementWorkspace",()=>({default:()=>null}));
vi.mock("@/components/sce/activity-create/SceActivityCreateMenu",()=>({default:()=>null}));

const SERIES: TrainingSeriesDto = {
  id: "series-1",
  tenantId: "tenant-1",
  teamSeasonId: "ts-1",
  title: "Junioren F2",
  description: null,
  status: "ACTIVE",
  startsAt: "17:00",
  endsAt: "18:30",
  timezone: "Europe/Zurich",
  weekdays: ["MONDAY", "WEDNESDAY"],
  weekdaySchedules: [
    { weekday: "MONDAY", startsAt: "17:00", endsAt: "18:30" },
    { weekday: "WEDNESDAY", startsAt: "17:00", endsAt: "18:30" },
  ],
  validFrom: null,
  validUntil: null,
  archivedAt: null,
  sessionCount: 12,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  planningStage: "APPROVED",
  planningSubmittedAt: null,
  planningSubmittedById: null,
  planningValidatedAt: null,
  planningValidatedById: null,
  createdByUserId: null,
  participationResponseDueDaysBefore: null, participationResponseDueLocalTime: null,
  participationReminder1PresetKey: null, participationReminder2PresetKey: null,
};


const live=(...tenant:string[])=>f.live.mockResolvedValue({platform:[],tenant});
beforeEach(()=>{
  vi.resetAllMocks();
  f.auth.mockResolvedValue({user:{id:"operator",activeTenantId:"club",effectiveUserId:"reader",
    permissionKeys:[P.TRAININGS_MANAGE,P.TRAININGS_DELETE,P.EVENTS_MANAGE,P.PLANNING_ALLOCATIONS_MANAGE]}});
  live(P.TRAININGS_VIEW);
  f.tenant.mockResolvedValue({id:"club",name:"Club",timezone:"Europe/Zurich",locale:"de-CH"});
  f.series.mockResolvedValue(Array.from({length:32},(_,i)=>({
    ...SERIES,tenantId:"club",id:"s"+i,teamSeasonId:"ts-"+i,
    status:i===31?"ARCHIVED":i===30?"INACTIVE":"ACTIVE",
  })));
  f.allocations.mockResolvedValue(new Map());
  f.display.mockResolvedValue(new Map());
  f.teams.mockResolvedValue(Array.from({length:32},(_,i)=>({id:"ts-"+i,label:"Team "+i})));
  f.menu.mockResolvedValue({});
  f.drafts.mockResolvedValue([{id:"private-draft"}]);
});
function workspaceProps(child: ReactNode) {
  if (!isValidElement<ComponentProps<typeof TrainingManagementWorkspace>>(child)) throw Error("Missing workspace");
  return child.props;
}
async function render(params:Record<string,string>={}){
  const page=await TrainingCenterPage({searchParams:Promise.resolve(params)});
  const children=Children.toArray(page.props.children);
  return {workspace:workspaceProps(children.at(-1)),queue:children.length>1,header:page.props.primaryAction};
}
it("keeps the existing viewer creation link without operator drafts, move queue or deletion",async()=>{
  const {workspace,queue,header}=await render();
  expect(f.live).toHaveBeenCalledWith("reader","club");
  expect(f.series).toHaveBeenCalledWith("club",{includeArchived:true});
  expect(f.drafts).not.toHaveBeenCalled();
  expect(f.menu).not.toHaveBeenCalled();
  expect(workspace).toMatchObject({canCreate:true,canDelete:false,canManage:false,composerDrafts:[]});
  expect(queue).toBe(false);
  if (!isValidElement<SceActivityCreateMenuProps>(workspace.createTrigger)) throw Error("Missing viewer menu");
  expect(Children.toArray(header.props.children)).toContainEqual(
    expect.objectContaining({type:workspace.createTrigger.type,props:workspace.createTrigger.props}),
  );
  expect(workspace.createTrigger.props.permissions).toEqual({
    training:true, match:false, tournament:false, veranstaltung:false,
  });
  expect(workspace.createTrigger.props.trainingComposer).toBeUndefined();
});
it("uses the current manager and event scope for the composer even with an empty token",async()=>{
  f.auth.mockResolvedValue({user:{id:"user",activeTenantId:"club",permissionKeys:[]}});
  live(P.TRAININGS_MANAGE);
  const {workspace,queue}=await render();
  expect(workspace.canManage).toBe(true);
  expect(queue).toBe(true);
  expect(f.drafts).toHaveBeenCalledWith("club");
  expect(f.menu).toHaveBeenCalledWith(expect.objectContaining({
    userId:"user",tenantId:"club",permissions:{training:true,match:false,tournament:false,veranstaltung:false},
  }));
});
it("keeps independent allocation and deletion rights",async()=>{
  live(P.TRAININGS_DELETE,P.PLANNING_ALLOCATIONS_MANAGE);
  const {workspace,queue}=await render();
  expect(queue).toBe(true);
  expect(workspace).toMatchObject({canManage:false,canDelete:true,canCreate:false});
  expect(workspace.createTrigger).toBeUndefined();
  expect(f.drafts).not.toHaveBeenCalled();
});
it("rejects a tenant mismatch before reading operational data",async()=>{
  f.tenant.mockResolvedValue({id:"other"});
  await expect(render()).rejects.toThrow("notFound");
  expect(f.series).not.toHaveBeenCalled();
  expect(f.allocations).not.toHaveBeenCalled();
});
it("requires current training access",async()=>{
  live(P.EVENTS_MANAGE);
  await expect(render()).rejects.toThrow("redirect");
  expect(f.series).not.toHaveBeenCalled();
});
it("projects only visible teams, without changing grouping, sort, counts or branding",async()=>{
  const {workspace}=await render({page:"3"});
  expect(workspace.pagination).toMatchObject({page:3,pageCount:4,totalCount:31,rangeStart:21,rangeEnd:30});
  expect(workspace.seriesRows).toHaveLength(10);
  expect(workspace.seriesRows[0].sceTrainingPresentation?.tenantClub).toBeTruthy();
  expect(f.projected).toHaveBeenCalledExactlyOnceWith(10);
  expect(workspace.kpis).toEqual({active:30,inactive:1,archived:1,total:32});
});
it("shows archived teams in deep links, even without the archive flag",async()=>{
  const {workspace}=await render({seriesStatus:"archived",seriesSort:"WEEKDAY"});
  expect(workspace.filters).toMatchObject({archived:true,seriesStatus:"ARCHIVED"});
  expect(workspace.seriesRows.map(row=>row.status)).toEqual(["ARCHIVED"]);
  expect(workspace.resetFiltersHref).toBe("/dashboard/training?seriesSort=WEEKDAY");
});
it("keeps a missing team scoped to zero results and retains sort through reset",async()=>{
  const {workspace}=await render({seriesTeam:"missing",seriesSort:"WEEKDAY",seriesStatus:"junk"});
  expect(workspace.pagination.totalCount).toBe(0);
  expect(workspace.filters.seriesStatus).toBeUndefined();
  expect(workspace.resetFiltersHref).toBe("/dashboard/training?seriesSort=WEEKDAY");
});
it("preserves search, team and sort on archive toggle and drops page",async()=>{
  const {workspace}=await render({seriesSearch:"F2",seriesTeam:"ts-2",page:"4",seriesSort:"WEEKDAY"});
  expect(workspace.archiveToggleHref).toBe("/dashboard/training?archived=1&seriesSearch=F2&seriesTeam=ts-2&seriesSort=WEEKDAY");
});

it("does not serialize the whole query once per team",async()=>{
  const {workspace}=await render({seriesSearch:"X".repeat(400),seriesSort:"WEEKDAY"});
  expect(Object.keys(workspace.teamHrefByValue)).toEqual([""]);
  expect(workspace.teamHrefByValue[""]).toContain("seriesSort=WEEKDAY");
});
it("keeps the first team and status when query keys repeat",async()=>{
  const result=await TrainingCenterPage({searchParams:Promise.resolve({seriesTeam:["ts-30","ts-1"],seriesStatus:["inactive","ACTIVE"]})});
  const workspace=workspaceProps(Children.toArray(result.props.children).at(-1));
  expect(workspace.filters).toMatchObject({seriesTeam:"ts-30",seriesStatus:"INACTIVE"});
  expect(workspace.seriesRows.map(row=>row.teamSeasonId)).toEqual(["ts-30"]);
});
