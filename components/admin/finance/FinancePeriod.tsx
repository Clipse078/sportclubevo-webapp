"use client";
import {useSeason} from "./SeasonProvider";
import {seasonSlice} from "@/lib/finance/finance-season";
import { useId, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, ChevronDown, Check } from "lucide-react";
import s from "./financePeriod.module.css";

const translations:Record<string,string[]> = {
 de:["Zeitraum","Monat","Monate","Alle","Von","Bis","Übernehmen","Abbrechen","Vorheriger Zeitraum","Nächster Zeitraum","Endmonat liegt vor dem Startmonat.","Letzte","Aktueller Monat"],
 en:["Period","month","months","All","From","To","Apply","Cancel","Previous period","Next period","End month precedes start month.","Last","Latest month"],
 fr:["Période","mois","mois","Tout","De","À","Appliquer","Annuler","Période précédente","Période suivante","Fin antérieure au début.","Derniers","Dernier mois"],
 it:["Periodo","mese","mesi","Tutti","Da","A","Applica","Annulla","Periodo precedente","Periodo successivo","Fine prima dell’inizio.","Ultimi","Ultimo mese"]
};
type Props={keys:string[];start:string;end:string;locale:string;cutoff:string|null;anchor?:string;future?:boolean;update:(a:string,b:string,rolling?:number)=>void};
export function FinancePeriod({keys,start,end,locale,cutoff,anchor,future,update}:Props){
 const id=useId();
 const toggle=useRef<HTMLButtonElement>(null);
 const [draft,edit]=useState<[string,string]|null>(null);
 const w=translations[locale.slice(0,2)]??translations.en;
 const a=keys.indexOf(start), b=keys.indexOf(end), size=b-a+1;
 const last=keys.length-1;
 const presetEnd=anchor&&keys.includes(anchor)?keys.indexOf(anchor):last;
 const season=seasonSlice(keys.slice(0,presetEnd+1),useSeason());
 const throughToday=!anchor||!!cutoff;
 const seasonal=throughToday&&season&&season.start===start&&season.end===end;
 const seasonText=({de:"Saison",fr:"Saison",it:"Stagione"} as Record<string,string>)[locale.slice(0,2)]??"Season";
 const month=(key:string)=>new Intl.DateTimeFormat(locale,{month:"short",year:"numeric",timeZone:"UTC"}).format(new Date(key+"-01T00:00:00Z"));
 const finish=cutoff?.slice(0,7)===end?new Intl.DateTimeFormat(locale,{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"}).format(new Date(cutoff+"T00:00:00Z")):month(end);
 const title=start===end?(finish===month(end)?finish:w[5]+" "+finish):month(start)+" – "+finish;
 const wholeMonth=({de:"Ganzer Monat",fr:"Mois entier",it:"Mese intero"} as Record<string,string>)[locale.slice(0,2)]??"Full month";
 const close=()=>{edit(null);toggle.current?.focus()};
 const move=(offset:number)=>{edit(null);update(keys[a+offset],keys[b+offset])};
 return <div className={s.controls} onKeyDown={e=>{if(draft&&e.key==="Escape"){e.preventDefault();close()}}}>
   <div className={s.presets}>
    {season&&<button type="button" aria-pressed={!!seasonal} title={month(season.start)+" – "+month(season.end)} onClick={()=>{edit(null);update(season.start,season.end,0)}}>{seasonText} {season.name}</button>}
    {[1,3,6,12].filter(n=>n<=presetEnd+1&&(n<keys.length||future)&&!(season&&keys[presetEnd+1-n]===season.start&&keys[presetEnd]===season.end)).map(n=><button key={n} type="button" aria-pressed={!seasonal&&size===n&&b===presetEnd&&throughToday}
      title={month(keys[presetEnd+1-n])+" – "+month(keys[presetEnd])}
      onClick={()=>{edit(null);update(keys[presetEnd+1-n],keys[presetEnd],anchor?n:undefined)}}>{n===1?new Intl.DateTimeFormat(locale,{month:"long",year:keys.length>12?"numeric":undefined,timeZone:"UTC"}).format(new Date(keys[presetEnd]+"-01T00:00:00Z")):n+" "+w[2]}</button>)}
    {(future||!season||season.start!==keys[0]||season.end!==keys[last])&&<button type="button" aria-pressed={size===keys.length&&!(anchor&&cutoff)&&!seasonal} onClick={()=>{edit(null);update("","")}}>{keys.length===1?wholeMonth:[w[3],keys.length,w[2]].join(" ")}</button>}
   </div>
   <div className={s.navigator}>
     <button type="button" aria-label={w[8]} title={w[8]} disabled={a<size} onClick={()=>move(-size)}><ChevronLeft size={17}/></button>
     <button type="button" ref={toggle} aria-expanded={!!draft} aria-controls={id}
       onClick={()=>edit(draft?null:[start,end])}><CalendarDays size={16}/>{title}<ChevronDown size={15}/></button>
     <button type="button" aria-label={w[9]} title={w[9]} disabled={b+size>last} onClick={()=>move(size)}><ChevronRight size={17}/></button>
   </div>
   <div id={id} hidden={!draft} className={s.editor}>
    {draft&&<>
     {draft.map((value,i)=><label key={i}>{w[4+i]}
       <select value={value} onChange={e=>edit(i?[draft[0],e.target.value]:[e.target.value,draft[1]])}>
        {keys.map(k=><option key={k} value={k}>{month(k)}</option>)}
       </select></label>)}
     <button type="button" onClick={close}>{w[7]}</button>
     <button type="button" disabled={draft[0]>draft[1]} onClick={()=>{update(...draft);close()}}><Check size={16}/>{w[6]}</button>
     {draft[0]>draft[1]&&<small role="alert">{w[10]}</small>}
    </>}
   </div>
 </div>
}
