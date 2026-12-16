import { NextRequest, NextResponse } from "next/server";
import { afterEach, expect, it, vi } from "vitest";
import { GET } from "@/app/api/club-development/initiatives/backlog/route";

const mocks = vi.hoisted(() => ({
  access: vi.fn(), list: vi.fn(), progress: vi.fn(), milestones: vi.fn(),
}));
vi.mock("@/lib/permissions/require-strategic-api-context", () => ({requireStrategicApiContext: mocks.access}));
vi.mock("../initiative-backlog", () => ({listInitiativeBacklog: mocks.list}));
vi.mock("../initiative-delivery-progress", () => ({loadInitiativeDeliveryProgressPercentByIds: mocks.progress}));
vi.mock("../initiative-workspace-summaries", () => ({loadNextOpenMilestoneByInitiativeIds: mocks.milestones}));
afterEach(() => vi.clearAllMocks());

const request = () => new NextRequest("https://example.invalid/api/club-development/initiatives/backlog?targetId=g1&search=kurs");
const actor = {tenantId: "club"};

it("stops before reading any rows on denied access", async () => {
  mocks.access.mockResolvedValue({ok:false, response:NextResponse.json({}, {status:403})});
  expect((await GET(request())).status).toBe(403);
  expect(mocks.list).not.toHaveBeenCalled();
});

it("skips both enrichment reads for an empty search", async () => {
  mocks.access.mockResolvedValue({ok:true,context:{actor}});
  mocks.list.mockResolvedValue([]);
  expect(await (await GET(request())).json()).toEqual({initiatives:[]});
  expect(mocks.progress).not.toHaveBeenCalled();
  expect(mocks.milestones).not.toHaveBeenCalled();
});

it("only enriches visible records and keeps internal access lists on the server", async () => {
  mocks.access.mockResolvedValue({ok:true,context:{actor}});
  mocks.list.mockResolvedValue([{id:"i1", title:"Kurs", backlogPriority:5, visibleUserRefs:["private"], createdByUserId:"private"}]);
  mocks.progress.mockResolvedValue(new Map([["i1",45]]));
  mocks.milestones.mockResolvedValue(new Map());
  const result = await (await GET(request())).json();
  expect(mocks.list).toHaveBeenCalledWith(actor,expect.objectContaining({targetId:"g1",search:"kurs"}));
  expect(mocks.progress).toHaveBeenCalledWith("club",["i1"]);
  expect(mocks.milestones).toHaveBeenCalledWith("club",["i1"]);
  expect(result.initiatives).toEqual([{id:"i1", title:"Kurs",backlogPriority:5,deliveryProgressPercent:45,nextMilestone:null}]);
});
