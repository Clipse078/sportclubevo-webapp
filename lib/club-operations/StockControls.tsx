"use client";
import { ChevronRight } from "lucide-react";
import { NativeSwitch } from "@/components/ui/SwitchToggle";
import { OperationForm, type OperationAction } from "./OperationForm";

import { useMemo, useRef, useState } from "react";
import { moves, requiresReason, stockFilters as filters, type StockFilter as Filter } from "./inventory";
import type { MovementPage } from "./inventory";
import {trackingLabels,type TrackingMode} from "./inventory-tracking";

const field="min-h-11 block mt-1 w-full min-w-0 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-base";
const button="fca-button-secondary min-h-11";
type Movement=keyof typeof moves;
type MovementProps={
  action:OperationAction;
  loan?:{holder:string;quantity:number;dates?:[string,number][]};
  free:number;
  repairs:number;
  trackingMode?:TrackingMode;total?:number;
};

export function StockMovement({action,loan,free,repairs,trackingMode="quantity",total=free+repairs}:MovementProps){
  const [kind,setKind]=useState<Movement>(loan?"return":trackingMode==="serialized"&&total>=1?(free>0?"damage":repairs>0?"repair":"loss"):"receive");
  const [target,selectDate]=useState("");
  const dates=loan?.dates??[];
  const group=target?dates.find(([date])=>(date||"undated")===target):undefined;
  const limit=group?.[1] ?? loan?.quantity ?? (kind==="receive"?(trackingMode==="serialized"?1-total:9999999):kind==="repair"||kind==="discard"?repairs:free);
  const options:Movement[]=loan?["return","broken","missing"]:trackingMode==="consumable"?["receive","consume","loss"]:["receive","damage","repair","loss","discard"];
  const reason=requiresReason(kind);
  return <OperationForm action={action} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_7rem_auto] sm:items-end">
    {loan&&<input type="hidden" name="holder" value={loan.holder}/>}
    <label className="min-w-0">Bewegung
      <select aria-label="Bewegung" className={field} name="action" value={kind} onChange={e=>setKind(e.target.value as Movement)}>
        {options.map(k=><option key={k} value={k}
          disabled={k==="receive"&&trackingMode==="serialized"?total>=1:k==="repair"||k==="discard"?!repairs:k==="damage"||k==="loss"||k==="consume"?!free:false}>{moves[k]}</option>)}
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
      {group&&<span aria-live="polite" className="text-[color:var(--text-2)]">Nur diese Frist · maximal {limit} Stück</span>}
    </label>}
    {reason&&<label className="sm:col-span-full">Grund
      <input className={field} required maxLength={300} name="movementNote" placeholder="Kurzer Sachverhalt ohne Personendaten"/>
    </label>}
    <button className={(loan?"fca-button-primary min-h-11":button)+(reason||dates.length>1?" sm:col-span-full sm:justify-self-start":" sm:row-start-1 sm:col-start-3")}>
      {kind==="consume"?"Verbrauch bestätigen":kind==="return"?"Zurücknehmen":kind==="broken"?"In Reparatur übernehmen":kind==="loss"||kind==="missing"||kind==="discard"?"Ausbuchung bestätigen":"Buchen"}
    </button>
  </OperationForm>;
}

export type StockSummary={
  id:string; title:string; category:string; location:string; responsible:string; sample:boolean;
  trackingMode?:TrackingMode;serialNumber?:string;
  free:number; total:number; repair:number; late:number; soon:number; firstLate:string; firstSoon:string; borrowed:number; reserved:number; low:boolean; archive:boolean;
};
const match=(x:StockSummary,key:Filter)=>key==="archive"?x.archive:!x.archive&&
  (key==="all"|| (key==="out"?x.borrowed>0:Boolean(x[key])));
const size=25;

export function StockList({items, initialFilter="all", canIssue=false}:{
  items:StockSummary[]; initialFilter?:Filter; canIssue?:boolean;
}){
  const [q,search]=useState("");
  const [filter,setFilter]=useState<Filter>(initialFilter);
  const [category,setCategory]=useState("");
  const [location,setLocation]=useState("");
  const {categories,locations}=useMemo(()=>{
    const values=(key:"category"|"location")=>Array.from(new Set(items.map(x=>x[key])))
      .sort((a,b)=>(a||"").localeCompare(b||"","de"));
    return {categories:values("category"),locations:values("location")};
  },[items]);
  const [offset,setOffset]=useState(0);
  const keys=Object.keys(filters) as Filter[];
  const terms=q.trim().toLocaleLowerCase("de").split(/\s+/);
  const index=useMemo(()=>items.map(x=>({x,text:[x.title,x.category,x.location,x.responsible,x.serialNumber].join(" ").toLocaleLowerCase("de")})),[items]);
  // Prefix the exact values to keep a missing category or location selectable.
  const results=index.filter(({x,text})=>(!category||category==="="+x.category)
    &&(!location||location==="="+x.location)&&terms.every(word=>text.includes(word))).map(({x})=>x);
  const counts=keys.map(key=>({key,count:results.filter(x=>match(x,key)).length}));
  const overdue=counts.find(entry=>entry.key==="late")?.count??0;
  const choose=(key:Filter)=>{setFilter(key);setOffset(0)};
  const matches=results.filter(x=>match(x,filter));
  if(filter==="late")matches.sort((a,b)=>a.firstLate.localeCompare(b.firstLate));
  if(filter==="soon")matches.sort((a,b)=>a.firstSoon.localeCompare(b.firstSoon));
  const start=offset<matches.length?offset:0;
  const reset=()=>{search("");setCategory("");setLocation("");setFilter("all");setOffset(0)};
  return <>
    <div className="flex flex-wrap items-center gap-2">
      <input type="search" className="min-h-11 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-base md:max-w-xs"
        aria-label="Material suchen" placeholder="Artikel, Standort oder Person" maxLength={100} autoComplete="off" value={q}
        onChange={e=>{search(e.target.value);setOffset(0)}}/>
      {(categories.length>1||locations.length>1||category||location)&&<div className="flex w-full min-w-0 max-w-full gap-2 md:w-auto">
        {(categories.length>1||category)&&<select aria-label="Nach Kategorie filtern" className={field+" mt-0 flex-1 md:basis-44 md:max-w-48"}
          value={category} onChange={e=>{setCategory(e.target.value);setOffset(0)}}>
          <option value="">Kategorie</option>
          {categories.map(v=><option key={v} value={"="+v}>{v||"Ohne Kategorie"}</option>)}
        </select>}
        {(locations.length>1||location)&&<select aria-label="Nach Standort filtern" className={field+" mt-0 flex-1 md:basis-44 md:max-w-48"}
          value={location} onChange={e=>{setLocation(e.target.value);setOffset(0)}}>
          <option value="">Standort</option>
          {locations.map(v=><option key={v} value={"="+v}>{v||"Ohne Standort"}</option>)}
        </select>}
      </div>}
      <div className="flex w-full min-w-0 flex-wrap items-center gap-2 md:hidden">
        <select aria-label="Bestandsansicht" className={field+" mt-0 flex-1 basis-28"} value={filter}
          onChange={e=>choose(e.target.value as Filter)}>
          {counts.map(({key,count})=><option key={key} value={key}>{filters[key]} · {count}</option>)}
        </select>
        {filter==="all"&&overdue>0&&<button type="button" className="min-h-11 rounded-xl px-1 text-sm font-semibold hover:bg-[var(--surface-2)]"
          onClick={()=>choose("late")}><span className="rounded-lg px-2 py-2" data-sce-status-tone="danger">Überfällig · {overdue}</span></button>}
      </div>
      <div role="group" aria-label="Bestand" className="hidden flex-wrap gap-1 md:flex">
        {counts.map(({key:k,count})=><button key={k} type="button" aria-pressed={filter===k}
          className={"min-h-11 rounded-xl px-3 "+(filter===k?"bg-[var(--sce-color-surface-selected)] font-semibold ring-1 ring-[var(--sce-primary)]":"hover:bg-[var(--surface-2)]")}
          onClick={()=>choose(k)}>{filters[k]} <span className="tabular-nums">{count}</span></button>)}
      </div>
    </div>
    <section aria-label="Materialbestand" className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] [overflow-wrap:anywhere]">
      <div className="flex min-h-12 items-center justify-between gap-3 bg-[var(--surface-2)] px-4">
        <h2 className="font-semibold" role="status">Artikel · {matches.length}</h2>
        {(q||category||location||filter!=="all")&&<button type="button" className="min-h-11 underline" onClick={reset}>Zurücksetzen</button>}
      </div>
      <div aria-hidden="true" className="hidden lg:grid lg:grid-cols-[minmax(0,1fr)_8rem] gap-x-2 border-t border-[var(--border)] px-4 py-2 text-xs font-semibold text-[color:var(--text-2)]">
        <div className="grid grid-cols-[1.4fr_1fr_1.2fr_1.3fr] gap-x-4">
          <span>Artikel & Kategorie</span><span>Standort & Verantwortung</span><span>Verfügbarkeit</span><span>Handlungsbedarf</span>
        </div>
      </div>
      {!matches.length&&<p className="border-t p-5">{!items.length?"Noch kein Material erfasst.":"Keine Artikel in dieser Ansicht."}</p>}
      {matches.slice(start,start+size).map(x=>{
        const href="/vereinsleitung/material?"+new URLSearchParams({item:x.id,...(filter==="all"?{}:{bestand:filter})});
        const action=x.archive?null:filter==="repair"&&x.repair>0
          ?{label:"Reparaturen",anchor:"#bestand-aendern"}
          :x.borrowed>0&&(filter==="out"||x.late>0||x.soon>0)
            ?{label:"Ausleihen",anchor:"#ausleihen"}
            :x.trackingMode==="consumable"&&x.free>0?{label:"Verbrauch",anchor:"#bestand-aendern"}:canIssue&&x.free>0?{label:"Ausgeben",anchor:"#ausgeben"}:null;
        return <div key={x.id} className="grid items-center border-t border-[var(--border)] lg:grid-cols-[minmax(0,1fr)_8rem] lg:gap-x-2 lg:pr-4">
        <a href={href+"#inventory"}
          className="relative grid grid-cols-2 items-start gap-x-3 gap-y-1.5 px-4 py-3 hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:-outline-offset-2 lg:grid-cols-[1.4fr_1fr_1.2fr_1.3fr] lg:items-center lg:gap-x-4 lg:pr-0">
        <div><strong>{x.title}</strong><p className="text-[color:var(--text-2)]">{[x.sample&&"Testartikel",x.category,x.trackingMode&&x.trackingMode!=="quantity"&&trackingLabels[x.trackingMode],x.serialNumber].filter(Boolean).join(" · ")}</p></div>
        <div className="pr-4 text-xs lg:pr-0 lg:text-sm">{x.location}<p className="text-[color:var(--text-2)]">{x.responsible}</p></div>
        <div className="tabular-nums">
          <strong>{x.free} / {x.total} verfügbar</strong>
          <div aria-hidden="true" className="my-1.5 h-1.5 w-full max-w-40 overflow-hidden rounded-full bg-[var(--surface-3)]">
            <div className={x.low?"h-full bg-[var(--sce-color-status-warning)]":"h-full bg-[var(--sce-color-status-success)]"} style={{width:(x.total>0?100*x.free/x.total:0)+"%"}}/>
          </div>
          <div className="flex flex-wrap gap-x-3 text-xs text-[color:var(--text-2)]">
            {x.borrowed>0&&<p>{x.borrowed} ausgeliehen</p>}{x.reserved>0&&<p>{x.reserved} reserviert</p>}{x.repair>0&&<p>{x.repair} in Reparatur</p>}
          </div>
        </div>
        <div className="space-y-1 pr-6 text-sm tabular-nums">
          {x.late>0&&<p><span className="inline-block rounded-md px-2 py-1 font-semibold" data-sce-status-tone="danger">Überfällig · {x.late} Stück</span><br/>Seit <time dateTime={x.firstLate} className="whitespace-nowrap">{x.firstLate.split("-").reverse().join(".")}</time></p>}
          {x.soon>0&&<p><span className="inline-block rounded-md px-2 py-1" data-sce-status-tone="waiting">{x.soon} bald fällig</span> · ab <time dateTime={x.firstSoon} className="whitespace-nowrap">{x.firstSoon.split("-").reverse().join(".")}</time></p>}
          {x.low&&!x.archive&&<span data-sce-status-tone="waiting" className="inline-block rounded-full px-2 py-1 text-xs font-semibold">Nachbestellen</span>}
        </div>
        <ChevronRight aria-hidden="true" data-icon-tone="inherit" size={18} className="absolute right-3 top-3 text-[color:var(--text-2)] lg:hidden"/>
        </a>
        {action&&<a className={button+" mx-4 mb-2 w-fit px-3 lg:m-0 lg:justify-self-end"}
          aria-label={action.label+" · "+x.title} href={href+action.anchor}>{action.label}</a>}
      </div>})}
    </section>
    {matches.length>size&&<div className="flex items-center justify-between">
      <button type="button" className={button} disabled={!start} onClick={()=>setOffset(start-size)}>Zurück</button>
      <span aria-live="polite">{start+1}–{Math.min(matches.length,start+size)} von {matches.length}</span>
      <button type="button" className={button} disabled={start+size>=matches.length} onClick={()=>setOffset(start+size)}>Weiter</button>
    </div>}
  </>;
}

export function Stocktake({action,physical,lastCount}:{
  action:OperationAction; physical:number; lastCount?:string;
}){
  const [raw,setRaw]=useState("");
  const delta=/^\d{1,7}$/.test(raw)?Number(raw)-physical:null;
  const changed=delta!==null && delta!==0;
  return <details className="mt-3 border-t border-[var(--border)]">
    <summary className="cursor-pointer py-3 font-semibold">Inventur
      {lastCount&&<span className="ml-2 text-sm font-normal text-[color:var(--text-2)]">Zuletzt am {lastCount.split("-").reverse().join(".")}</span>}
    </summary>
    <OperationForm action={action} className="grid gap-3">
      <input type="hidden" name="action" value="count"/>
      <p className="text-[color:var(--text-2)]">Alle einsatzbereiten Stücke im Lager zählen, einschliesslich reservierter Stücke. Ausleihen und Reparaturen bleiben unverändert.</p>
      <label>Gezählt im Lager
        <input type="text" inputMode="numeric" pattern="[0-9]{1,7}" name="quantity" className={field}
          required value={raw} onChange={e=>setRaw(e.target.value)}/>
      </label>
      <output className="font-medium">Soll {physical} Stück{delta===null?"":delta===0?" · Bestand stimmt":" · Differenz "+(delta>0?"+":"")+delta+" Stück"}</output>
      <label>{changed?"Grund für die Abweichung":"Vermerk (optional)"}
        <input className={field} name="movementNote" maxLength={300} required={changed}/>
      </label>
      <label className="flex min-h-11 cursor-pointer items-center gap-2">
        <NativeSwitch key={raw} name="confirmCount" value="yes" required/>
        {delta===null?"Zählung bestätigen":Number(raw)+" freie Stück bestätigen"}
      </label>
      <button className={button} disabled={delta===null}>{changed?"Bestand korrigieren":"Zählung speichern"}</button>
    </OperationForm>
  </details>;
}

export function StockHistory({revision,load}:{revision:number;load:(cursor:number)=>Promise<MovementPage|null>}){
  const [page,setPage]=useState<MovementPage|null>(null);
  const [busy,setBusy]=useState(false);
  const [failed,setFailed]=useState(false);
  const [open,setOpen]=useState(false);
  const request=useRef(0);
  async function read(cursor:number){
    const target=++request.current;
    setBusy(true);
    try{
      const data=await load(cursor);
      if(request.current!==target)return;
      if(!data)throw Error();
      setPage(previous=>({entries:[...(previous?.entries??[]),...data.entries],next:data.next}));
      setFailed(false);
    }catch{
      if(request.current===target){setPage(null);setFailed(true)}
    }finally{
      if(request.current===target)setBusy(false);
    }
  }
  function toggle(){
    if(open){
      ++request.current;
      setPage(null);setBusy(false);setFailed(false);
    }else void read(revision);
    setOpen(!open);
  }
  return <section className="min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2 [overflow-wrap:anywhere]">
    <button type="button" className="flex min-h-11 w-full items-center justify-between text-left font-semibold"
      aria-expanded={open} onClick={toggle}>Verlauf · {revision}<span aria-hidden="true">{open?"−":"+"}</span></button>
    {open&&<>
      {failed&&<p role="alert" className="py-2">Verlauf nicht verfügbar. Artikel neu öffnen und Zugriff prüfen.</p>}
      {page&&<ol aria-label="Bestandsverlauf" className="divide-y divide-[var(--border)]">
        {page.entries.map(r=><li key={r.revision} className="space-y-1 py-3">
          <strong>{r.action}</strong>
          {r.holder&&<p>{r.holder}</p>}
          {!!r.changes.length&&<p>Geändert · {r.changes.join(", ")}</p>}
          <p className="tabular-nums">
            Verfügbar {r.previousFree!==null&&r.previousFree!==r.free&&<>{r.previousFree} → </>}{r.free} von {r.total}
          </p>
          {(r.borrowed>0||r.repair>0||r.reserved>0)&&<p className="text-xs">{r.borrowed} ausgeliehen · {r.reserved} reserviert · {r.repair} in Reparatur</p>}
          {r.note&&<p className="whitespace-pre-wrap">{r.note}</p>}
          <p className="text-xs text-[color:var(--text-2)]"><time dateTime={r.instant}>{r.when}</time> · {r.by}</p>
        </li>)}
      </ol>}
      <p role="status" className="text-xs text-[color:var(--text-2)]">{busy?"Verlauf wird geladen …":page?page.entries.length+" von "+revision:""}</p>
      {page?.next&&<button type="button" className={button+" my-2"} disabled={busy} onClick={()=>void read(page.next!)}>Ältere anzeigen</button>}
    </>}
  </section>;
}
