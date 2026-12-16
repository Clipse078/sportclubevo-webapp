"use client";

import {useSeason} from "./SeasonProvider";
import {seasonSlice} from "@/lib/finance/finance-season";
import { useCallback, useState } from "react";
import { FinancePeriod } from "./FinancePeriod";
import s from "./trends.module.css";

export function monthKeys(dates: (string|null|undefined)[]) {
  let first = "", last = "";
  for (const date of dates) {
    const key = date?.slice(0,7);
    if (!key || !/^\d{4}-(0[1-9]|1[0-2])$/.test(key)) continue;
    if (!first || key < first) first = key;
    if (key > last) last = key;
  }
  const keys:string[] = [];
  if (!first) return keys;
  const date = new Date(first+"-01T00:00:00Z");
  while (keys.length < 1200) {
    const key = date.toISOString().slice(0,7);
    keys.push(key);
    if (key === last) return keys;
    date.setUTCMonth(date.getUTCMonth()+1);
  }
  return []; // malformed source dates must not hide records
}

export function useFinanceRange(dates:(string|null|undefined)[], locale:string, label:string, onChange?:()=>void, expandSeason=false) {
  const current=useSeason();
  const keys=monthKeys(expandSeason&&current?[...dates,current.start,current.end]:dates);
  const season=seasonSlice(keys,current);
  const [selected,setRange] = useState<string[]|null>(null);
  const range=selected??[season?.start??"",season?.end??""];
  const first=keys[0]??"", last=keys.at(-1)??"";
  const valid=keys.includes(range[0]) && keys.includes(range[1]);
  const start=valid?range[0]:first, end=valid?range[1]:last;
  const active=start!==first||end!==last;
  const contains=useCallback((date:string|null|undefined)=>!active||!!date&&date.slice(0,7)>=start&&date.slice(0,7)<=end,[active,start,end]);
  const control=keys.length>1 ? <div className={s.period} role="group" aria-label={label}>
    <span className={s.basis}>{label}</span>
    <FinancePeriod key={first+last} {...{keys,locale,start,end}} cutoff={null}
      update={(a,b)=>{setRange([a,b]);onChange?.()}}/>
  </div>:null;
  return {active,contains,control,start,end};
}
