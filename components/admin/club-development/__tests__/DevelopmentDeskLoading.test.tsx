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
vi.mock("@/lib/db/prisma",()=>({prisma:{tenant:{findUnique:reads.timezone}, $queryRaw:reads.orders, clubStrategy:{findMany:reads.strategyState}}}));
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
it.each([
  ["ziele","",1,0],
  ["umsetzungsphasen","",0,1],
  ["umsetzungsphasen","ziele",1,1],
  ["","",1,0],
] as const)("scopes first load to %s plus %s", async(ansicht,bereiche,goals,phases)=>{
  await ClubEntwicklungPage({searchParams:Promise.resolve({ansicht,bereiche})});
  expect(reads.goals).toHaveBeenCalledTimes(goals);
  expect(reads.overviewRenderer).not.toHaveBeenCalled();
  const tree = ansicht !== "umsetzungsphasen";
  expect(reads.groups).toHaveBeenCalledTimes(tree ? 0 : goals);
  expect(reads.strategies).toHaveBeenCalledTimes(tree ? 1 : 0);
  expect(reads.phases).toHaveBeenCalledTimes(phases);
  expect(reads.timezone).toHaveBeenCalledTimes(tree ? 1 : 0);
  expect(reads.orders).toHaveBeenCalledTimes(tree ? 1 : 0);
  expect(reads.dashboard).not.toHaveBeenCalled();
  expect(reads.backlog).not.toHaveBeenCalled();
});
it("cannot open or retain inaccessible sections through query parameters",async()=>{
  reads.views.mockReturnValueOnce(["ziele"]);
  await ClubEntwicklungPage({searchParams:Promise.resolve({ansicht:"umsetzungsphasen",bereiche:"aufgaben,uebersicht,umsetzungsphasen"})});
  expect(reads.goals).toHaveBeenCalledOnce();
  expect(reads.phases).not.toHaveBeenCalled();
  expect(reads.dashboard).not.toHaveBeenCalled();
  expect(reads.backlog).not.toHaveBeenCalled();
});

it.each([
  ["", "", 1],
  ["", "ziele", 1],
  ["strategy-1", "", 1],
] as const)("limits strategy targets for selection '%s' and retained '%s'", async (strategyId, bereiche, count) => {
  await ClubEntwicklungPage({searchParams:Promise.resolve({ansicht:"strategie", strategyId, bereiche})});
  expect(reads.timezone).toHaveBeenCalledOnce();
  expect(reads.strategies).toHaveBeenCalledOnce();
  expect(reads.groups).not.toHaveBeenCalled();
  expect(reads.strategies).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({skipDelivery:false}));
  expect(reads.goals).toHaveBeenCalledTimes(count);
});

it("keeps goal labels for a filtered backlog without loading strategy dates", async () => {
  reads.backlog.mockResolvedValueOnce({canViewInitiatives:true});
  await ClubEntwicklungPage({searchParams:Promise.resolve({ansicht:"vorhaben",targetId:"goal-1"})});
  expect(reads.backlog).toHaveBeenCalledOnce();
  expect(reads.goals).toHaveBeenCalledOnce();
  expect(reads.timezone).not.toHaveBeenCalled();
});

it("keeps strategy progress when switching back to Ziele with a retained strategy", async () => {
  await ClubEntwicklungPage({searchParams:Promise.resolve({ansicht:"ziele", bereiche:"strategie"})});
  expect(reads.goals).toHaveBeenCalledOnce();
  expect(reads.groups).not.toHaveBeenCalled();
  expect(reads.strategies).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({skipDelivery:false}));
});

it("loads scoped strategy options without a redundant tenant reference lookup", async () => {
  reads.actor.mockResolvedValueOnce({ permissionKeys: ["targets.view", "targets.manage"] });
  await ClubEntwicklungPage({searchParams: Promise.resolve({ansicht: "strategie"})});
  expect(reads.taskContext).toHaveBeenCalledWith("a", "qa", { includeReferenceCode: false });
  expect(reads.options).toHaveBeenCalledWith({ tenantId: "qa" });
  expect(reads.timezone).toHaveBeenCalledOnce();
});

it("does not load strategy mutation options for viewers", async () => {
  await ClubEntwicklungPage({searchParams: Promise.resolve({ansicht: "strategie"})});
  expect(reads.taskContext).not.toHaveBeenCalled();
  expect(reads.options).not.toHaveBeenCalled();
});

it("opens the explicitly requested overview instead of intercepting it with the default tree", async () => {
  reads.dashboard.mockResolvedValueOnce({ actionRows: [] });
  await ClubEntwicklungPage({searchParams: Promise.resolve({ ansicht: "uebersicht" })});
  expect(reads.dashboard).toHaveBeenCalledOnce();
  expect(reads.overviewRenderer).toHaveBeenCalled();
  expect(reads.goals).not.toHaveBeenCalled();
  expect(reads.strategies).not.toHaveBeenCalled();
  expect(reads.orders).not.toHaveBeenCalled();
  expect(reads.phases).not.toHaveBeenCalled();
});

it("loads only the consolidated tree when returning directly to goals, without eagerly loading the prior overview", async () => {
  await ClubEntwicklungPage({searchParams: Promise.resolve({ ansicht: "ziele", bereiche: "uebersicht" })});
  expect(reads.dashboard).not.toHaveBeenCalled();
  expect(reads.overviewRenderer).not.toHaveBeenCalled();
  expect(reads.goals).toHaveBeenCalledOnce();
  expect(reads.orders).toHaveBeenCalledOnce();
  expect(reads.phases).not.toHaveBeenCalled();
});
