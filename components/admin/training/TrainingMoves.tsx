"use client";

import { sceStatusTone } from "@/lib/design-system/status-tone";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { CalendarClock, ChevronRight, Check, RefreshCw, CalendarCheck } from "lucide-react";
import { shiftDay, localInterval, bestDays, type Slot } from "@/lib/training/activity-availability";
import { AccountAvatar } from "@/components/admin/shared/AccountAvatar";
import styles from "./TrainingMoves.module.css";

export type SuggestionResult={direct?:boolean;original?:Time;pending?:Time;timezone?:string;slots:Slot[];resources:string[];people:number};
type Time=Pick<Slot,"date"|"startsAt"|"endsAt"|"endDate"|"allDay">;
const weekday=new Intl.DateTimeFormat("de-CH",{weekday:"short",timeZone:"UTC"});
export function moveDate(d:string){
  const name=weekday.format(new Date(d+"T12:00Z")).replace(/\.$/,"");
  return name+".,\u00a0"+d.split("-").reverse().join(".");
}
export function moveLabel(t:Time){
  if(!t.date)return "–";
  const last=t.endDate&&t.allDay?shiftDay(t.endDate,-1):t.endDate;
  if(t.allDay)return moveDate(t.date)+(last&&last!==t.date?" – "+moveDate(last):"")+" · Ganztägig";
  return moveDate(t.date)+" · "+t.startsAt+(last?" – "+moveDate(last)+" · ":"–")+t.endsAt;
}
const dayFormat = new Intl.DateTimeFormat("de-CH", {weekday:"short",day:"numeric",month:"long",timeZone:"UTC"});
const day = (date:string) => dayFormat.format(new Date(date+"T12:00Z"));

export function TrainingMoveSuggestions({preferredOffset,preferredDate,sessionId,value,choose,initial,match=false,onLoad,eventKind,training=false}:{preferredOffset?:number;preferredDate?:string;training?:boolean;eventKind?:"club"|"tournament";match?:boolean;onLoad?:(result:SuggestionResult|null)=>void;initial?:SuggestionResult|null;sessionId:string;value:Time;choose:(slot:Slot)=>void}){
  const [fallback]=useState(value);
  const [range,setRange]=useState(preferredDate ? 7 : 2);
  const [focusDate,setFocusDate]=useState(preferredDate);
  const [radius,setRadius]=useState(120);
  const [retry,setRetry]=useState(0);
  const [result,setResult]=useState<SuggestionResult|null>(initial??null);
  const [error,setError]=useState("");
  useEffect(()=>{
    if(initial && range===2 && !retry)return;
    const controller=new AbortController();
    onLoad?.(null);
    fetch(eventKind?"/api/events/"+encodeURIComponent(sessionId)+"/reschedule?kind="+eventKind+"&days="+range:(match&&!training?"/api/matchcenter/":"/api/training-sessions/")+encodeURIComponent(sessionId)+"/reschedule?days="+range,{signal:controller.signal})
    .then(async res=>{
      const data=await res.json();
      if(!res.ok)throw new Error(data.error);
      if(!controller.signal.aborted){setResult(data);onLoad?.(data);}
    }).catch(err=>{if(!controller.signal.aborted)setError(err instanceof Error?err.message:"Termine konnten nicht geladen werden.")});
    return ()=>controller.abort();
  },[sessionId,range,retry,initial,match,onLoad,eventKind,training]);
  const candidates = useMemo(() => {
    const slots = result?.slots ?? [];
    if (!focusDate) return slots;
    const sameDay = slots.filter(s => s.date === focusDate);
    return preferredOffset == null ? sameDay : sameDay.sort((a,b) =>
      Math.abs(a.offset-preferredOffset) - Math.abs(b.offset-preferredOffset));
  }, [result, focusDate, preferredOffset]);
  const options = useMemo(() => {
    if (!match || !result) return null;
    return candidates.filter(s => Math.abs(s.offset) <= radius)
      .sort((a,b) => a.date.localeCompare(b.date) || a.startsAt.localeCompare(b.startsAt))
      .map(s => {
        const id = s.date+" "+s.startsAt;
        return <option key={id} value={id}>{s.endDate?moveLabel(s).replace(/\.\d{4}/g,".").replace(" · Ganztägig",""):moveLabel(s)}</option>;
      });
  }, [match, result, radius, candidates]);
  const original=result?.original??fallback;
  if(result?.pending)return <div className={styles.note} role="status">Anfrage offen · {moveLabel(result.pending)}. Bis zur Bewilligung bleibt der bisherige Termin gültig.</div>;
  const slots=bestDays(candidates,radius);
  const wider=candidates.find(s=>Math.abs(s.offset)>radius);
  return <section className={styles.box} aria-label="Termin finden">
    <div className={styles.row}><strong><CalendarClock size={18} aria-hidden/> Passende Termine</strong>
      {focusDate ? <button type="button" onClick={() => {setFocusDate(undefined);onLoad?.(result)}}>Alle Tage anzeigen</button> :
      <select aria-label="Tage rund um den Termin" value={range} onChange={e=>{setResult(+e.target.value===2?initial??null:null);setError("");setRange(+e.target.value)}}>
        <option value={2}>± 2 Tage</option><option value={7}>± 7 Tage</option>
      </select>}</div>
    {focusDate && <strong>Gewählt · {moveDate(focusDate)}</strong>}
    {focusDate && preferredOffset != null && result && <p role="status">
      {preferredOffset > 0 ? "+" : ""}{preferredOffset} Min. · {candidates.some(s=>s.offset===preferredOffset) ? "Termin verfügbar" : "Nicht verfügbar · Alternativen prüfen"}
    </p>}
    <p>Bisher · {moveLabel(original)}</p>
    {!original.allDay&&(!eventKind||!!result)&&<div className={styles.tabs} aria-label="Abweichung vom Beginn" role="group">
      {[0,30,60,120].map((m,i)=><button type="button" key={m} aria-pressed={m===radius} onClick={()=>{if(match&&result)onLoad?.(result);setRadius(m)}}>{["Gleich","± 30 Min.","± 1 Std.","± 2 Std."][i]}</button>)}
    </div>}
    <div aria-live="polite" aria-busy={!result && !error}>
      {error?<p>{error} <button type="button" onClick={()=>{setError("");setRetry(n=>n+1)}}>Erneut prüfen</button></p>:!result?<p>Belegungen werden geprüft …</p>:<>
      <p>{result.people?result.people+(eventKind?" Personen berücksichtigt":" Personen im Kader und Staff"):"Keine Personen hinterlegt"} · {result.resources.join(" · ")||"Keine Anlage zugeteilt"}</p>
      <div className={styles.choices}>
      {slots.map((s,i)=>{
        const on=s.date===value.date&&s.startsAt===value.startsAt&&s.endsAt===value.endsAt;
        return <button key={s.date} type="button" className={styles.slot} aria-pressed={on} onClick={()=>choose(s)}>
          <span><b>{s.endDate?moveLabel(s):day(s.date)}</b><small>{i===0?"Empfohlen · ":""}{s.offset?Math.abs(s.offset)+" Min. "+(s.offset>0?"später":"früher"):s.allDay?"Gleiche Dauer":"Wie bisher"}</small></span>
          {!s.endDate&&<b>{s.startsAt}–{s.endsAt}</b>}{on?<Check size={17}/>:<ChevronRight size={17}/>}
        </button>
      })}
      </div>
      {match&&slots.length>0&&(!original.allDay||candidates.length>slots.length)&&<label className={styles.row}>{original.allDay?"Weitere Termine":"Weitere freie Zeiten"}
        <select className="max-w-full" value={value.date+" "+value.startsAt} onChange={e=>{
          const choice=candidates.find(s=>s.date+" "+s.startsAt===e.target.value);
          if(choice)choose(choice);
        }}><option value=" ">Termin auswählen</option>
          {options}
        </select></label>}
      {!slots.length&&<p>Kein passender Termin. {focusDate && !wider ? "Alle Tage anzeigen, um Alternativen zu prüfen." : wider?<button type="button" onClick={()=>setRadius(120)}>Mit ± 2 Std. ist {day(wider.date)} um {wider.startsAt} möglich.</button>:range===2?<button type="button" onClick={()=>{setResult(null);setRange(7)}}>7 Tage prüfen</button>:"Bitte manuell prüfen."}</p>}

      </>}
    </div>
    <div className={styles.note}>{result?.direct?"Direkte Verschiebung ohne Freigabe. Die Verfügbarkeit wird beim Speichern erneut geprüft.":<>{match?"Spielbetrieb prüft die Belegung erneut.":"Nur diese Einheit · keine Teilnahmezusage."} Bis zur Freigabe gilt der bisherige Termin.</>}</div>
  </section>;
}

type RequestRow={requester?:{name:string;imageUrl:string|null};id:string;summary:string;mine:boolean;originalStart:string;originalEnd:string;targetStart:string;targetEnd:string;timezone:string;status:string};
const endpoint="/api/training-sessions/move-requests";
const labels:Record<string,string>={DIRECT:"Direkt verschoben",PENDING:"Offen",REJECTED:"Abgelehnt",APPROVED:"Bewilligt",WITHDRAWN:"Zurückgezogen"};
function period(a:string,b:string,timeZone:string,summary:string){
  return moveLabel(localInterval(new Date(a),new Date(b),timeZone,summary.startsWith("Ganztägig · ")));
}
export function MovePeriods({request:r}:{request:Pick<RequestRow,"summary"|"originalStart"|"originalEnd"|"targetStart"|"targetEnd"|"timezone"|"status">}){
  return <div className={styles.periods} aria-label="Terminvergleich" role="group">
        <div><small>Bisher</small>{period(r.originalStart,r.originalEnd,r.timezone,r.summary)}</div>
        <div><small>{r.status==="DIRECT"?"Verschoben":r.status==="APPROVED"?"Bewilligt":"Vorgeschlagen"}</small>{period(r.targetStart,r.targetEnd,r.timezone,r.summary)}</div>
      </div>;
}

export function TrainingMoveQueue({expanded=false}:{expanded?:boolean}={}){
  const router=useRouter();
  const [rows,setRows]=useState<RequestRow[]>([]);
  const [visible,setVisible]=useState(expanded);
  const [history,setHistory]=useState(false);
  const [loadFailed,setLoadFailed]=useState(false);
  const [cursor,setCursor]=useState("");
  const [more,setMore]=useState(false);
  const [version,setVersion]=useState(0);
  const [saving,setSaving]=useState(false);
  const [loading,setLoading]=useState(true);
  const [message,setMessage]=useState("");
  useEffect(()=>{
    const controller=new AbortController();
    if(!visible)return;
    fetch(endpoint+"?"+(history?"history=1&":"")+(cursor?"after="+encodeURIComponent(cursor):""),{signal:controller.signal}).then(async res=>{
      if(!res.ok)throw new Error();
      const list=await res.json();
      if(!controller.signal.aborted){setMore(res.headers.get("X-More")==="1");setRows(old=>cursor?[...old,...list]:list);}
    }).catch(()=>{if(!controller.signal.aborted){setLoadFailed(true);setMessage("Anfragen konnten nicht geladen werden.")}})
    .finally(()=>{if(!controller.signal.aborted)setLoading(false)});
    return ()=>controller.abort();
  },[history,version,cursor,visible]);
  async function decide(id:string,decision:string){
    setSaving(true);
    try{
      const res=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id,decision})});
      if(!res.ok)throw new Error((await res.json()).error);
      setRows(prev=>prev.filter(r=>r.id!==id));
      setMessage(labels[decision]+(decision==="APPROVED"?" · Termin verschoben.":" · Termin unverändert."));
      router.refresh();
    }catch(err){setMessage(err instanceof Error?err.message:"Entscheidung fehlgeschlagen.")}
    finally{setSaving(false)}
  }
  return <details open={expanded||undefined} onToggle={event=>{if(event.currentTarget.open)setVisible(true)}} className={styles.box}>
    <summary>{expanded ? history ? "Bisherige Entscheidungen" : "Offene Anfragen" : "Spielbetrieb · Verschiebungsanfragen"} {!visible ? "" : loading ? "…" : !loadFailed && !history ? "· "+rows.length+(more?"+":"") : ""}</summary>
    <div className={styles.toolbar}>{["Offen","Verlauf","Aktualisieren"].map((label,i)=><button type="button" key={label} disabled={saving} aria-label={i===2?"Aktualisieren":undefined} aria-pressed={i<2?i===+history:undefined}
      onClick={()=>{setLoadFailed(false);setCursor("");setMore(false);setMessage("");setRows([]);setLoading(true);if(i<2)setHistory(i===1);setVersion(v=>v+1)}}>{i===2?<RefreshCw size={16} aria-hidden/>:label}</button>)}</div>
    {message||loading ? <p role="status">{message||"Anfragen werden geladen …"}</p> : !rows.length ?
      <div role="status" className={styles.empty}>
        <CalendarCheck size={22} aria-hidden/>
        {history?"Noch keine Entscheidungen":"Keine offenen Anfragen"}
      </div> : null}
    {loadFailed&&<button type="button" onClick={()=>{setLoadFailed(false);setMessage("");setLoading(true);setVersion(v=>v+1)}}>Erneut versuchen</button>}
    {rows.map(r=><div key={r.id} className={styles.entry}>
      <div className={styles.row}><strong>{r.summary}</strong><span data-sce-status-tone={sceStatusTone(labels[r.status])} className={styles.badge}>{labels[r.status]}{r.mine?" · Meine Anfrage":""}</span></div>
      {r.requester?.name&&<p className="flex items-center gap-2"><AccountAvatar size={24} initials={r.requester.name.split(" ").map(x=>x[0]).slice(0,2).join("")} imageUrl={r.requester.imageUrl}/>{r.requester.name}</p>}
      <MovePeriods request={r} />
      {r.status==="PENDING"&&<div className={styles.row}>{(r.mine?["WITHDRAWN"]:["REJECTED","APPROVED"]).map(d=>
        <button key={d} type="button" disabled={saving||loading} className={d==="APPROVED"?styles.primary:undefined} onClick={()=>void decide(r.id,d)}>
          {d==="APPROVED"?"Prüfen & bewilligen":d==="WITHDRAWN"?"Zurückziehen":"Ablehnen"}</button>)}</div>}
    </div>)}
    {more&&!loading&&!loadFailed&&rows.length>0&&<button type="button" disabled={saving} onClick={()=>{setMessage("");setLoading(true);setCursor(rows[rows.length-1].id)}}>Weitere Anfragen</button>}
  </details>;
}
