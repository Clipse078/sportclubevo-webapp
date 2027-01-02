"use client";

import {useSeason} from "./SeasonProvider";
import {seasonSlice} from "@/lib/finance/finance-season";
import { useCallback, useState } from "react";
import { FinancePeriod } from "./FinancePeriod";
import s from "./financePeriod.module.css";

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
  // Registers default to the club's current day. Keep future documents available
  // through the month editor and All without inventing empty future months.
  const today=expandSeason ? current?.day : undefined;
  const keys=monthKeys(expandSeason&&current?[...dates,current.start,today??current.end]:dates);
  const season=seasonSlice(keys,current);
  const first=keys[0]??"", last=keys.at(-1)??"";
  const anchor=today?.slice(0,7);
  const seasonEnd=anchor&&season&&anchor<season.end?anchor:season?.end;
  const [selected,setRange]=useState<{from:string;to:string;rolling?:number}|null>(null);
  const rollingEnd=anchor?keys.indexOf(anchor):-1;
  const rolling=selected?.rolling&&rollingEnd>=0?selected.rolling:0;
  const from=rolling?keys[Math.max(0,rollingEnd+1-rolling)]:selected?.from??season?.start;
  const to=rolling?anchor:selected?.to??seasonEnd;
  const valid=!!from&&!!to&&keys.includes(from)&&keys.includes(to)&&from<=to;
  const start=valid?from:first, end=valid?to:last;
  const cutoff=today&&end===anchor&&(!selected||rolling)?today:null;
  const future=keys.length>0&&!!today&&dates.some(date=>date&&date.slice(0,10)>today);
  const active=start!==first||end!==last||(!!cutoff&&future);
  const contains=useCallback((date:string|null|undefined)=>{
    if(!active) return true;
    if(!date) return false;
    const month=date.slice(0,7);
    return month>=start && month<=end && (!cutoff||date.slice(0,10)<=cutoff);
  },[active,start,end,cutoff]);
  const control=keys.length>1||future ? <div className={s.period} role="group" aria-label={label}>
    <span className={s.basis}>{label}</span>
    <FinancePeriod key={first+last} {...{keys,locale,start,end}} cutoff={cutoff} anchor={anchor} future={future}
      update={(from,to,rolling)=>{setRange(rolling===0?null:{from,to,rolling});onChange?.()}}/>
  </div>:null;
  return {active,contains,control,start,end,cutoff:cutoff??null,showAll:()=>{setRange({from:"",to:""});onChange?.()}};
}
