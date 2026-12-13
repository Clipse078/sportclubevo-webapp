"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CalendarClock, ChevronRight, Check } from "lucide-react";
import { bestDays, type Slot } from "@/lib/training/activity-availability";
import styles from "./TrainingMoves.module.css";

export type SuggestionResult={slots:Slot[];resources:string[];people:number};
type Time=Pick<Slot,"date"|"startsAt"|"endsAt">;
const day=(date:string)=>new Date(date+"T12:00Z").toLocaleDateString("de-CH",{weekday:"short",day:"numeric",month:"long",timeZone:"UTC"});

export function TrainingMoveSuggestions({sessionId,value,choose,initial}:{initial?:SuggestionResult|null;sessionId:string;value:Time;choose:(slot:Slot)=>void}){
  const [original]=useState(value);
  const [range,setRange]=useState(2);
  const [radius,setRadius]=useState(120);
  const [retry,setRetry]=useState(0);
  const [result,setResult]=useState<SuggestionResult|null>(initial??null);
  const [error,setError]=useState("");
  useEffect(()=>{
    if(initial && range===2 && !retry)return;
    const controller=new AbortController();
    fetch("/api/training-sessions/"+encodeURIComponent(sessionId)+"/reschedule?days="+range,{signal:controller.signal})
    .then(async res=>{
      const data=await res.json();
      if(!res.ok)throw new Error(data.error);
      if(!controller.signal.aborted)setResult(data);
    }).catch(()=>{if(!controller.signal.aborted)setError("Termine konnten nicht geladen werden.")});
    return ()=>controller.abort();
  },[sessionId,range,retry,initial]);
  const slots=bestDays(result?.slots??[],radius);
  const wider=result?.slots.find(s=>Math.abs(s.offset)>radius);
  return <section className={styles.box} aria-label="Termin finden">
    <div className={styles.row}><strong><CalendarClock size={18} aria-hidden/> Passende Termine</strong>
      <select aria-label="Tage rund um den Termin" value={range} onChange={e=>{setResult(+e.target.value===2?initial??null:null);setError("");setRange(+e.target.value)}}>
        <option value={2}>± 2 Tage</option><option value={7}>± 7 Tage</option>
      </select></div>
    <p>Bisher · {original.date ? day(original.date) : "–"} · {original.startsAt}–{original.endsAt}</p>
    <div className={styles.tabs} aria-label="Abweichung vom Beginn" role="group">
      {[0,30,60,120].map((m,i)=><button type="button" key={m} aria-pressed={m===radius} onClick={()=>setRadius(m)}>{["Gleich","± 30 Min.","± 1 Std.","± 2 Std."][i]}</button>)}
    </div>
    <div aria-live="polite">
      {error?<p>{error} <button type="button" onClick={()=>{setError("");setRetry(n=>n+1)}}>Erneut prüfen</button></p>:!result?<p>Belegungen werden geprüft …</p>:<>
      <p>{result.people?result.people+" Personen im Kader und Staff":"Keine Personen hinterlegt"} · {result.resources.join(" · ")||"Keine Anlage zugeteilt"}</p>
      <div className={styles.choices}>
      {slots.map((s,i)=>{
        const on=s.date===value.date&&s.startsAt===value.startsAt&&s.endsAt===value.endsAt;
        return <button key={s.date} type="button" className={styles.slot} aria-pressed={on} onClick={()=>choose(s)}>
          <span><b>{day(s.date)}</b><small>{i===0?"Empfohlen · ":""}{s.offset?Math.abs(s.offset)+" Min. "+(s.offset>0?"später":"früher"):"Wie bisher"}</small></span>
          <b>{s.startsAt}–{s.endsAt}</b>{on?<Check size={17}/>:<ChevronRight size={17}/>}
        </button>
      })}
      </div>
      {!slots.length&&<p>Kein passender Termin. {wider?<button type="button" onClick={()=>setRadius(120)}>Mit ± 2 Std. ist {day(wider.date)} um {wider.startsAt} möglich.</button>:range===2?<button type="button" onClick={()=>{setResult(null);setRange(7)}}>7 Tage prüfen</button>:"Bitte manuell prüfen."}</p>}

      </>}
    </div>
    <div className={styles.note}>Nur diese Einheit · keine Teilnahmezusage. Bis zur Freigabe gilt der bisherige Termin.</div>
  </section>;
}

type RequestRow={id:string;summary:string;mine:boolean;originalStart:string;originalEnd:string;targetStart:string;targetEnd:string;timezone:string;status:string};
const endpoint="/api/training-sessions/move-requests";
const labels:Record<string,string>={PENDING:"Offen",REJECTED:"Abgelehnt",APPROVED:"Bewilligt",WITHDRAWN:"Zurückgezogen"};
function period(a:string,b:string,timeZone:string){
  return new Date(a).toLocaleString("de-CH",{day:"numeric",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit",timeZone})+"–"+new Date(b).toLocaleTimeString("de-CH",{hour:"2-digit",minute:"2-digit",timeZone});
}
export function TrainingMoveQueue(){
  const router=useRouter();
  const [rows,setRows]=useState<RequestRow[]>([]);
  const [history,setHistory]=useState(false);
  const [version,setVersion]=useState(0);
  const [saving,setSaving]=useState(false);
  const [loading,setLoading]=useState(true);
  const [message,setMessage]=useState("");
  useEffect(()=>{
    const controller=new AbortController();
    fetch(endpoint+(history?"?history=1":""),{signal:controller.signal}).then(async res=>{
      if(!res.ok)throw new Error();
      const list=await res.json();
      if(!controller.signal.aborted)setRows(list);
    }).catch(()=>{if(!controller.signal.aborted)setMessage("Anfragen konnten nicht geladen werden.")})
    .finally(()=>{if(!controller.signal.aborted)setLoading(false)});
    return ()=>controller.abort();
  },[history,version]);
  async function decide(id:string,decision:string){
    setSaving(true);
    try{
      const res=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id,decision})});
      if(!res.ok)throw new Error((await res.json()).error);
      setRows(prev=>prev.filter(r=>r.id!==id));
      setMessage(labels[decision]+(decision==="APPROVED"?" · Training verschoben.":" · Termin unverändert."));
      router.refresh();
    }catch(err){setMessage(err instanceof Error?err.message:"Entscheidung fehlgeschlagen.")}
    finally{setSaving(false)}
  }
  return <details className={styles.box}>
    <summary>Verschiebungsanfragen {loading?"…":history?"· Verlauf":"· "+rows.length}</summary>
    <div className={styles.toolbar}>{["Offen","Verlauf","Aktualisieren"].map((label,i)=><button type="button" key={label} disabled={saving} aria-pressed={i===+history}
      onClick={()=>{setMessage("");setRows([]);setLoading(true);if(i<2)setHistory(i===1);setVersion(v=>v+1)}}>{label}</button>)}</div>
    <p role="status">{message||(loading?"Lädt …":!rows.length?"Keine Anfragen.":"")}</p>
    {rows.map(r=><div key={r.id} className={styles.entry}>
      <div className={styles.row}><strong>{r.summary}</strong><span className={styles.badge}>{labels[r.status]}{r.mine?" · Meine Anfrage":""}</span></div>
      <p>Bisher · {period(r.originalStart,r.originalEnd,r.timezone)}</p>
      <b>Neu · {period(r.targetStart,r.targetEnd,r.timezone)}</b>
      {r.status==="PENDING"&&<div className={styles.row}>{(r.mine?["WITHDRAWN"]:["REJECTED","APPROVED"]).map(d=>
        <button key={d} type="button" disabled={saving} className={d==="APPROVED"?styles.primary:undefined} onClick={()=>void decide(r.id,d)}>
          {d==="APPROVED"?"Prüfen & bewilligen":d==="WITHDRAWN"?"Zurückziehen":"Ablehnen"}</button>)}</div>}
    </div>)}
  </details>;
}
