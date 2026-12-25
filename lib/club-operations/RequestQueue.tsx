"use client";
import {useState} from "react";
import type {RequestState} from "./workflows";

const labels:Record<RequestState,string>={
  draft:"Entwurf",submitted:"Eingereicht",returned:"Zur Ergänzung",approved:"Genehmigt",rejected:"Abgelehnt",withdrawn:"Zurückgezogen"
};
type Summary={id:string;title:string;category:string;state:RequestState;material:boolean;changed:string};
export function RequestQueue({rows,inbox,initial}:{rows:Summary[];inbox:boolean;initial:string}){
  const [q,search]=useState(initial);
  const [state,filter]=useState("");
  const [page,jump]=useState(1);
  const term=q.trim().toLocaleLowerCase("de");
  const matches=rows.filter(r=>(!state||r.state===state) &&
    [r.title,r.category,r.id.slice(-8)].join(" ").toLocaleLowerCase("de").includes(term));
  const last=Math.max(1,Math.ceil(matches.length/25));
  const current=Math.min(page,last);
  const control="min-w-0 rounded-xl border border-slate-200 bg-white px-3 min-h-11 text-base";
  return <section className="overflow-hidden rounded-2xl border border-slate-200">
    <div className="flex flex-wrap items-center gap-3 bg-slate-50 p-4">
      <input value={q} type="search" autoComplete="off" maxLength={100} className={control+" grow"} placeholder="Betreff, Kategorie oder Nummer"
        aria-label="Anträge durchsuchen" onChange={e=>{search(e.target.value);jump(1)}}/>
      {!inbox&&<select className={control} value={state} aria-label="Antragsstatus" onChange={e=>{filter(e.target.value);jump(1)}}>
        <option value="">Alle Status</option>
        {Object.entries(labels).map(([value,label])=><option value={value} key={value}>{label}</option>)}
      </select>}
      <strong role="status">{matches.length} {matches.length===1?"Antrag":"Anträge"}</strong>
    </div>
    {!matches.length&&<p className="p-4">{term||state?"Keine passenden Anträge.":inbox?"Keine offenen Freigaben.":"Keine eigenen oder zugewiesenen Anträge."}</p>}
    {matches.slice((current-1)*25,current*25).map(r=><a key={r.id} href={"/dashboard/formulare-freigaben?item="+encodeURIComponent(r.id)+"#desk"}
      className="grid items-center gap-2 border-t border-slate-100 p-4 hover:bg-slate-50 sm:grid-cols-[2fr_1fr_auto]">
      <div><strong>{r.title}</strong><p className="mt-1 text-xs text-slate-600">{r.category} · {r.id.slice(-8)}{r.material?" · Material":""}</p></div>
      <span className="text-slate-600">{r.changed}</span>
      <span className={"w-fit rounded-full px-3 py-1 text-xs font-semibold "+(r.state==="approved"?"bg-emerald-50 text-emerald-900":
        r.state==="submitted"?"bg-blue-50 text-blue-900":r.state==="returned"?"bg-amber-50 text-amber-900":"bg-slate-100 text-slate-700")}>
        {labels[r.state]}</span>
    </a>)}
    {last>1&&<div className="flex flex-wrap items-center justify-between gap-2 border-t p-3">
      <button className="fca-button-secondary min-h-11" disabled={current===1} onClick={()=>jump(current-1)}>Zurück</button>
      <span>{current} / {last}</span>
      <button className="fca-button-secondary min-h-11" disabled={current===last} onClick={()=>jump(current+1)}>Weiter</button>
    </div>}
  </section>;
}
