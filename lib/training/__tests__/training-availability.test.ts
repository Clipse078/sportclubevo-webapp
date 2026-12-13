import {expect,it,vi} from "vitest";
import {trainingAvailability, type trainingSource} from "../training-availability";
import {conflict,minute} from "../activity-availability";

const mocks=vi.hoisted(()=>({week:vi.fn(),shared:vi.fn(),events:vi.fn(),squads:vi.fn()}));
vi.mock("@/lib/db/prisma",()=>({prisma:{teamSeason:{findMany:mocks.shared},event:{findMany:mocks.events},matchSquadMember:{findMany:mocks.squads}}}));
vi.mock("@/lib/weekplanner/queries",()=>({getWeekplannerWeek:mocks.week}));
const start=new Date("2031-12-17T17:30:00Z"),end=new Date(+start+90*minute);
const source={id:"s",start,end,teamSeasonId:"home",timezone:"Europe/Zurich",participationResponseDueAt:null,
  teamSeason:{teamId:"a",playerSquadMembers:[{personId:"p"}],trainerTeamMembers:[{personId:"t"}],staffAssignments:[{personId:"t"}]}} as unknown as Awaited<ReturnType<typeof trainingSource>>;
const pitch={facilityResourceId:"pitch",facilityId:"ground",resourceType:"FULL_PITCH",name:"Platz",occupancyBeforeMinutes:15,occupancyAfterMinutes:10};
const room={...pitch,facilityResourceId:"room",resourceType:"DRESSING_ROOM",name:"Garderobe",occupancyBeforeMinutes:30,occupancyAfterMinutes:30};
const home={type:"TRAINING",trainingSessionId:"s",teamSeasonId:"home",startAt:start,endAt:end,pitchAllocations:[pitch],dressingRoomAllocations:[room]};
it("batches by window, deduplicates roles, ignores self and respects full/half pitches and both room buffers",async()=>{
 const other={...home,trainingSessionId:"x",teamSeasonId:"other",pitchAllocations:[{...pitch,facilityResourceId:"half",resourceType:"HALF_PITCH"}],dressingRoomAllocations:[]};
 mocks.week.mockResolvedValue({days:[{items:[home,other,{...other,trainingSessionId:"y",pitchAllocations:[],dressingRoomAllocations:[room]},
   {...other,trainingSessionId:"z",teamSeasonId:"shared",pitchAllocations:[]}]}]});
 mocks.shared.mockResolvedValue([{id:"shared"}]);
 mocks.events.mockResolvedValue([]);
 mocks.squads.mockResolvedValue([]);
 const data=await trainingAvailability("club",source,"2031-12-17",2);
 expect(mocks.week).toHaveBeenCalledOnce();
 expect(mocks.week.mock.calls[0][0]).toEqual("club");
 expect(data.people).toBe(2);
 expect(data.busy.map(x=>x.reason)).toEqual(["pitch","room","people"]);
 expect(conflict(data.busy,+end+24*minute,+end+90*minute)).toBe("pitch");
 expect(conflict(data.busy,+end+25*minute,+end+90*minute)).toBe("room");
 expect(conflict(data.busy,+end+60*minute,+end+90*minute)).toBeUndefined();
});
