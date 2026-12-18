"use client";
import { moveLabel, moveDate } from "../training/TrainingMoves";


import { useCallback, useEffect, useRef, useState } from "react";
import ui from "./MatchMove.module.css";
import Link from "next/link";
import { CalendarClock } from "lucide-react";
import { wallClock, type Slot } from "@/lib/training/activity-availability";
import { TrainingMoveSuggestions, type SuggestionResult } from "../training/TrainingMoves";
import styles from "../training/TrainingMoves.module.css";

export default function MatchMove({id,children,available,eventKind,planner}:{planner?:{preferredOffset?:number;preferredDate?:string;close:()=>void;training?:{date:string;startsAt:string;endsAt:string;timezone:string}};eventKind?:"club"|"tournament";id:string;children?:React.ReactNode;available:boolean}){
  const [open,setOpen]=useState(!!planner);
  const training = planner?.training;
  const panel = useRef<HTMLDivElement>(null);
  const embedded = !!planner;
  useEffect(() => {
    if (embedded) panel.current?.focus();
  }, [embedded]);
  const [slot,select]=useState<Slot|null>(null);
  const [data,setData]=useState<SuggestionResult|null>(null);
  const [saving,setSaving]=useState(false);
  const [sent,setSent]=useState(false);
  const [error,setError]=useState("");
  const [revision,reload]=useState(0);
  const loaded=useCallback((result:SuggestionResult|null)=>{setData(result);select(null)},[]);
  async function send(){
    const timezone = training?.timezone ?? data?.timezone;
    if(!slot||!data||!timezone||saving)return;
    setSaving(true);
    setError("");
    try{
      const resolve=wallClock(timezone);
      const iso=(time:string,date=slot.date)=>new Date(resolve(date,time)).toISOString();
      const response=await fetch(training?"/api/training-sessions/"+encodeURIComponent(id)+"/reschedule":eventKind?"/api/events/"+encodeURIComponent(id)+"/reschedule?kind="+eventKind:"/api/matchcenter/"+encodeURIComponent(id),{method:eventKind?"POST":"PATCH",
        headers:{"Content-Type":"application/json",...(data.direct?{"x-sce-move":"direct"}:{})},body:JSON.stringify(training?{date:slot.date,startsAt:slot.startsAt,endsAt:slot.endsAt}:{startAt:iso(slot.startsAt),endAt:iso(slot.endsAt,slot.endDate)})});
      const result=await response.json();
      if(response.ok&&result.status==="DIRECT"){window.location.reload();return}
      if(response.status!==202||result.status!=="PENDING")throw new Error(result.error||"Anfrage fehlgeschlagen.");
      setSent(true);
    }catch(e){setError(e instanceof Error?e.message:"Bitte erneut prüfen.");reload(n=>n+1);select(null)}
    finally{setSaving(false)}
  }
  return <div ref={panel} tabIndex={planner ? -1 : undefined} role={planner ? "region" : undefined}
    aria-label={planner ? "Termin verschieben" : undefined}
    onKeyDown={event => {
      if (planner && !saving && event.key === "Escape" && !event.defaultPrevented) {
        event.stopPropagation();
        planner.close();
      }
    }} className={eventKind||planner?ui.reservation:ui.actions}>
    <div className={ui.tools}>
      {available&&<Link prefetch={false} className={ui.queue} href="/dashboard/spielbetrieb/anfragen">Anfragen & Verlauf</Link>}
      {children}
      {available&&
      <button className={ui.change} type="button"
        aria-expanded={open} onClick={()=>{if(planner){planner.close();return}setOpen(!open);if(!sent){select(null);setData(null)}}} disabled={saving||(!planner&&sent)}>
        <CalendarClock size={17} aria-hidden/>{planner?(sent||data?.pending?"Schliessen":"Abbrechen"):sent?"Anfrage eingereicht":open?"Abbrechen":eventKind==="club"?"Veranstaltung verschieben":eventKind==="tournament"?"Turnier verschieben":"Spiel verschieben"}</button>}
    </div>
    {open&&<div className="mt-2">
      {sent&&slot?<p className={styles.note} role="status">Beim Spielbetrieb eingereicht · {moveLabel(slot)}. Der bisherige Termin bleibt bis zur Freigabe gültig.</p>:
      <div className={ui.editor} inert={saving} aria-busy={saving}>
        <TrainingMoveSuggestions preferredOffset={planner?.preferredOffset} preferredDate={planner?.preferredDate} match training={!!training} eventKind={eventKind} key={revision} sessionId={id} value={slot??training??{date:"",startsAt:"",endsAt:""}} choose={select} onLoad={loaded}/>
        {error&&<p role="alert">{error}</p>}
        {slot&&data&&(training||data.timezone)&&planner&&<p role="status" className="mb-2 text-sm font-semibold">Neu · {moveLabel(slot)}</p>}
        {slot&&data&&(training||data.timezone)&&<button type="button" disabled={saving} onClick={send} className={ui.submit}>
          {saving?"Wird gespeichert …":data.direct?"Direkt verschieben":(planner||slot.endDate)?"Verschiebung anfragen":"Verschiebung anfragen · "+moveDate(slot.date)+" · "+slot.startsAt}</button>}
      </div>}
    </div>}
  </div>
}
