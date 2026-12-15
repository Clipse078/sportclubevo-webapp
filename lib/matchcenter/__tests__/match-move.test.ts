import { beforeEach, describe, expect, it, vi } from "vitest";
import { decideMove, requestMatchMove } from "@/lib/training/training-move-requests";
import type { MatchSource } from "../match-move-source";

const {read,check,create,write,decision,find,count,role,notify}=vi.hoisted(()=>({
  read:vi.fn(),check:vi.fn(),create:vi.fn(),write:vi.fn(),decision:vi.fn(),
  find:vi.fn(),count:vi.fn(),role:vi.fn(),notify:vi.fn(),
}));
vi.mock("../match-move-source",()=>({matchSource:read}));
vi.mock("@/lib/training/training-availability",()=>({MoveError:class extends Error{},trainingAvailability:check}));
vi.mock("@/lib/dashboard/read-model/invalidate-audience",()=>({notifyPersonalDashboardForSportingEvent:notify}));
vi.mock("@/lib/db/prisma",()=>{
  const tx={trainingMoveRequest:{findFirst:find,create,count,updateMany:decision},event:{updateMany:write},
    userRole:{findFirst:role},$queryRaw:vi.fn()};
  return {prisma:{...tx,$transaction:(fn:(db:typeof tx)=>unknown)=>fn(tx)}};
});
const start=new Date("2033-01-14T14:00:00Z"),end=new Date(+start+5400000);
const next=new Date(+start+86400000),finish=new Date(+end+86400000);
const source={id:"m",start,end,timezone:"Europe/Zurich",updatedAt:start,teamSeason:{displayName:"U17"},
  match:{id:"m",title:"Final",startAt:start,endAt:end,updatedAt:start,meetingTime:new Date(+start-3600000)}} as MatchSource;
const row={id:"r",sessionId:"match:m",tenantId:"c",requesterId:"coach",status:"PENDING",sessionVersion:start,
  originalStart:start,originalEnd:end,targetStart:next,targetEnd:finish,timezone:source.timezone,summary:"Spiel · Final · U17 · A"};
const free={busy:[],resources:["A"],after:0};
const approve=()=>decideMove("c","coordinator","r","APPROVED");

describe("Match reservations",()=>{
  beforeEach(()=>{
    vi.resetAllMocks();
    read.mockResolvedValue(source);
    check.mockResolvedValue(free);
    find.mockResolvedValue(row);
    write.mockResolvedValue({count:1});
    decision.mockResolvedValue({count:1});
    role.mockResolvedValue({id:"role"});
    count.mockResolvedValue(0);
  });
  it("keeps the booking until approval, then moves the meeting point with kickoff",async()=>{
    await requestMatchMove("c","coach",source,next,finish);
    expect(create).toHaveBeenCalledWith({data:expect.objectContaining({sessionId:"match:m",tenantId:"c",requesterId:"coach"})});
    expect(write).not.toHaveBeenCalled();
    await approve();
    expect(read).toHaveBeenCalledWith("c","m","coach");
    expect(write).toHaveBeenCalledWith({where:expect.objectContaining({tenantId:"c",id:"m",type:"MATCH",source:"MANUAL",updatedAt:start}),
      data:expect.objectContaining({startAt:next,endAt:finish,meetingTime:new Date(+next-3600000)})});
    expect(notify).toHaveBeenCalledWith("c","m");
  });
  it.each(["REJECTED","WITHDRAWN"])("leaves the fixture intact on %s", async status=>{
    await decideMove("c",status==="REJECTED"?"coordinator":"coach","r",status);
    expect(write).not.toHaveBeenCalled();
    expect(decision).toHaveBeenCalledOnce();
  });
  it("blocks changed duration, self approval, stale source and revoked role",async()=>{
    await expect(requestMatchMove("c","coach",source,next,new Date(+finish+60000))).rejects.toThrow();
    await expect(decideMove("c","coach","r","APPROVED")).rejects.toThrow();
    read.mockResolvedValueOnce({...source,updatedAt:end});
    await expect(approve()).rejects.toThrow();
    role.mockResolvedValueOnce({id:"role"}).mockResolvedValueOnce(null);
    await expect(approve()).rejects.toThrow();
    expect(write).not.toHaveBeenCalled();
  });
  it.each(["pitch","room","team","people"])("rechecks %s at approval",async reason=>{
    check.mockResolvedValue({...free,busy:[{reason,start:+next,end:+finish}]});
    await expect(approve()).rejects.toThrow(/belegt/);
    expect(decision).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });
  it("guards concurrent approvals and late changes",async()=>{
    count.mockResolvedValueOnce(0).mockResolvedValueOnce(1);
    await expect(approve()).rejects.toThrow();
    expect(write).not.toHaveBeenCalled();
    write.mockResolvedValueOnce({count:0});
    await expect(approve()).rejects.toThrow();
    expect(decision).not.toHaveBeenCalled();
  });
});
