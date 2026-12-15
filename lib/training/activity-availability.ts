import { isoToLocalDate, isoToLocalTime } from "@/lib/planning-hub/planner-time";

export type Slot = { date: string; endDate?:string; allDay?:boolean; startsAt: string; endsAt: string; offset: number; days: number };
export type Busy = { start: number; end: number; reason: "team" | "people" | "pitch" | "room" };
export const minute = 60000;

export function shiftDay(date: string, days: number) {
  return new Date(Date.parse(date + "T00:00:00Z") + days * 86400000).toISOString().slice(0,10);
}

// Resolve wall times in the same zone as the occurrence writer. Skip DST gaps and folds.
export function wallClock(zone: string) {
  const formatter = new Intl.DateTimeFormat("sv-SE", {
    timeZone: zone, year:"numeric", month:"2-digit", day:"2-digit", hour:"2-digit", minute:"2-digit", hourCycle:"h23",
  });
  const offsets = new Map<string,number[]>();
  return (date:string, time:string) => {
    if (!/^\d{4}-\d\d-\d\d$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return NaN;
    const naive = Date.parse(date+"T"+time+":00Z");
    if (!Number.isFinite(naive)) return NaN;
    let options = offsets.get(date);
    if (!options) {
      // The UTC days either side of this wall date cover both offsets at a clock change.
      const midnight = Date.parse(date+"T00:00:00Z");
      options = [...new Set([-1,0,1].map(d=>{
        const utc=midnight+d*86400000;
        const local=formatter.format(utc).replace(" ","T");
        return utc-Date.parse(local+":00Z");
      }))];
      offsets.set(date,options);
    }
    const valid = options.map(o=>naive+o).filter(v=>formatter.format(v)===date+" "+time);
    return valid.length===1 ? valid[0] : NaN;
  };
}

export function conflict(busy: Busy[], start:number, end:number) {
  return busy.find(b=>b.start<end && start<b.end)?.reason;
}


export function calendarSpan(start:Date,end:Date,zone:string){
  return (Date.parse(isoToLocalDate(end,zone))-Date.parse(isoToLocalDate(start,zone)))/86400000;
}
export function localInterval(start:Date,end:Date,zone:string,allDay=false){
  const date=isoToLocalDate(start,zone), endDate=isoToLocalDate(end,zone);
  return {date, startsAt:isoToLocalTime(start,zone), endsAt:isoToLocalTime(end,zone),
    ...(date!==endDate?{endDate}:{}), ...(allDay?{allDay}:{})};
}
function minutesAt(d:Date,z:string){
  const [h,m]=isoToLocalTime(d,z).split(":").map(Number);
  return h*60+m;
}
export function validEventInterval(s:{start:Date;end:Date;timezone:string;event:{allDay?:boolean}},a:Date,b:Date){
  const z=s.timezone;
  if(!(b>a)||!Number.isFinite(+a)||!Number.isFinite(+b)||b.getUTCFullYear()>9999)return false;
  const wall=wallClock(z);
  if([a,b].some(d=>wall(isoToLocalDate(d,z),isoToLocalTime(d,z))!==+d))return false;
  const span=calendarSpan(s.start,s.end,z);
  if(span!==calendarSpan(a,b,z))return false;
  if(s.event.allDay)return span>0&&[s.start,s.end,a,b].every(d=>minutesAt(d,z)===0);
  if(!span)return +b-+a===+s.end-+s.start;
  return minutesAt(a,z)-minutesAt(s.start,z)===minutesAt(b,z)-minutesAt(s.end,z);
}

export function optionsForActivity(start:Date,end:Date,zone:string,range:number,busy:Busy[],after:number,allDay=false) {
  const date=isoToLocalDate(start,zone);
  const [h,m]=isoToLocalTime(start,zone).split(":").map(Number);
  const span=calendarSpan(start,end,zone);
  const length=span?minutesAt(end,zone)-h*60-m:(+end-+start)/minute;
  if(!(end>start)||(allDay&&(!span||h||m||length)))return [];
  const wall=wallClock(zone);
  const slots:Slot[]=[];
  const clock=(n:number)=>String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
  for(let days=-range;days<=range;days++){
    const day=shiftDay(date,days);
    const endDate=shiftDay(day,span);
    for(let offset=-120;offset<=120;offset+=15){
      const t=h*60+m+offset;
      if ((!days&&!offset)||(allDay&&offset!==0)||t<0||t>=1440||t+length<0||t+length>=1440) continue;
      const startsAt=clock(t), endsAt=clock(t+length);
      const from=wall(day,startsAt), to=wall(endDate,endsAt);
      if (!(from>after) || !(to>from)||(!span&&to-from!==length*minute) || conflict(busy,from,to)) continue;
      slots.push({date:day,...(span?{endDate}:{}),...(allDay?{allDay}:{}),startsAt,endsAt,offset,days});
    }
  }
  const cost=(s:Slot)=>Math.abs(s.offset)*4+Math.abs(s.days)*15+Number(s.days<0);
  return slots.sort((a,b)=>cost(a)-cost(b));
}

export function bestDays(slots:Slot[],radius:number) {
  const days=new Set<string>();
  return slots.filter(s=>{
    if(Math.abs(s.offset)>radius||days.has(s.date))return false;
    days.add(s.date);
    return true;
  }).slice(0,3);
}
