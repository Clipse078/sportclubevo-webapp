import { beforeEach, expect, it, vi } from "vitest";
import { GET } from "../route";

const h = vi.hoisted(() => ({
  tenant:vi.fn(), auth: vi.fn(), actor: vi.fn(), guard: vi.fn(), tasks: vi.fn(), snapshot: vi.fn(),
}));
vi.mock("@/lib/db/prisma",()=>({prisma:{tenant:{findUnique:h.tenant}}}));
vi.mock("@/auth",()=>({auth:h.auth}));
vi.mock("@/lib/visibility/get-actor-context",()=>({getActorContext:h.actor}));
vi.mock("@/lib/visibility/visibility-guards",()=>({requireMeetingAccess:h.guard}));
vi.mock("@/lib/tasks/server-context",()=>({buildTaskServiceContextForActor:h.tasks}));
vi.mock("@/lib/meetings/load-meeting-pendenzen",()=>({loadMeetingPendenzenSnapshot:h.snapshot}));

const meeting={id:"meeting",title:"Test",slug:"test",meetingDate:new Date()};
const read=()=>GET(new Request("https://example.invalid"),{params:Promise.resolve({id:meeting.id})});
beforeEach(()=>{
 vi.resetAllMocks();
 h.tenant.mockResolvedValue({timezone:"Europe/London"});
 h.auth.mockResolvedValue({user:{id:"actor",activeTenantId:"club"}});
 h.actor.mockResolvedValue({tenantId:"club",permissionKeys:["meetings.view"]});
 h.guard.mockResolvedValue({ok:true,entity:{...meeting,visibleUserRefs:["internal"]}});
 h.snapshot.mockResolvedValue({items:[],openCount:0,overdueCount:0});
});

it.each([403,404])("returns the meeting guard response before any dependent reads (%i)",async status=>{
 const response=new Response(null,{status});
 h.guard.mockResolvedValue({ok:false,response});
 expect(await read()).toBe(response);
 expect(h.guard).toHaveBeenCalledWith({id:meeting.id,actor:expect.objectContaining({tenantId:"club"}),access:"read"});
 expect(h.tasks).not.toHaveBeenCalled();
 expect(h.tenant).not.toHaveBeenCalled();
 expect(h.snapshot).not.toHaveBeenCalled();
});
it("skips task context for a meeting-only reader",async()=>{
 expect((await read()).status).toBe(200);
 expect(h.tasks).not.toHaveBeenCalled();
 expect(h.snapshot).toHaveBeenCalledWith({meeting,timeZone:"Europe/London",taskCtx:null});
});
it("loads tasks only in the authorized actor scope",async()=>{
 h.actor.mockResolvedValue({tenantId:"club",permissionKeys:["meetings.view","tasks.view"]});
 h.tasks.mockResolvedValue({tenantId:"club",userId:"actor"});
 expect((await read()).status).toBe(200);
 expect(h.tasks).toHaveBeenCalledWith("actor","club");
 expect(h.snapshot).toHaveBeenCalledWith({meeting,timeZone:"Europe/London",taskCtx:{tenantId:"club",userId:"actor"}});
});
