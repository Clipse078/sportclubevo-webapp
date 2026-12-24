// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import Page from "@/app/(admin)/dashboard/planner/day/page";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import { PLANNING_ALLOCATIONS_MANAGE_PERMISSIONS as managers } from "@/lib/permissions/planning-allocation-permissions";

const f=vi.hoisted(()=>({
  auth:vi.fn(),tenant:vi.fn(),live:vi.fn(),plans:vi.fn(),allocations:vi.fn(),day:vi.fn(),facilities:vi.fn(),
}));
vi.mock("@/lib/auth/get-request-auth-session",()=>({getRequestAuthSession:f.auth}));
vi.mock("@/lib/permissions/request-effective-permissions",()=>({getRequestEffectivePermissions:f.live}));
vi.mock("@/lib/tenants/active-tenant",()=>({getActiveTenant:f.tenant}));
vi.mock("@/lib/weekplanner/plan-service",()=>({listWeekplannerPlans:f.plans,listWeekplannerPlanAllocations:f.allocations}));
vi.mock("@/lib/weekplanner/queries",()=>({getWeekplannerDay:f.day}));
vi.mock("@/lib/facilities/queries",()=>({getFacilitiesForTenant:f.facilities}));
vi.mock("@/components/admin/planner/DayPlannerPage",()=>({default:()=>null}));
vi.mock("@/components/ui/page",()=>({PageShell:()=>null}));
vi.mock("@/components/sce/workspace/SceWorkspaceChrome",()=>({SceWorkspaceChrome:()=>null}));
vi.mock("next/navigation",()=>({notFound:()=>{throw Error("notFound")},redirect:(href:string)=>{throw Error("redirect "+href)}}));

const user={id:"member",activeTenantId:"club",permissionKeys:[P.PLANNING_ALLOCATIONS_VIEW]};
const plan={tenantId:"club",weekId:"2026-12-28",id:"rain",name:"Rain",archivedAt:null};
const read=async(query:Record<string,string|string[]>)=>{
  const tree=await Page({searchParams:Promise.resolve(query)});
  return tree.props.children.props.children.props;
};
beforeEach(()=>{
  vi.resetAllMocks();
  f.auth.mockResolvedValue({user});
  f.tenant.mockResolvedValue({id:"club",timezone:"Europe/Zurich"});
  f.live.mockResolvedValue({tenant:[P.PLANNING_ALLOCATIONS_VIEW],platform:[]});
  f.plans.mockResolvedValue([plan]);
  f.day.mockResolvedValue({dayKey:"2027-01-01",items:[]});
  f.allocations.mockResolvedValue([]);
  f.facilities.mockResolvedValue([]);
});
it("excludes manager data after demotion, even on a selected plan",async()=>{
  f.auth.mockResolvedValue({user:{...user,permissionKeys:managers}});
  const data=await read({day:"2027-01-01",plan:"rain"});
  expect(f.plans).toHaveBeenCalledWith("club","2026-12-28");
  expect(f.day).toHaveBeenCalledWith("club",expect.objectContaining({date:"2027-01-01"}),"rain");
  expect(data.canManagePlans).toBe(false);
  expect(data.overrideEditing).toBeUndefined();
  expect(f.allocations).not.toHaveBeenCalled();
  expect(f.facilities).not.toHaveBeenCalled();
});
it.each([...managers])("uses effective current %s rights for alternative plans",async key=>{
  f.auth.mockResolvedValue({user:{...user,actorUserId:"operator",effectiveUserId:"member",isImpersonating:true}});
  f.live.mockResolvedValue({tenant:[key],platform:[]});
  const data=await read({day:"2027-01-01",plan:"rain"});
  expect(f.live).toHaveBeenCalledWith("member","club");
  expect(data.overrideEditing.planId).toBe("rain");
  expect(f.allocations).toHaveBeenCalledWith("club","rain");
  expect(f.facilities).toHaveBeenCalledWith("club");
});
it("keeps missing plan links read only and explains the Standardplan fallback",async()=>{
  f.live.mockResolvedValue({tenant:[P.EVENTS_MANAGE],platform:[]});
  const data=await read({day:"2027-01-01",plan:"other"});
  expect(data.activePlanId).toBeNull();
  expect(data.planUnavailable).toBe(true);
  expect(f.day).toHaveBeenCalledWith("club",expect.anything(),undefined);
  expect(f.facilities).not.toHaveBeenCalled();
});
it("ignores ambiguous plan selection and uses the first date",async()=>{
  const data=await read({day:["2027-01-01","2026-12-10"],plan:["rain","foreign"]});
  expect(data.dayParam).toBe("2027-01-01");
  expect(data.activePlanId).toBeNull();
  expect(data.planUnavailable).toBe(true);
  expect(f.allocations).not.toHaveBeenCalled();
});
it("no role or matching tenant means no schedule load",async()=>{
  f.tenant.mockResolvedValue({id:"different"});
  await expect(read({})).rejects.toThrow("notFound");
  f.live.mockResolvedValue({tenant:[],platform:[]});
  await expect(read({})).rejects.toThrow("redirect /dashboard");
  expect(f.plans).not.toHaveBeenCalled();
  expect(f.day).not.toHaveBeenCalled();
});
it.each([["2026-03-29",23],["2026-10-25",25]] as const)("retains the tenant DST day %s",async(day,hours)=>{
  const data=await read({day});
  const window=f.day.mock.calls[0]![1];
  expect(window.to.getTime()+1-window.from.getTime()).toBe(hours*3600000);
  expect(data.activePlanId).toBeNull();
  expect(f.facilities).not.toHaveBeenCalled();
});
