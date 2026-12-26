"use client";
import {useState} from "react";
import type {RequestState} from "./workflows";

const labels:Record<RequestState,string>={
  draft:"Entwurf",submitted:"Eingereicht",returned:"Zur Ergänzung",approved:"Genehmigt",rejected:"Abgelehnt",withdrawn:"Zurückgezogen"
};
type Summary={id:string;title:string;category:string;state:RequestState;material:boolean;archived:boolean;mine:boolean;changed:string;counterpart?:string};
export function RequestQueue({rows,inbox,initial}:{rows:Summary[];inbox:boolean;initial:string}){
  const [q,search]=useState(initial);
  const [state,filter]=useState("");
  const [page,jump]=useState(1);
  const term=q.trim().toLocaleLowerCase("de");
  const [material,onlyMaterial]=useState(false);
  const [oldest,sortOldest]=useState(false);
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
  if(inbox&&oldest)matches.reverse();
  const last=Math.max(1,Math.ceil(matches.length/25));
  const current=Math.min(page,last);
  const control="min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 min-h-11 text-base";
  return <section className="overflow-hidden [overflow-wrap:anywhere] rounded-2xl border border-[var(--border)]">
    <div className="flex flex-wrap items-center gap-3 bg-[var(--surface-2)] p-4">
      <input value={q} type="search" autoComplete="off" maxLength={100} className={control+" grow"} placeholder="Betreff, Name, Kategorie oder Nr."
        aria-label="Anträge durchsuchen" onChange={e=>{search(e.target.value);jump(1)}}/>
      {inbox&&<select aria-label="Reihenfolge" value={oldest?"old":"new"} className={control}
        onChange={e=>{sortOldest(e.target.value==="old");jump(1)}}>
        <option value="new">Neueste zuerst</option>
        <option value="old">Älteste zuerst</option>
      </select>}
      {!inbox&&<select className={control} value={state} aria-label="Antragsstatus" onChange={e=>{filter(e.target.value);jump(1)}}>
        <option value="">Ohne Archiv</option>
        <option value="todo">Meine Aufgaben</option>
        <option value="archive">Archiv · {archived}</option>
        {Object.entries(labels).map(([value,label])=><option value={value} key={value}>{label}</option>)}
      </select>}
      <label className="flex min-h-11 items-center gap-2">
        <input type="checkbox" checked={material} onChange={e=>{onlyMaterial(e.target.checked);jump(1)}}/>
        Nur Material
      </label>
      {(q||state||material)&&<button type="button" className="min-h-11 underline" onClick={()=>{
        search("");filter("");onlyMaterial(false);jump(1)
      }}>Filter löschen</button>}
      <strong role="status">{matches.length} {matches.length===1?"Antrag":"Anträge"}</strong>
    </div>
    {!matches.length&&<p className="p-4">{term||state||material?"Keine passenden Anträge.":inbox?"Keine offenen Freigaben.":"Keine eigenen oder zugewiesenen Anträge."}</p>}
    {matches.slice((current-1)*25,current*25).map(r=><a key={r.id} href={"/dashboard/formulare-freigaben?item="+encodeURIComponent(r.id)+"#desk"}
      className="grid min-w-0 items-center gap-2 border-t border-[var(--border)] p-4 hover:bg-[var(--surface-2)] sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto]">
      <div>
        <strong>{r.title}</strong>
        {r.counterpart&&<p className="mt-1 text-sm">{r.mine?"Freigabe durch":"Von"} {r.counterpart}</p>}
        <p className="mt-1 text-xs text-[color:var(--text-2)]">
          {[r.category,r.id.slice(-8),r.material?"Material":""].filter(Boolean).join(" · ")}
        </p>
      </div>
      <span className="text-[color:var(--text-2)]">{r.changed}</span>
      <span className={"w-fit rounded-full px-3 py-1 text-xs font-semibold "+(r.state==="approved"?"bg-emerald-50 text-emerald-950":
        r.state==="submitted"?"bg-blue-50 text-blue-900":r.state==="returned"?"bg-amber-50 text-amber-950":"bg-[var(--surface-3)] text-[color:var(--foreground)]")}>
        {labels[r.state]}</span>
    </a>)}
    {last>1&&<div className="flex flex-wrap items-center justify-between gap-2 border-t p-3">
      <button className="fca-button-secondary min-h-11" disabled={current===1} onClick={()=>jump(current-1)}>Zurück</button>
      <span>{current} / {last}</span>
      <button className="fca-button-secondary min-h-11" disabled={current===last} onClick={()=>jump(current+1)}>Weiter</button>
    </div>}
  </section>;
}
