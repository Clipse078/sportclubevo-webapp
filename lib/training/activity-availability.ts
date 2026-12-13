import { isoToLocalDate, isoToLocalTime } from "@/lib/planning-hub/planner-time";

export type Slot = { date: string; startsAt: string; endsAt: string; offset: number; days: number };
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

export function optionsForActivity(start:Date,end:Date,zone:string,range:number,busy:Busy[],after:number) {
  const date=isoToLocalDate(start,zone);
  const [h,m]=isoToLocalTime(start,zone).split(":").map(Number);
  const length=(+end-+start)/minute;
  const wall=wallClock(zone);
  const slots:Slot[]=[];
  const clock=(n:number)=>String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
  for(let days=-range;days<=range;days++){
    const day=shiftDay(date,days);
    for(let offset=-120;offset<=120;offset+=15){
      const t=h*60+m+offset;
      if ((!days&&!offset)||t<0||length<=0||t+length>=1440) continue;
      const startsAt=clock(t), endsAt=clock(t+length);
      const from=wall(day,startsAt), to=wall(day,endsAt);
      if (!(from>after) || to-from!==length*minute || conflict(busy,from,to)) continue;
      slots.push({date:day,startsAt,endsAt,offset,days});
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
