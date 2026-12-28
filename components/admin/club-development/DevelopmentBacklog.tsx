"use client";

import {useRef, useState, useEffect, useTransition, type ReactNode} from "react";
import {useRouter} from "next/navigation";
import {Archive, ChevronRight, MoreHorizontal, Pencil, Link2, Check, ArrowUp, Plus} from "lucide-react";

type Kind="ClubStrategy"|"Target"|"Task";
type Item={id:string;title:string};
export type Backlog={strategies:string[];goals:string[];tasks:Item[]};
export type Row=Item & {kind:Kind;parent?:string;href:string;edit:boolean};
const labels={ClubStrategy:"Strategie",Target:"Ziel",Task:"Aufgabe"};

const action = "flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm hover:bg-[var(--surface-2)] focus-visible:outline-2";

function Move({row,parked,onDone}:{row:Row;parked:boolean;onDone?:()=>void}){
 const router=useRouter();
 const [error,fail]=useState("");
 const [busy,wait]=useState(false);
 const [refreshing,start]=useTransition();
 async function move(){
   if(busy||refreshing)return;
   wait(true);fail("");
   try{
     const res=await fetch("/api/club-development/strategy-overview",{
       method:"POST",headers:{"Content-Type":"application/json"},
       body:JSON.stringify({kind:row.kind,id:row.id,parked:!parked})
     });
     if(res.status!==204){fail(res.status===409?"Liste geändert. Bitte neu laden.":"Verschieben fehlgeschlagen.");return;}
     onDone?.();
     start(()=>router.refresh());
   }catch{fail("Status unklar. Bitte neu laden.");}
   finally{wait(false);}
 }
 return <div><button type="button" className={action+" text-[var(--sce-primary)] disabled:opacity-50"}
   aria-label={(parked?"Reaktivieren":"In Backlog verschieben")+" · "+row.title}
   disabled={busy||refreshing} onClick={move}>
   {parked?<ArrowUp size={16}/>:<Archive size={16}/>}{parked?"Reaktivieren":"In Backlog verschieben"}
 </button>{error&&<p role="alert" className="text-xs text-[var(--sce-danger)]">{error}</p>}</div>;
}

export function RowMenu({row,children}:{row:Row;children?:ReactNode}){
 const ref=useRef<HTMLDetailsElement>(null);
 const [copied,setCopied]=useState<"idle"|"ok"|"error">("idle");
 async function copyLink(){
   try{
     await navigator.clipboard.writeText(new URL(row.href,window.location.origin).href);
     setCopied("ok");
   }catch{setCopied("error");}
 }
 if(!row.edit)return children;
 return <details className="relative" ref={ref} onToggle={e=>{if(!e.currentTarget.open)setCopied("idle");}}
   onKeyDown={e=>{if(e.key==="Escape"&&ref.current){ref.current.open=false;ref.current.querySelector("summary")?.focus();}}}
   onBlur={e=>{if(e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node))e.currentTarget.open=false;}}>
   <summary aria-label={"Aktionen · "+row.title} className="flex min-h-11 cursor-pointer list-none items-center justify-center px-2 text-[var(--sce-primary)]"><MoreHorizontal size={20}/></summary>
   <div data-row-actions="" className="absolute right-0 z-30 w-60 max-w-[80vw] rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1 text-sm font-normal shadow-lg">
     <a href={row.href} className={action}><Pencil size={16} aria-hidden/>Bearbeiten</a>
     <Move row={row} parked={false} onDone={()=>{if(ref.current)ref.current.open=false;}}/>
     <button type="button" className={action} onClick={copyLink}>
       {copied==="ok"?<Check size={16} aria-hidden/>:<Link2 size={16} aria-hidden/>}
       <span role="status">{copied==="ok"?"Link kopiert":copied==="error"?"Kopieren fehlgeschlagen":"Link kopieren"}</span>
     </button>
     {children}
   </div>
 </details>;
}

export function BacklogPanel({rows,counts,storageKey,choices}:{rows:Row[];counts:number[];storageKey:string;choices:Row[]}){
 const [open,toggle]=useState(false);
 const [adding,add]=useState(false);
 const [selected,select]=useState("");
 const key="backlog:"+storageKey;
 useEffect(()=>{try{toggle(localStorage.getItem(key)==="1");}catch{}},[key]);
 const choice=choices.find(r=>r.kind+":"+r.id===selected);
 return <section className="mt-6 min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface-2)]">
  <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
    <button type="button" aria-expanded={open} className="flex min-h-11 flex-wrap items-center gap-3 text-sm" onClick={()=>{
      toggle(!open);try{localStorage.setItem(key,open?"0":"1");}catch{}
    }}>
      <ChevronRight size={16} className={open?"rotate-90":""}/><Archive size={18}/><strong>Backlog</strong>
      <span className="text-xs text-[var(--text-2)]">{counts[0]} {counts[0]===1?"Strategie":"Strategien"} · {counts[1]} {counts[1]===1?"Ziel":"Ziele"} · {counts[2]} {counts[2]===1?"Aufgabe":"Aufgaben"}</span>
    </button>
    {choices.length>0&&<button type="button" className="inline-flex min-h-11 items-center gap-1 text-sm text-[var(--sce-primary)]" onClick={()=>{toggle(true);add(!adding);}}><Plus size={16}/>Hinzufügen</button>}
  </div>
  {open&&<div className="divide-y divide-[var(--border)] border-t border-[var(--border)] px-4">
    {adding&&<div className="flex flex-wrap items-center gap-3 py-3">
      <select className="fca-input min-w-0 max-w-full" aria-label="In Backlog verschieben" value={selected} onChange={e=>select(e.target.value)}>
        <option value="">Eintrag wählen</option>
        {choices.map(r=><option key={r.kind+r.id} value={r.kind+":"+r.id}>{labels[r.kind]} · {r.title}</option>)}
      </select>
      {choice&&<Move row={choice} parked={false} onDone={()=>{add(false);select("");}}/>}
    </div>}
    {!rows.length&&<p className="py-4 text-sm">Keine Einträge im Backlog.</p>}
    {rows.map(row=><div key={row.kind+row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
      <div className="min-w-0 flex-1 [overflow-wrap:anywhere]"><div className="text-xs text-[var(--text-2)]">{row.parent && row.parent+" › "}{labels[row.kind]}</div>
      <a href={row.href} className="text-sm font-medium hover:underline">{row.title}</a></div>
      {row.edit&&<Move row={row} parked/>}
    </div>)}
  </div>}
 </section>;
}
