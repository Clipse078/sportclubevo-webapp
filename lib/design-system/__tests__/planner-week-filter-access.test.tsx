// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import PlannerWeekPageRoute from "@/app/(admin)/dashboard/planner/week/page";

// Render the real server route through the real any-permission gate. The
// request-scoped permission result, tenant, data and UI slots are synthetic.
const f=vi.hoisted(()=>({
  session:vi.fn(), permissions:vi.fn(), tenant:vi.fn(), read:vi.fn(), plans:vi.fn(),
  crest:vi.fn(), presets:vi.fn(), weekly:vi.fn(), materialize:vi.fn(),
}));
vi.mock("next/navigation",()=>({
  redirect:(path:string)=>{throw Error("redirect "+path)},
  notFound:()=>{throw Error("missing tenant")},
}));
vi.mock("@/lib/auth/get-request-auth-session",()=>({getRequestAuthSession:f.session}));
vi.mock("@/lib/permissions/request-effective-permissions",()=>({getRequestEffectivePermissions:f.permissions}));
vi.mock("@/lib/tenants/active-tenant",()=>({getActiveTenant:f.tenant}));
vi.mock("@/lib/training/date-range",()=>({
  TRAINING_DEFAULT_TIMEZONE:"Europe/Zurich",
  resolveTrainingWeekWindow:()=>({days:["2026-12-21"],param:"2026-12-21",from:new Date(0),to:new Date(1)}),
}));
vi.mock("@/lib/weekplanner/date",()=>({formatWeekRangeLabel:()=>"Woche 52"}));
vi.mock("@/lib/weekplanner/weekplanner-request-cache",()=>({getWeekplannerWeekCached:f.read}));
vi.mock("@/lib/wochenplan/plan-materialization",()=>({materializeLinkedWeekplannerPlan:f.materialize}));
vi.mock("@/lib/server/request-cache",()=>({
  getTenantDressingRoomOccupancyPresetsCached:f.presets,listWeekplannerPlansCached:f.weekly,
  listWochenplanPlansCached:f.plans,getTenantClubCrestUrlCached:f.crest,
}));
vi.mock("@/lib/planning-hub/planner-server-timing",()=>({isPlannerPerfTimingEnabled:()=>false}));
vi.mock("@/components/sce/activity-create/SceActivityCreateMenu",()=>({default:()=>null}));
vi.mock("@/components/admin/planning/PlanningActivitiesPageFrame",()=>({PlanningActivitiesPageFrame:()=>null,SceWorkspaceChrome:()=>null}));
vi.mock("@/components/admin/planner/PlannerWeekChromeBridge",()=>({default:()=>null}));
vi.mock("@/components/admin/planner/PlannerWeekDataSection",()=>({default:()=>null}));
vi.mock("@/components/admin/planning-hub/loading/PlanningHubLoadingShell",()=>({default:()=>null}));

beforeEach(()=>{
  vi.resetAllMocks();
  f.tenant.mockResolvedValue({id:"alpha",name:"Alpha"});
  f.session.mockResolvedValue({user:{id:"operator",effectiveUserId:"member",activeTenantId:"alpha",
    permissionKeys:[P.EVENTS_MANAGE,P.TRAININGS_MANAGE,P.PLANNING_ALLOCATIONS_MANAGE]}});
  f.permissions.mockResolvedValue({platform:[],tenant:[P.EVENTS_VIEW]});
  f.plans.mockResolvedValue([{id:"a",isDefault:true}]);
  f.weekly.mockResolvedValue([]);
  f.read.mockResolvedValue({days:[]});
});

const params={plan:"other-club-plan",team:"outside",q:"Test"};
const render=()=>PlannerWeekPageRoute({searchParams:Promise.resolve(params)});
function noData(){
  for(const query of [f.plans,f.weekly,f.crest,f.read,f.presets,f.materialize]) expect(query).not.toHaveBeenCalled();
}

it("redirects a signed-out visitor before reading any planner data",async()=>{
  f.session.mockResolvedValue(null);
  await expect(render()).rejects.toThrow("redirect /login");
  noData();
});
it("denies a previously privileged session with no current membership grants",async()=>{
  f.permissions.mockResolvedValue({platform:[],tenant:[]});
  await expect(render()).rejects.toThrow("redirect /dashboard");
  noData();
});
it.each([null,{id:"beta"}])("rejects missing or mismatched tenant context %j before reads",async tenant=>{
  f.tenant.mockResolvedValue(tenant);
  await expect(render()).rejects.toThrow("missing tenant");
  noData();
});
it.each([
  [P.EVENTS_VIEW,false,false,false,false,true],
  [P.TRAININGS_VIEW,false,false,false,true,false],
  [P.PLANNING_ALLOCATIONS_VIEW,false,false,false,false,false],
  [P.TRAININGS_MANAGE,true,false,false,true,false],
  [P.EVENTS_MANAGE,false,true,false,false,true],
  [P.PLANNING_ALLOCATIONS_MANAGE,false,false,true,false,false],
] as const)("follows the effective member’s live %s scope, never stale manager flags",async(key,training,event,allocation,viewTraining,viewEvent)=>{
  f.permissions.mockResolvedValue({platform:[],tenant:[key]});
  const frame=await render();
  const chrome=frame.props.children;
  const data=chrome.props.children.props.children;
  expect(chrome.props.canManagePlans).toBe(training||event||allocation);
  expect(data.props).toMatchObject({tenantId:"alpha",activePlan:null,canManageEvents:event,canManageTrainings:training,
    canManageAllocations:allocation,canViewTrainings:viewTraining,canViewEvents:viewEvent});
  expect(Boolean(frame.props.primaryAction)).toBe(training||event);
  if(training||event) expect(frame.props.primaryAction.props.children.props).toMatchObject({
    tenantId:"alpha",userId:"member",permissions:{training,match:event,tournament:event,veranstaltung:event},
  });
  expect(f.permissions).toHaveBeenCalled();
  expect(f.permissions.mock.calls.every(args=>args[0]==="member" && args[1]==="alpha")).toBe(true);
  expect(f.presets).toHaveBeenCalledTimes(training||event||allocation?1:0);
  for(const query of [f.plans,f.weekly,f.crest,f.read]){
    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0]![0]).toBe("alpha");
  }
  expect(f.read.mock.calls[0]!.at(-1)).toBeNull();
  expect(f.materialize).not.toHaveBeenCalled();
});
