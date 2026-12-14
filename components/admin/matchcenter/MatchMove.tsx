"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { CalendarClock } from "lucide-react";
import { wallClock, type Slot } from "@/lib/training/activity-availability";
import { TrainingMoveSuggestions, type SuggestionResult } from "../training/TrainingMoves";
import styles from "../training/TrainingMoves.module.css";

export default function MatchMove({id}:{id:string}){
  const [open,setOpen]=useState(false);
  const [slot,select]=useState<Slot|null>(null);
  const [data,setData]=useState<SuggestionResult|null>(null);
  const [saving,setSaving]=useState(false);
  const [sent,setSent]=useState(false);
  const [error,setError]=useState("");
  const [revision,reload]=useState(0);
  const loaded=useCallback((result:SuggestionResult|null)=>{setData(result);select(null)},[]);
  async function send(){
    if(!slot||!data?.timezone||saving)return;
    setSaving(true);
    setError("");
    try{
      const resolve=wallClock(data.timezone);
      const iso=(time:string)=>new Date(resolve(slot.date,time)).toISOString();
      const response=await fetch("/api/matchcenter/"+encodeURIComponent(id),{method:"PATCH",
        headers:{"Content-Type":"application/json"},body:JSON.stringify({startAt:iso(slot.startsAt),endAt:iso(slot.endsAt)})});
      const result=await response.json();
      if(response.status!==202||result.status!=="PENDING")throw new Error(result.error||"Anfrage fehlgeschlagen.");
      setSent(true);
    }catch(e){setError(e instanceof Error?e.message:"Bitte erneut prüfen.");reload(n=>n+1);select(null)}
    finally{setSaving(false)}
  }
  return <div className="mb-4 min-w-0">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <button className="fca-button-secondary inline-flex min-h-11 items-center gap-2 px-3 text-sm font-semibold" type="button"
        aria-expanded={open} onClick={()=>{setOpen(!open);if(!sent){select(null);setData(null)}}} disabled={saving}>
        <CalendarClock size={17} aria-hidden/>{open?"Schliessen":"Spiel verschieben"}</button>
      <Link className="inline-flex min-h-11 items-center text-sm font-semibold text-[var(--sce-primary)]" href="/dashboard/spielbetrieb/anfragen">Anfragen & Verlauf</Link>
    </div>
    {open&&<div className="mt-2">
      {sent&&slot?<p className={styles.note} role="status">Beim Spielbetrieb eingereicht · {slot.date.split("-").reverse().join(".")} · {slot.startsAt}–{slot.endsAt}. Der bisherige Termin bleibt bis zur Freigabe gültig.</p>:
      <fieldset className="min-w-0" disabled={saving}>
        <TrainingMoveSuggestions match key={revision} sessionId={id} value={slot??{date:"",startsAt:"",endsAt:""}} choose={select} onLoad={loaded}/>
        {error&&<p role="alert">{error}</p>}
        {slot&&data?.timezone&&<button type="button" disabled={saving} onClick={send} className="fca-button-primary min-h-11 max-w-full">
          {saving?"Wird eingereicht …":"Verschiebung anfragen · "+slot.date.split("-").reverse().join(".")+" · "+slot.startsAt}</button>}
      </fieldset>}
    </div>}
  </div>
}
