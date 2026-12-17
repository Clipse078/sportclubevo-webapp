"use client";

import { useWorkspaceReady } from "./useWorkspaceReady";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type ReactNode } from "react";
import { ArrowDownUp } from "lucide-react";

const loadEditor = () => import("./BacklogOrder");
const warmEditor = () => { void loadEditor().catch(() => undefined); };
const Editor = dynamic(loadEditor,{
  loading: () => <p role="status" className="p-3">Reihenfolge wird geladen …</p>
});

export default function WorkspaceRanking({kind,items,children,enabled,targetId,onReload}:{
  kind:"goal"|"planned"|"task";
  targetId?:string;
  onReload?:()=>void;
  items:{id:string;title:string}[];
  children:ReactNode;
  enabled:boolean;
}) {
  const ready = useWorkspaceReady();
  const trigger = useRef<HTMLButtonElement>(null);
  const [editing,setEditing] = useState(false);
  const [saved,setSaved] = useState(false);
  const [refreshing,startRefresh] = useTransition();
  const router = useRouter();
  const label = kind === "task" ? "Aufgaben priorisieren" : kind === "goal" ? "Ziele priorisieren" : "Geplante Phasen priorisieren";
  const available = enabled && items.length >= 2;
  if (available && editing) return <Editor targetId={targetId} kind={kind} rows={items}
    onClose={result=>{
      setEditing(false);
      requestAnimationFrame(()=>{
        trigger.current?.focus({preventScroll:true});
        trigger.current?.scrollIntoView({block:"nearest"});
      });
      setSaved(result==="saved");
      if(result!=="cancel") {
        if(onReload) onReload();
        else startRefresh(()=>router.refresh());
      }
    }}/>;
  return <>
    {available && <div className="flex flex-wrap items-center justify-end gap-2 py-2">
      <span role="status" className="text-sm">{refreshing ? "Aktualisieren …" : saved ? "Reihenfolge gespeichert" : ""}</span>
      <button ref={trigger} type="button" onFocus={warmEditor} onPointerEnter={warmEditor} onTouchStart={warmEditor} disabled={!ready} aria-disabled={!ready || refreshing} onClick={()=>{if(!refreshing)setEditing(true)}}
        className="inline-flex scroll-mt-32 scroll-mb-24 max-sm:w-full justify-center min-h-11 items-center gap-2 rounded-xl border border-[var(--border)] bg-white px-3 text-sm font-semibold hover:bg-orange-50">
        <ArrowDownUp size={16} aria-hidden className="text-[var(--sce-primary)]"/>{label}
      </button>
    </div>}
    {children}
  </>;
}
