import {it,expect,vi,beforeEach} from "vitest";
import {wallClock,optionsForActivity,bestDays,conflict,type Busy} from "../activity-availability";
import {decideMove,requestMove} from "../training-move-requests";
import {trainingAvailability,trainingSource} from "../training-availability";
import {prisma} from "@/lib/db/prisma";

const zone="Europe/Zurich",start=new Date("2031-12-17T17:30:00Z"),end=new Date(+start+5400000);
const source={id:"session",start,end,startAt:start,endAt:end,timezone:zone,updatedAt:start,teamSeason:{displayName:"U14"},date:start} as Awaited<ReturnType<typeof trainingSource>>;
const pending={id:"r",requesterId:"a",sessionId:"session",sessionVersion:start,originalStart:start,originalEnd:end,targetStart:new Date(+start+86400000),targetEnd:new Date(+end+86400000),timezone:zone,summary:"U14"};
vi.mock("@/lib/dashboard/read-model/invalidate-audience",()=>({notifyPersonalDashboardForTrainingSession:vi.fn()}));
vi.mock("../training-availability",()=>({MoveError:class extends Error{},trainingSource:vi.fn(),trainingAvailability:vi.fn()}));
vi.mock("@/lib/db/prisma",()=>{
  const db={
    $queryRaw:vi.fn(),userRole:{findFirst:vi.fn()},
    trainingMoveRequest:{count:vi.fn(async()=>0),create:vi.fn(),findFirst:vi.fn(),updateMany:vi.fn(async()=>({count:1}))},
    trainingSession:{updateMany:vi.fn(async()=>({count:1}))},
  };
  return {prisma:{...db,$transaction:(fn:(tx:typeof db)=>unknown)=>fn(db)}};
});
beforeEach(()=>{
 vi.clearAllMocks();
 vi.mocked(trainingSource).mockResolvedValue(source);
 vi.mocked(trainingAvailability).mockResolvedValue({busy:[],people:10,resources:[],after:0});
 vi.mocked(prisma.userRole.findFirst).mockResolvedValue({id:"coordinator"} as never);
 vi.mocked(prisma.trainingMoveRequest.findFirst).mockResolvedValue(pending as never);
});
it("skips gap, fold and invalid date",()=>{
 const clock=wallClock(zone);
 for(const date of ["2026-03-29","2026-10-25","2026-02-30"])expect(clock(date,"02:30")).toBeNaN();
});
it("keeps duration, excludes unchanged, checks exact boundaries and ranks distinct days",()=>{
 const slots=optionsForActivity(start,end,zone,2,[],0);
 expect(slots).toHaveLength(84);
 expect(slots[0]).toMatchObject({days:1,offset:0,startsAt:"18:30",endsAt:"20:00"});
 expect(bestDays(slots,0)).toHaveLength(3);
 expect(slots.every(s=>Math.abs(s.offset)<=120)).toBe(true);
 expect(conflict([{start:1,end:10,reason:"room"}],10,11)).toBeUndefined();
 expect(optionsForActivity(start,end,zone,2,[],+start+4*86400000)).toHaveLength(0);
});
it("submits without touching original",async()=>{
 await requestMove("club","a",source,{date:"2031-12-18",startsAt:"18:30",endsAt:"20:00"});
 expect(prisma.trainingMoveRequest.create).toHaveBeenCalledOnce();
 expect(prisma.trainingSession.updateMany).not.toHaveBeenCalled();
});
it.each(["REJECTED","WITHDRAWN"])("keeps session for %s",async decision=>{
 await decideMove("club",decision==="WITHDRAWN"?"a":"b","r",decision);
 expect(prisma.trainingSession.updateMany).not.toHaveBeenCalled();
});
it("blocks own approval and non-coordinator",async()=>{
 await expect(decideMove("club","a","r","APPROVED")).rejects.toThrow();
 vi.mocked(prisma.userRole.findFirst).mockResolvedValue(null);
 await expect(decideMove("club","b","r","APPROVED")).rejects.toThrow();
 expect(prisma.trainingSession.updateMany).not.toHaveBeenCalled();
});
it("rejects changed booking and stale availability",async()=>{
 vi.mocked(trainingSource).mockResolvedValueOnce({...source,updatedAt:end});
 await expect(decideMove("club","b","r","APPROVED")).rejects.toThrow(/geändert/);
 vi.mocked(trainingAvailability).mockResolvedValueOnce({busy:[{start:+pending.targetStart,end:+pending.targetEnd,reason:"pitch"}],people:1,resources:[],after:0});
 await expect(decideMove("club","b","r","APPROVED")).rejects.toThrow(/belegt/);
 expect(prisma.trainingSession.updateMany).not.toHaveBeenCalled();
});
it("approves just the scoped occurrence",async()=>{
 await decideMove("club","b","r","APPROVED");
 expect(prisma.trainingSession.updateMany).toHaveBeenCalledWith(expect.objectContaining({where:{tenantId:"club",id:"session",status:"SCHEDULED",updatedAt:start}}));
});
it("measures five-day ranking against 1000 blocked intervals",()=>{
 const busy:Busy[]=Array.from({length:1000},(_,i)=>({start:+start-i*60000,end:+end-i*60000,reason:"people"}));
 const times:number[]=[];
 for(let i=0;i<30;i++){
 const t=performance.now();
 const result=optionsForActivity(start,end,zone,2,busy,0);
 expect(result.length).toBeGreaterThan(0);
 times.push(performance.now()-t);
 }
 times.sort((a,b)=>a-b);
 console.log("30 runs · p50/p95 ms",times[14],times[28]);
});

it("stops a competing approval before writing",async()=>{
 vi.mocked(prisma.trainingMoveRequest.count).mockResolvedValueOnce(1).mockResolvedValueOnce(2);
 await expect(decideMove("club","b","r","APPROVED")).rejects.toThrow(/erneut/);
 expect(prisma.trainingSession.updateMany).not.toHaveBeenCalled();
});
