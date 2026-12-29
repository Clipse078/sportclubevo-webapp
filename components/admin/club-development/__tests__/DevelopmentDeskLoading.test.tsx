import { beforeEach, expect, it, vi } from "vitest";
import ClubEntwicklungPage from "@/app/(admin)/vereinsleitung/club-entwicklung/page";

const reads = vi.hoisted(() => ({
  taskContext: vi.fn(async () => ({ tenantId: "qa" })),
  options: vi.fn(async () => []),
  actor: vi.fn(async () => ({ permissionKeys: ["targets.view", "initiatives.view"] })),
  timezone: vi.fn(async () => null),
  goals: vi.fn(async () => ({targets:[]})),
  phases: vi.fn(async () => []),
  dashboard: vi.fn(),
  overviewRenderer: vi.fn(() => "div"),
  backlog: vi.fn(),
  groups: vi.fn(async () => []),
  strategies: vi.fn(async () => []),
  orders: vi.fn(async () => []),
  strategyState: vi.fn(async () => []),
  views: vi.fn(() => ["ziele", "strategien", "aufgaben", "uebersicht", "umsetzungsplanung"]),
}));
vi.mock("@/lib/auth/get-request-auth-session",()=>({getRequestAuthSession:async()=>({user:{activeTenantId:"qa",id:"a"}})}));
vi.mock("@/lib/visibility/get-actor-context",()=>({getActorContext: reads.actor}));
vi.mock("@/lib/club-development/vereinsentwicklung-connected-workspace",()=>({filterVisibleConnectedViews:reads.views,buildUebersichtHref:()=>"/"}));
vi.mock("@/lib/club-development/vereinsentwicklung-workspace-org-filter",()=>({parseOrgEinheitQuery:vi.fn(),resolveVereinsentwicklungOrgEinheitFilter:vi.fn()}));
vi.mock("@/lib/club-development/sprints/queries",()=>({hasSprintManagePermission:()=>true,listPlanningPhases:reads.phases}));
vi.mock("@/lib/club-development/sprints/planned-sprint-rank",()=>({}));
vi.mock("@/lib/club-development/strategy-overview",()=>({loadStrategyOverview:reads.goals}));
vi.mock("@/lib/club-development/club-strategy-service",()=>({listGoalStrategies:reads.groups,listClubStrategies:reads.strategies,loadClubStrategyAuthoring:async()=>null}));
vi.mock("@/lib/club-development/vorhaben-workspace",()=>({loadVorhabenWorkspace:reads.backlog}));
vi.mock("@/lib/club-development/vereinsentwicklung-leadership-dashboard",()=>({loadVereinsentwicklungLeadershipDashboard:reads.dashboard}));
vi.mock("@/lib/db/prisma",()=>({prisma:{tenant:{findUnique:reads.timezone}, $queryRaw:reads.orders, clubStrategy:{findMany:reads.strategyState}, task:{findMany:vi.fn(async()=>[])}}}));
vi.mock("@/lib/meetings/queries",()=>({}));
vi.mock("@/lib/targets/queries",()=>({}));
vi.mock("@/lib/tasks/server-context",()=>({ buildTaskServiceContextForActor: reads.taskContext }));
vi.mock("@/lib/tasks/task-org-options",()=>({ loadTaskOrgUnitMutationOptions: reads.options }));
vi.mock("@/lib/linking/queries",()=>({getMeetingLinkOptions:async()=>[],getMeetingDecisionLinkOptions:async()=>[]}));
vi.mock("@/components/ui/page",()=>({PageShell:"div"}));
vi.mock("@/components/ui/patterns/ListPagePattern",()=>({ListPagePattern:"div"}));
vi.mock("@/components/admin/club-development/ClubDevelopmentOverview",()=>({get default() { return reads.overviewRenderer(); }}));
vi.mock("@/components/admin/club-development/StrategieUndZieleWorkspaceClient",()=>({default:"div"}));
vi.mock("@/components/admin/club-development/VereinsentwicklungWorkspaceToolbar",()=>({default:"div"}));
vi.mock("@/components/admin/club-development/DevelopmentPanels",()=>({Planning:"div",Tasks:"div",Priorities:"div"}));

beforeEach(()=>{vi.clearAllMocks()});
vi.mock("@/lib/club-development/target-connected-tasks",()=>({loadVisibleTaskRows:vi.fn(async()=>[])}));
vi.mock("@/lib/permissions/services/effective-permission-resolver",()=>({
  createEffectivePermissionResolver:()=>({hasTenantDeletionAuthority:async()=>false})
}));
const page=(query:Record<string,string>={})=>ClubEntwicklungPage({searchParams:Promise.resolve(query)});
const base="/vereinsleitung/club-entwicklung";
it.each(["ziele","strategie","uebersicht","vorhaben","aufgaben","umsetzungsphasen"])(
  "canonicalises %s before any workspace data read",async ansicht=>{
    await expect(page({ansicht,orgEinheit:"unauthorised",bereiche:"aufgaben",initiativeId:"old"}))
      .rejects.toMatchObject({digest:expect.stringContaining(";"+base+";")});
    for(const read of [reads.goals,reads.dashboard,reads.phases,reads.backlog,reads.strategies,reads.orders,reads.timezone,reads.options])
      expect(read).not.toHaveBeenCalled();
});
it.each(["bereiche","initiativeId","ansicht"])("preserves encoded detail selection from %s links",async key=>{
  await expect(page({[key]:"legacy",strategyId:"s&1",targetId:"g",fokus:"t",returnTo:"https://example.invalid"}))
    .rejects.toMatchObject({digest:expect.stringContaining(";"+base+"?strategyId=s%261&targetId=g&fokus=t;")});
  expect(reads.goals).not.toHaveBeenCalled();
});
it("rejects unauthorised users before reading goals or task data",async()=>{
  reads.views.mockReturnValueOnce([]);
  await page({strategyId:"secret"});
  for(const read of [reads.goals,reads.strategies,reads.orders,reads.options,reads.timezone])
    expect(read).not.toHaveBeenCalled();
});
it.each([
  ["targets.view"], ["targets.view","tasks.view"], ["targets.view","tasks.manage"], ["targets.view","targets.manage"],
])("loads only the consolidated tree and authorised options for %s and %s",async (...permissionKeys:string[])=>{
  reads.actor.mockResolvedValueOnce({permissionKeys});
  await page();
  expect(reads.goals).toHaveBeenCalledWith({permissionKeys},undefined,{
    includeStrategyMetadata:false,includeTicketIndex:permissionKeys.some(k=>k.startsWith("tasks.")),
  });
  expect(reads.strategies).toHaveBeenCalledOnce();
  expect(reads.orders).toHaveBeenCalledOnce();
  expect(reads.timezone).toHaveBeenCalledOnce();
  for(const read of [reads.overviewRenderer,reads.dashboard,reads.phases,reads.backlog])
    expect(read).not.toHaveBeenCalled();
  if(permissionKeys.includes("targets.manage")){
    expect(reads.taskContext).toHaveBeenCalledWith("a","qa",{includeReferenceCode:false});
    expect(reads.options).toHaveBeenCalledWith({tenantId:"qa"});
  }else{
    expect(reads.options).not.toHaveBeenCalled();
    expect(reads.taskContext).not.toHaveBeenCalled();
  }
});
