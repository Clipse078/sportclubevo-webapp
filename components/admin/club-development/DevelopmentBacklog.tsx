"use client";

import {useRef, useState, useEffect, useTransition, type ReactNode} from "react";
import {useRouter} from "next/navigation";
import {Archive, ChevronRight, MoreHorizontal, Pencil, Link2, Check, ArrowUp, Plus, Flag, Target, Square} from "lucide-react";

type Kind="ClubStrategy"|"Target"|"Task";
type Item={id:string;title:string};
export type Backlog={order?:string[];strategies:string[];goals:string[];tasks:import("@/lib/club-development/target-connected-tasks").TargetConnectedTaskRow[]};
export type Row=Item & {kind:Kind;parent?:string;href:string;edit:boolean};
const labels={ClubStrategy:"Strategie",Target:"Ziel",Task:"Aufgabe"};

const kinds:Kind[]=["ClubStrategy","Target","Task"];
const plurals={ClubStrategy:"Strategien",Target:"Ziele",Task:"Aufgaben"};
const icons={ClubStrategy:Flag,Target,Task:Square};
const tones={ClubStrategy:"text-[var(--development-strategy)]",Target:"text-[var(--development-goal)]",Task:"text-[var(--development-task)]"};

function BacklogIcon({kind,size}:{kind:Kind;size:number}){
 const Icon=icons[kind];
 return <Icon size={size} aria-hidden="true" data-icon-tone="inherit" className={"shrink-0 "+tones[kind]}/>;
}

const action = "flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm hover:bg-[var(--surface-2)] focus-visible:outline-2";

function Move({row,parked,onDone}:{row:Row;parked:boolean;onDone?:()=>void}){
 const router=useRouter();
 const [error,fail]=useState("");
 const [busy,wait]=useState(false);
 const [refreshing,start]=useTransition();
 const active=useRef(false), locked=useRef(false);
 useEffect(()=>{active.current=true;return()=>{active.current=false;}},[]);
 async function move(){
   if(busy||refreshing||locked.current||!active.current)return;
   locked.current=true;
   wait(true);fail("");
   try{
     const res=await fetch("/api/club-development/strategy-overview",{
       method:"POST",redirect:"error",headers:{"Content-Type":"application/json"},
       body:JSON.stringify({kind:row.kind,id:row.id,parked:!parked})
     });
     if(!active.current)return;
     if(res.redirected||res.status!==204){fail(res.status===409?"Liste geändert. Bitte neu laden.":"Verschieben fehlgeschlagen.");return;}
     onDone?.();
     start(()=>router.refresh());
   }catch{if(active.current)fail("Status unklar. Bitte neu laden.");}
   finally{locked.current=false;if(active.current)wait(false);}
 }
 return <div><button type="button" className={action+" text-[var(--sce-primary)] disabled:opacity-50"}
   aria-label={(parked?"Reaktivieren":"In Backlog verschieben")+" · "+row.title}
   disabled={busy||refreshing} onClick={move}>
   {parked?<ArrowUp size={16}/>:<Archive size={16}/>}{parked?"Reaktivieren":"In Backlog verschieben"}
 </button>{error&&<p role="alert" className="text-xs text-[var(--sce-danger)]">{error}</p>}</div>;
}

export function RowMenu({row,children,parked=false}:{parked?:boolean;row:Row;children?:ReactNode}){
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
     <Move row={row} parked={parked} onDone={()=>{if(ref.current)ref.current.open=false;}}/>
     <button type="button" className={action} onClick={copyLink}>
       {copied==="ok"?<Check size={16} aria-hidden/>:<Link2 size={16} aria-hidden/>}
       <span role="status">{copied==="ok"?"Link kopiert":copied==="error"?"Kopieren fehlgeschlagen":"Link kopieren"}</span>
     </button>
     {children}
   </div>
 </details>;
}

type BacklogPanelProps={children:ReactNode;rows:Row[];counts:number[];storageKey:string;choices:Row[]};
export function BacklogPanel(props:BacklogPanelProps){
 return <ScopedBacklogPanel key={props.storageKey} {...props}/>;
}
function ScopedBacklogPanel({rows,counts,storageKey,choices,children}:BacklogPanelProps){
 const [open,toggle]=useState(false);
 const [adding,add]=useState(false);
 const [selected,select]=useState("");
 const key="backlog:"+storageKey;
 useEffect(()=>{try{toggle(localStorage.getItem(key)==="1");}catch{}},[key]);
 const choice=choices.find(r=>r.kind+":"+r.id===selected);
 return <section data-backlog="" className="mt-6 min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface-2)]">
  <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
    <button type="button" aria-expanded={open} className="flex min-h-11 flex-wrap items-center gap-3 text-sm" onClick={()=>{
      toggle(!open);try{localStorage.setItem(key,open?"0":"1");}catch{}
    }}>
      <ChevronRight size={16} className={open?"rotate-90":""}/><Archive size={18}/><strong>Backlog</strong>
      <span className="inline-flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[var(--text-2)]">
        {kinds.map((kind,i)=><span key={kind} className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <BacklogIcon kind={kind} size={14}/>{counts[i]} {counts[i]===1?labels[kind]:plurals[kind]}
        </span>)}
      </span>
    </button>
    {choices.length>0&&<button type="button" className="inline-flex min-h-11 items-center gap-1 text-sm text-[var(--sce-primary)]" onClick={()=>{toggle(true);add(!adding);}}><Plus size={16}/>Hinzufügen</button>}
  </div>
  {open&&<div className="border-t border-[var(--border)]">
    {adding&&<div className="flex flex-wrap items-center gap-3 py-3">
      <select className="fca-input min-w-0 max-w-full" aria-label="In Backlog verschieben" value={selected} onChange={e=>select(e.target.value)}>
        <option value="">Eintrag wählen</option>
        {choices.map(r=><option key={r.kind+r.id} value={r.kind+":"+r.id}>{labels[r.kind]} · {r.title}</option>)}
      </select>
      {choice&&<Move row={choice} parked={false} onDone={()=>{add(false);select("");}}/>}
    </div>}
    {!rows.length&&<p className="py-4 text-sm">Keine Einträge im Backlog.</p>}
    {children}

  </div>}
 </section>;
}
