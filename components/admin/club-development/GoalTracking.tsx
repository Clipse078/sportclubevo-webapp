"use client";

import { useState, useEffect } from "react";
import type { StrategyTargetOverview } from "@/lib/club-development/strategy-overview";
import { PersonAvatar } from "@/components/shared/PersonAvatar";
import TargetDataPointForm from "@/components/admin/targets/TargetDataPointForm";
import styles from "./GoalBoard.module.css";

type Entry = {id:string;at:string;event:string;name:string|null;imageUrl:string|null;detail?:string|null};
export function GoalHistory({id}:{id:string}) {
  const [items,setItems] = useState<Entry[] | null>(null);
  const [failed,setFailed] = useState(false);
  const [attempt,retry] = useState(0);
  useEffect(()=>{
    const controller = new AbortController();
    fetch("/api/club-development/targets/"+encodeURIComponent(id)+"/history",{signal:controller.signal,cache:"no-store"})
      .then(async response=>{
        if(!response.ok) throw Error();
        const data = await response.json();
        if(!controller.signal.aborted) setItems(data.items);
      }).catch(()=>{if(!controller.signal.aborted) setFailed(true);});
    return ()=>controller.abort();
  },[id,attempt]);
  if(failed) return <button type="button" onClick={()=>{setFailed(false);retry(attempt+1);}}>Verlauf erneut laden</button>;
  if(!items) return <p role="status">Verlauf wird geladen …</p>;
  if(!items.length) return <p>Noch keine Aktivitäten.</p>;
  return <ol className={styles.history}>{items.map(item=><li key={item.id}>
    {item.name && <PersonAvatar name={item.name} imageUrl={item.imageUrl} size={28}/>}
    <div className="min-w-0 flex-1"><strong>{item.event}</strong>
      {item.detail && <p>{item.detail}</p>}
      {item.name && <p className="text-xs text-[var(--text-2)]">{item.name}</p>}
    </div>
    <time dateTime={item.at}>{new Date(item.at).toLocaleString("de-CH",{weekday:"short",day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit",hour12:false})}</time>
  </li>)}</ol>;
}

export function GoalMetrics({goal,manage,href}:{goal:StrategyTargetOverview;manage:boolean;href:string}) {
  return <div className={styles.metrics}>
    {goal.metrics.map(m=>{
      const unit = m.unit || (m.type==="PERCENTAGE" ? "%" : m.type==="CURRENCY" ? "CHF" : "");
      return <div key={m.id}>
        <strong>{m.label}</strong>
        <p>Ist {m.currentValue.toLocaleString("de-CH")} {unit} · Ziel {m.targetValue.toLocaleString("de-CH")} {unit}</p>
        {m.outcomePercent!==null && <div className="flex items-center gap-2">
          <progress aria-label={m.label} value={m.outcomePercent} max={100}/><span>{m.outcomePercent}%</span>
        </div>}
        {manage && m.type && <TargetDataPointForm targetId={goal.id} metricId={m.id} metricLabel={m.label} metricType={m.type} unit={m.unit}/>}
      </div>;
    })}
    {!goal.metrics.length && <div>Noch keine Kennzahlen. <a href={href}>Ziel öffnen →</a></div>}
  </div>;
}
