import {buildWeekplannerWeek} from "../../weekplanner/view-model";
import {it,expect} from "vitest";
import {wallClock,validEventInterval,optionsForActivity} from "../activity-availability";
const timezone="Europe/Zurich";
const resolve=wallClock(timezone);
const at=(d:string,t="00:00")=>new Date(resolve(d,t));
const start=at("2027-03-26"), end=at("2027-03-28");
const source={start,end,timezone,event:{allDay:true}};
it("retains whole local days across both clock changes",()=>{
  for(const [a,b] of [["2027-03-27","2027-03-29"],["2027-10-30","2027-11-01"]]){
    expect(validEventInterval(source,at(a),at(b))).toBe(true);
    expect(validEventInterval(source,at(a),at(b,"01:00"))).toBe(false);
    expect(validEventInterval(source,at(a,"11:00"),at(b,"11:00"))).toBe(false);
  }
});
it("checks the interior and permits adjacent bookings",()=>{
  const slots=optionsForActivity(start,end,timezone,2,[{start:+end,end:+at("2027-03-29"),reason:"room"}],0,true);
  expect(slots.map(s=>s.days)).toEqual([-1,-2]);
  expect(slots[0]).toMatchObject({allDay:true,endDate:"2027-03-27",offset:0});
});
it("keeps both local clocks in step for overnight events",()=>{
  const timed={...source,event:{allDay:false},start:at("2027-03-26","20:00"),end:at("2027-03-27","08:00")};
  expect(validEventInterval(timed,at("2027-03-27","21:00"),at("2027-03-28","09:00"))).toBe(true);
  expect(validEventInterval(timed,at("2027-03-27","21:00"),at("2027-03-28","10:00"))).toBe(false);
  const slots=optionsForActivity(timed.start,timed.end,timezone,2,[],0);
  expect(slots[0]).toMatchObject({date:"2027-03-27",endDate:"2027-03-28",endsAt:"08:00"});
});
it("retains a booking already in progress at the search boundary",()=>{
  const booking={type:"VERANSTALTUNG",startAt:start,endAt:end,allDay:false};
  const input={items:[booking] as unknown as Parameters<typeof buildWeekplannerWeek>[0]["items"],
    days:["2027-03-27"],timeZone:timezone,weekNumberLabel:"",rangeLabel:"",param:"",nextParam:"",previousParam:"",skipConflictAnnotation:true};
  expect(buildWeekplannerWeek({...input,occupancyOnly:true}).days[0].items).toEqual([booking]);
  expect(buildWeekplannerWeek(input).days[0].items).toHaveLength(0);
});
