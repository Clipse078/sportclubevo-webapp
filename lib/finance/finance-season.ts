import {getCurrentSeasonDateRange} from "@/lib/tenants/season-boundary";

export type SeasonWindow={start:string;end:string;name:string};
export function localDay(now:Date,zone?:string|null){
  const format=(timeZone:string)=>new Intl.DateTimeFormat("sv-SE",{timeZone,year:"numeric",month:"2-digit",day:"2-digit"}).format(now);
  try{return format(zone||"Europe/Zurich")}catch{return format("Europe/Zurich")}
}

export function financeSeason(day:string,config:{seasonStartMonth?:number;seasonTransitionMonth?:number;seasonTransitionDay?:number}={},linked?:{startDate:Date;endDate:Date}|null):SeasonWindow{
  const month=config.seasonTransitionMonth||config.seasonStartMonth||7;
  const range=linked??getCurrentSeasonDateRange({
    seasonTransitionMonth:month,seasonTransitionDay:config.seasonTransitionDay||1,seasonStartMonth:month,
  },day);
  const start=range.startDate.toISOString().slice(0,7);
  const end=range.endDate.toISOString().slice(0,7);
  return {start,end,name:start.slice(0,4)+(start.slice(0,4)===end.slice(0,4)?"":"/"+end.slice(2,4))};
}

// Keep historical fiscal years and partial reporting cutoffs authoritative.
export function seasonSlice(keys:string[],season:SeasonWindow|null) {
  if(!season || !keys.length)return null;
  const start=keys[0]>season.start?keys[0]:season.start;
  const end=keys[keys.length-1]<season.end?keys[keys.length-1]:season.end;
  return start>end?null:{start,end,name:season.name};
}
