"use client";

import {useState,useTransition} from "react";
import {useRouter} from "next/navigation";
import {DocumentForm} from "./DocumentForm";

// Only scoped list metadata. Document bytes and scan evidence stay on the server.
type DocumentEntry={
  id:string;title:string;category:string;sizeKb:number;date:string;
  state:"ready"|"pending"|"blocked"|"archived";
};
const descriptions={
  ready:"Herunterladbar",pending:"Sicherheitsprüfung ausstehend",blocked:"Gesperrt",archived:"Archiviert"
};
const pageSize=10;

function ScanStatus({count,configured}:{count:number;configured:boolean}){
  const router=useRouter();
  const [busy,start]=useTransition();
  const [requested,setRequested]=useState(false);
  if(!configured)return <p role="status" className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-950">
    <strong className="block">{count===1?"1 Dokument ungeprüft":count+" Dokumente ungeprüft"}</strong>
    Kein Scanner eingerichtet. Diese Downloads bleiben gesperrt.
  </p>;
  return <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl bg-[var(--surface-2)] px-3 py-2 text-sm">
    <p role="status" className="min-w-0 flex-1 basis-60">
      <strong>{count===1?"1 Dokument wartet auf Prüfung":count+" Dokumente warten auf Prüfung"}</strong>
      <span className="block text-[color:var(--text-2)]">
        {busy?"Status wird geladen …":requested?"Noch keine Freigabe für diese Dateien.":"Download erst nach erfolgreicher Sicherheitsprüfung."}
      </span>
    </p>
    <button type="button" className="fca-button-secondary min-h-11" disabled={busy}
      onClick={()=>{setRequested(true);start(()=>router.refresh())}}>Prüfstatus aktualisieren</button>
  </div>;
}

export function DocumentList({rows,base,active,archived=false,scannerConfigured=false}:{
  rows:DocumentEntry[];base:string;active:boolean;archived?:boolean;scannerConfigured?:boolean
}){
  const [query,setQuery]=useState("");
  const [category,setCategory]=useState("");
  const [state,setState]=useState("");
  const [limit,setLimit]=useState(pageSize);
  const needle=query.trim().toLocaleLowerCase("de");
  const filtered=rows.filter(row=>(!category||row.category===category)&&(!state||state===row.state)&&
    (!needle||[row.title,row.category,row.date].some(v=>v.toLocaleLowerCase("de").includes(needle))));
  const categories=Array.from(new Set(rows.map(row=>row.category))).sort();
  const scope=archived?"Archiv":"Aktive Dokumente";
  const field="min-h-11 w-full min-w-0 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3";
  const filtering=Boolean(query||category||state);
  const controls=rows.length>5||filtering;
  const waiting=active&&!archived?rows.filter(row=>row.state==="pending").length:0;
  return <div className="min-w-0" role="group" aria-label={scope}>
    {waiting>0&&<ScanStatus count={waiting} configured={scannerConfigured}/>}
    {controls&&<>
      <div className="grid min-w-0 gap-2 py-2 sm:grid-cols-2 lg:grid-cols-3">
        <input type="search" className={field} aria-label={scope+" durchsuchen"} autoComplete="off"
          placeholder="Titel, Kategorie oder Datum" value={query} onChange={e=>{setQuery(e.target.value);setLimit(pageSize)}}/>
        <select className={field} value={category} aria-label={scope+" nach Kategorie filtern"}
          onChange={e=>{setCategory(e.target.value);setLimit(pageSize)}}>
          <option value="">Alle Kategorien</option>
          {category&&!categories.includes(category)&&<option>{category}</option>}
          {categories.map(value=><option key={value}>{value}</option>)}
        </select>
        {!archived&&<select className={field} value={state} aria-label="Nach Downloadstatus filtern"
          onChange={e=>{setState(e.target.value);setLimit(pageSize)}}>
          <option value="">Alle Status</option>
          {(["ready","pending","blocked"] as const).map(key=><option key={key} value={key}>{descriptions[key]}</option>)}
        </select>}
      </div>
      <div className="mb-1 flex flex-wrap items-center gap-3">
        <p aria-live="polite">{filtered.length?filtered.length+" von "+rows.length:"Keine Treffer"}</p>
        {filtering&&<button type="button" className="min-h-11 underline" onClick={()=>{
          setQuery("");setState("");setCategory("");setLimit(pageSize);
        }}>Filter zurücksetzen</button>}
      </div>
    </>}
    {filtered.slice(0,limit).map(row=><div key={row.id} className="flex flex-col gap-3 border-t border-[var(--border)] py-3 sm:flex-row sm:flex-wrap sm:items-center">
      <div className="min-w-0 sm:flex-1">
        <strong className="[overflow-wrap:anywhere]">{row.title}</strong>
        <p className="text-xs text-[color:var(--text-2)]">{row.category} · {row.sizeKb} KB · {row.date}</p>
      </div>
      {active&&!archived&&row.state==="ready"?
        <a className="fca-button-secondary min-h-11" aria-label={"Dokument herunterladen · "+row.title} href={base+"?file="+encodeURIComponent(row.id)}>Dokument herunterladen</a>:
        <span className="rounded-lg bg-[var(--surface-2)] px-3 py-2 text-xs">{row.state==="pending"&&!scannerConfigured?"Download gesperrt":descriptions[row.state]}</span>}
      {active&&<DocumentForm base={base} operation={archived?"restore":"archive"} title={row.title}>
        <input type="hidden" name="file" value={row.id}/>
      </DocumentForm>}
    </div>)}
    {filtered.length>limit&&<button type="button" className="min-h-11 underline" onClick={()=>setLimit(limit+pageSize)}>
      Weitere anzeigen · {filtered.length-limit} verbleibend
    </button>}
  </div>;
}
