"use client";
import { OperationForm, type OperationAction } from "./OperationForm";

import { useMemo, useState } from "react";
import { moves, requiresReason } from "./inventory";

const field="min-h-11 block mt-1 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 text-base";
const button="fca-button-secondary min-h-11";
type Movement=keyof typeof moves;
type MovementProps={
  action:OperationAction;
  loan?:{holder:string;quantity:number;dates?:[string,number][]};
  free:number;
  repairs:number;
};

export function StockMovement({action,loan,free,repairs}:MovementProps){
  const [kind,setKind]=useState<Movement>(loan?"return":"receive");
  const [target,selectDate]=useState("");
  const dates=loan?.dates??[];
  const group=target?dates.find(([date])=>(date||"undated")===target):undefined;
  const limit=group?.[1] ?? loan?.quantity ?? (kind==="receive"?9999999:kind==="repair"||kind==="discard"?repairs:free);
  const options:Movement[]=loan?["return","broken","missing"]:["receive","damage","repair","loss","discard"];
  const reason=requiresReason(kind);
  return <OperationForm action={action} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_7rem_auto] sm:items-end">
    {loan&&<input type="hidden" name="holder" value={loan.holder}/>}
    <label className="min-w-0">Bewegung
      <select className={field} name="action" value={kind} onChange={e=>setKind(e.target.value as Movement)}>
        {options.map(k=><option key={k} value={k}
          disabled={k==="repair"||k==="discard"?!repairs:k==="damage"||k==="loss"?!free:false}>{moves[k]}</option>)}
      </select>
    </label>
    <label className="min-w-0">Menge<input className={field} type="number" name="quantity" min={1} max={limit} defaultValue={1} required/></label>
    {dates.length>1&&<label className="min-w-0 sm:col-span-full">Ausleihe
      <select className={field} name="returnDue" value={target} onChange={e=>selectDate(e.target.value)}>
        <option value="">Älteste Frist zuerst · {loan?.quantity} Stück</option>
        {dates.map(([date,n])=><option key={date} value={date||"undated"}>
          {date?date.split("-").reverse().join("."):"Ohne Frist"} · {n} Stück
        </option>)}
      </select>
      {group&&<span aria-live="polite" className="text-slate-600">Nur diese Frist · maximal {limit} Stück</span>}
    </label>}
    {reason&&<label className="sm:col-span-full">Grund
      <input className={field} required maxLength={300} name="movementNote" placeholder="Kurzer Sachverhalt ohne Personendaten"/>
    </label>}
    <button className={(loan?"fca-button-primary min-h-11":button)+(reason||dates.length>1?" sm:col-span-full sm:justify-self-start":" sm:row-start-1 sm:col-start-3")}>
      {kind==="return"?"Zurücknehmen":kind==="broken"?"In Reparatur übernehmen":kind==="loss"||kind==="missing"||kind==="discard"?"Ausbuchung bestätigen":"Buchen"}
    </button>
  </OperationForm>;
}

export type StockSummary={
  id:string; title:string; category:string; location:string; responsible:string; sample:boolean;
  free:number; total:number; repair:number; late:number; soon:number; firstLate:string; firstSoon:string; borrowed:number; low:boolean; archive:boolean;
};
const filters={all:"Aktiv",late:"Überfällig",soon:"Nächste 7 Tage",out:"Ausgeliehen",repair:"Reparatur",low:"Nachbestellen",archive:"Archiv"};
type Filter=keyof typeof filters;
const match=(x:StockSummary,key:Filter)=>key==="archive"?x.archive:!x.archive&&
  (key==="all"|| (key==="out"?x.borrowed>0:Boolean(x[key])));
const size=25;

export function StockList({items}:{items:StockSummary[]}){
  const [q,search]=useState("");
  const [filter,setFilter]=useState<Filter>("all");
  const [offset,setOffset]=useState(0);
  const keys=Object.keys(filters) as Filter[];
  const terms=q.trim().toLocaleLowerCase("de").split(/\s+/);
  const index=useMemo(()=>items.map(x=>({x,text:[x.title,x.category,x.location,x.responsible].join(" ").toLocaleLowerCase("de")})),[items]);
  const results=index.filter(({text})=>terms.every(word=>text.includes(word))).map(({x})=>x);
  const matches=results.filter(x=>match(x,filter));
  if(filter==="soon")matches.sort((a,b)=>a.firstSoon.localeCompare(b.firstSoon));
  const start=offset<matches.length?offset:0;
  const reset=()=>{search("");setFilter("all");setOffset(0)};
  return <>
    <div className="flex flex-wrap items-center gap-2">
      <input type="search" className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-base md:max-w-xs"
        aria-label="Material suchen" placeholder="Artikel, Standort oder Person" maxLength={100} autoComplete="off" value={q}
        onChange={e=>{search(e.target.value);setOffset(0)}}/>
      <div role="group" aria-label="Bestand" className="flex flex-wrap gap-1">
        {keys.map(k=><button key={k} type="button" aria-pressed={filter===k}
          className={"min-h-11 rounded-xl px-3 "+(filter===k?"bg-orange-50 font-semibold text-amber-950 ring-1 ring-orange-200":"hover:bg-slate-50")}
          onClick={()=>{setFilter(k);setOffset(0)}}>{filters[k]} <span className="tabular-nums">{results.filter(x=>match(x,k)).length}</span></button>)}
      </div>
    </div>
    <section aria-label="Materialbestand" className="overflow-hidden rounded-2xl border border-slate-200 [overflow-wrap:anywhere]">
      <div className="flex min-h-14 items-center justify-between px-4">
        <h2 className="font-semibold" role="status">Artikel · {matches.length}</h2>
        {(q||filter!=="all")&&<button type="button" className="min-h-11 underline" onClick={reset}>Zurücksetzen</button>}
      </div>
      {!matches.length&&<p className="border-t p-5">{!items.length?"Noch kein Material erfasst.":"Keine Artikel in dieser Ansicht."}</p>}
      {matches.slice(start,start+size).map(x=><a key={x.id} href={"/vereinsleitung/material?item="+encodeURIComponent(x.id)+"#inventory"}
        className="grid items-center gap-2 border-t border-slate-200 p-4 hover:bg-slate-50 focus-visible:outline-2 focus-visible:-outline-offset-2 sm:grid-cols-[2fr_1fr_1fr_1fr]">
        <div><strong>{x.title}</strong><p>{x.sample&&"Testartikel · "}{x.category}</p></div>
        <div>{x.location}<p className="text-slate-600">{x.responsible}</p></div>
        <strong className="tabular-nums">{x.free} / {x.total} verfügbar</strong>
        <div>{x.late>0&&<p className="text-red-800">Überfällig · {x.late} Stück · älteste Frist {x.firstLate.split("-").reverse().join(".")}</p>}
          {x.soon>0&&<p className="text-amber-900">{x.soon} in den nächsten 7 Tagen · erste Frist {x.firstSoon.split("-").reverse().join(".")}</p>}
          {x.low&&!x.archive&&<p className="text-amber-900">Nachbestellen</p>}
          {x.repair>0&&<p>{x.repair} in Reparatur</p>}{x.borrowed>0&&<p>{x.borrowed} ausgeliehen</p>}</div>
      </a>)}
    </section>
    {matches.length>size&&<div className="flex items-center justify-between">
      <button type="button" className={button} disabled={!start} onClick={()=>setOffset(start-size)}>Zurück</button>
      <span aria-live="polite">{start+1}–{Math.min(matches.length,start+size)} von {matches.length}</span>
      <button type="button" className={button} disabled={start+size>=matches.length} onClick={()=>setOffset(start+size)}>Weiter</button>
    </div>}
  </>;
}

export function Stocktake({action,free,lastCount}:{
  action:OperationAction; free:number; lastCount?:string;
}){
  const [raw,setRaw]=useState("");
  const delta=/^\d{1,7}$/.test(raw)?Number(raw)-free:null;
  const changed=delta!==null && delta!==0;
  return <details className="mt-3 border-t border-slate-200">
    <summary className="cursor-pointer py-3 font-semibold">Inventur
      {lastCount&&<span className="ml-2 text-sm font-normal text-slate-600">Zuletzt am {lastCount.split("-").reverse().join(".")}</span>}
    </summary>
    <OperationForm action={action} className="grid gap-3">
      <input type="hidden" name="action" value="count"/>
      <p className="text-slate-600">Nur einsatzbereite Stücke im Lager zählen. Ausleihen und Reparaturen bleiben unverändert.</p>
      <label>Gezählt im Lager
        <input type="text" inputMode="numeric" pattern="[0-9]{1,7}" name="quantity" className={field}
          required value={raw} onChange={e=>setRaw(e.target.value)}/>
      </label>
      <output className="font-medium">Soll {free} Stück{delta===null?"":delta===0?" · Bestand stimmt":" · Differenz "+(delta>0?"+":"")+delta+" Stück"}</output>
      <label>{changed?"Grund für die Abweichung":"Vermerk (optional)"}
        <input className={field} name="movementNote" maxLength={300} required={changed}/>
      </label>
      <label className="flex min-h-11 cursor-pointer items-center gap-2">
        <input key={raw} type="checkbox" name="confirmCount" value="yes" className="size-5 shrink-0" required/>
        {delta===null?"Zählung bestätigen":Number(raw)+" freie Stück bestätigen"}
      </label>
      <button className={button} disabled={delta===null}>{changed?"Bestand korrigieren":"Zählung speichern"}</button>
    </OperationForm>
  </details>;
}
