import { NextRequest } from "next/server";
import {beforeEach,expect,it,vi} from "vitest";
import {GET,PATCH,DELETE} from "../route";

const mocks=vi.hoisted(()=>({auth:vi.fn(),source:vi.fn(),create:vi.fn(),pending:vi.fn(),availability:vi.fn()}));
vi.mock("@/lib/permissions/require-api-any-permission",()=>({requireApiAnyPermission:mocks.auth}));
vi.mock("@/lib/training/training-availability",()=>({MoveError:class extends Error{},trainingSource:mocks.source,trainingAvailability:mocks.availability,trainingSuggestions:vi.fn(async()=>({slots:[{date:"2031-12-18"}]}))}));
vi.mock("@/lib/db/prisma",()=>({prisma:{trainingMoveRequest:{findFirst:mocks.pending,create:mocks.create}}}));
vi.mock("@/lib/dashboard/read-model/invalidate-audience",()=>({notifyPersonalDashboardForTrainingSession:vi.fn()}));

const params={params:Promise.resolve({sessionId:"session"})};
const proposed={date:"2031-12-19",startsAt:"18:30",endsAt:"20:00",tenantId:"fake",requesterId:"fake",status:"APPROVED"};
function req(method:string,data?:unknown){
  return new NextRequest("http://localhost/api/training-sessions/session/reschedule",{method,body:JSON.stringify(data)});
}
beforeEach(()=>{
 vi.resetAllMocks();
 mocks.auth.mockResolvedValue({ok:true,session:{user:{id:"actor",activeTenantId:"club"}}});
 mocks.source.mockResolvedValue({id:"session",startAt:new Date("2031-12-16T17:30Z"),endAt:new Date("2031-12-16T19:00Z"),
  start:new Date("2031-12-17T17:30Z"),end:new Date("2031-12-17T19:00Z"),timezone:"Europe/Zurich",teamSeason:{displayName:"U14"}});
 mocks.availability.mockResolvedValue({busy:[],people:18,resources:["Platz 1"],after:0});
});
it.each(["PATCH","GET","DELETE"])("requires permission for %s",async method=>{
 mocks.auth.mockResolvedValue({ok:false,status:403,error:"Forbidden"});
 expect((await PATCH(req(method),params)).status).toBe(403);
 expect(mocks.source).not.toHaveBeenCalled();
});
it("uses only authenticated scope and requests a pending change",async()=>{
 expect((await PATCH(req("PATCH",proposed),params)).status).toBe(202);
 expect(mocks.source).toHaveBeenCalledWith("club","session");
 const data=mocks.create.mock.calls[0][0].data;
 expect(data).toMatchObject({tenantId:"club",requesterId:"actor",targetStart:new Date("2031-12-19T17:30Z")});
 expect(data.status).toBeUndefined();
});
it("requests a reset without granting it",async()=>{
 expect((await DELETE(req("DELETE"),params)).status).toBe(202);
 expect(mocks.create.mock.calls[0][0].data.targetStart).toEqual(new Date("2031-12-16T17:30Z"));
});
it.each([null,{}, {startsAt:"11:00"}, {...proposed,endsAt:"10:00"}, {...proposed,date:"2031-02-30"}])("rejects malformed input %j",async data=>{
 expect((await PATCH(req("PATCH",data),params)).status).toBeGreaterThanOrEqual(400);
 expect(mocks.create).not.toHaveBeenCalled();
});
it("prevents duplicate requests",async()=>{
 mocks.create.mockRejectedValue({code:"P2002"});
 expect((await PATCH(req("PATCH",proposed),params)).status).toBe(409);
});
it("offers alternatives without writing",async()=>{
 const result=await GET(req("GET"),params);
 expect((await result.json()).slots).toHaveLength(1);
 expect(mocks.create).not.toHaveBeenCalled();
});

it("returns the pending training time in club time without another proposal", async()=>{
 mocks.pending.mockResolvedValue({targetStart:new Date("2031-12-19T17:30Z"),targetEnd:new Date("2031-12-19T19:00Z")});
 const res=await GET(req("GET"),params);
 expect(mocks.pending).toHaveBeenCalledWith({where:{tenantId:"club",sessionId:"session",status:"PENDING"},select:{targetStart:true,targetEnd:true}});
 expect(res.headers.get("Cache-Control")).toContain("no-store");
 expect(await res.json()).toMatchObject({slots:[],timezone:"Europe/Zurich",pending:{date:"2031-12-19",startsAt:"18:30",endsAt:"20:00"}});
 expect(mocks.create).not.toHaveBeenCalled();
});
