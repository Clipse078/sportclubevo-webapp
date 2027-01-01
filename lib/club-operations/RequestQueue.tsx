"use client";
import { NativeSwitch } from "@/components/ui/SwitchToggle";
import {useState} from "react";
import { requestStatusTone, requestDeadlineTone } from "@/lib/design-system/club-workflow-status";
import type {RequestState} from "./workflows";

const labels:Record<RequestState,string>={
  draft:"Entwurf",submitted:"Eingereicht",returned:"Zur Ergänzung",approved:"Genehmigt",rejected:"Abgelehnt",withdrawn:"Zurückgezogen"
};
type Summary={id:string;title:string;category:string;state:RequestState;material:boolean;shortageReview?:boolean;archived:boolean;mine:boolean;changed:string;counterpart?:string;returnBy?:{iso:string;label:string;expired:boolean;today:boolean}};
export function RequestQueue({rows,inbox,initial}:{rows:Summary[];inbox:boolean;initial:string}){
  const [q,search]=useState(initial);
  const [state,filter]=useState("");
  const [page,jump]=useState(1);
  const term=q.trim().toLocaleLowerCase("de");
  const [material,onlyMaterial]=useState(false);
  const [order,sort]=useState("new");
  const deadlines=rows.some(row=>row.returnBy);
  const archived=rows.filter(r=>r.archived).length;
  function inView(row:Summary){
    if(material&&!row.material)return false;
    if(state==="archive")return row.archived;
    if(row.archived)return false;
    if(state==="todo")return row.mine?row.state==="draft"||row.state==="returned":row.state==="submitted";
    return !state||row.state===state;
  }
  const matches=rows.filter(r=>inView(r) &&
    [r.title,r.category,r.id.slice(-8),r.counterpart].join(" ").toLocaleLowerCase("de").includes(term));
  const expired=inbox?matches.filter(row=>row.returnBy?.expired).length:0;
  if(inbox&&order==="old")matches.reverse();
  if(inbox&&order==="due"&&deadlines)matches.sort((a,b)=>
    a.returnBy&&b.returnBy?a.returnBy.iso.localeCompare(b.returnBy.iso):Number(!!b.returnBy)-Number(!!a.returnBy));
  const last=Math.max(1,Math.ceil(matches.length/25));
  const current=Math.min(page,last);
  const control="min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 min-h-11 text-base";
  return <section className="overflow-hidden [overflow-wrap:anywhere] rounded-2xl border border-[var(--border)]">
    <div className="flex flex-wrap items-center gap-3 bg-[var(--surface-2)] p-4">
      <input value={q} type="search" autoComplete="off" maxLength={100} className={control+" grow"} placeholder="Betreff, Name, Kategorie oder Nr."
        aria-label="Anträge durchsuchen" onChange={e=>{search(e.target.value);jump(1)}}/>
      {inbox&&<select aria-label="Reihenfolge" value={order==="due"&&!deadlines?"new":order} className={control}
        onChange={e=>{sort(e.target.value);jump(1)}}>
        <option value="new">Neueste zuerst</option>
        <option value="old">Älteste zuerst</option>
        {deadlines&&<option value="due">Rückgabefrist zuerst</option>}
      </select>}
      {!inbox&&<select className={control} value={state} aria-label="Antragsstatus" onChange={e=>{filter(e.target.value);jump(1)}}>
        <option value="">Ohne Archiv</option>
        <option value="todo">Meine Aufgaben</option>
        <option value="archive">Archiv · {archived}</option>
        {Object.entries(labels).map(([value,label])=><option value={value} key={value}>{label}</option>)}
      </select>}
      <label className="flex min-h-11 items-center gap-2">
        <NativeSwitch checked={material} onChange={e=>{onlyMaterial(e.target.checked);jump(1)}}/>
        Nur Material
      </label>
      {(q||state||material)&&<button type="button" className="min-h-11 underline" onClick={()=>{
        search("");filter("");onlyMaterial(false);jump(1)
      }}>Filter löschen</button>}
      <strong role="status">{matches.length} {matches.length===1?"Antrag":"Anträge"}</strong>
      {inbox&&expired>0&&<span className="rounded-lg px-2 py-1 text-sm font-semibold" data-sce-status-tone="danger">
        {expired===1?"1 Rückgabefrist verstrichen":expired+" Rückgabefristen verstrichen"}
      </span>}
    </div>
    {!matches.length&&<p className="p-4">{term||state||material?"Keine passenden Anträge.":inbox?"Keine offenen Freigaben.":"Keine eigenen oder zugewiesenen Anträge."}</p>}
    {matches.slice((current-1)*25,current*25).map(r=><a key={r.id} href={"/dashboard/formulare-freigaben?item="+encodeURIComponent(r.id)+"#desk"}
      className="grid min-w-0 items-center gap-2 border-t border-[var(--border)] p-4 hover:bg-[var(--surface-2)] sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto]">
      <div>
        <strong>{r.title}</strong>
        {r.shortageReview&&<p className="mt-1 text-sm font-medium" data-sce-status-tone="waiting">Beschaffungsprüfung</p>}
        {r.counterpart&&<p className="mt-1 text-sm">{r.mine?"Freigabe durch":"Von"} {r.counterpart}</p>}
        <p className="mt-1 text-xs text-[color:var(--text-2)]">
          {[r.category,r.id.slice(-8),r.material?"Material":""].filter(Boolean).join(" · ")}
        </p>
      </div>
      <div className="text-sm text-[color:var(--text-2)]">
        <span>{r.changed}</span>
        {r.returnBy&&<p className="mt-1"><span className={r.returnBy.expired||r.returnBy.today?"inline-block rounded-md px-2 py-1 font-semibold":""} data-sce-status-tone={requestDeadlineTone(r.returnBy)}>
          <time dateTime={r.returnBy.iso}>{r.returnBy.today?"Rückgabe heute":"Rückgabe bis "+r.returnBy.label}</time>
          {r.returnBy.expired&&(r.mine?" · Frist verstrichen":" · Neues Datum anfordern")}
        </span></p>}
      </div>
      <span className="w-fit rounded-full px-3 py-1 text-xs font-semibold" data-sce-status-tone={requestStatusTone(r.state,r.archived)}>
        {r.archived?"Archiviert":labels[r.state]}</span>
    </a>)}
    {last>1&&<div className="flex flex-wrap items-center justify-between gap-2 border-t p-3">
      <button className="fca-button-secondary min-h-11" disabled={current===1} onClick={()=>jump(current-1)}>Zurück</button>
      <span>{current} / {last}</span>
      <button className="fca-button-secondary min-h-11" disabled={current===last} onClick={()=>jump(current+1)}>Weiter</button>
    </div>}
  </section>;
}
