"use client";

import { useEffect, useState } from "react";
import type { Editor } from "@tiptap/react";
import { Link2 } from "lucide-react";
import { DOCUMENTATION_CONTEXT_TYPES, documentationContextHref, type DocumentationContextType, type DocumentationContextOption } from "@/lib/tenant-documentation/context-links";

export function DocumentationContextPicker({editor,pageId}:{editor:Editor;pageId:string}) {
  const [open,setOpen]=useState(false);
  const [type,setType]=useState<DocumentationContextType>("org");
  const [query,setQuery]=useState("");
  const [options,setOptions]=useState<DocumentationContextOption[]>([]);
  const [status,setStatus]=useState<"loading"|"ready"|"error">("loading");
  useEffect(()=>{
    if(!open)return;
    const abort=new AbortController();
    const timer=window.setTimeout(async()=>{
      try {
        const response=await fetch("/api/tenant-documentation/context-links?"+new URLSearchParams({type,pageId,q:query}),{signal:abort.signal,cache:"no-store"});
        if(!response.ok)throw new Error("Search failed");
        const payload=await response.json() as {options:DocumentationContextOption[]};
        if(!abort.signal.aborted){setOptions(payload.options);setStatus("ready");}
      }catch{if(!abort.signal.aborted)setStatus("error");}
    },250);
    return()=>{window.clearTimeout(timer);abort.abort();};
  },[open,type,query,pageId]);
  const changeType=(next:DocumentationContextType)=>{setType(next);setOptions([]);setStatus("loading");};
  const toggle=()=>{setOpen(value=>!value);setOptions([]);setStatus("loading");};
  return <div className="mb-2">
    <button type="button" aria-expanded={open} onClick={toggle} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm font-medium">
      <Link2 size={16} aria-hidden /> Kontext verknüpfen
    </button>
    {open && <section aria-label="Kontext verknüpfen" className="mt-2 space-y-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-sm">Kontextart
          <select value={type} onChange={event=>changeType(event.target.value as DocumentationContextType)} className="mt-1 block w-full min-h-11 rounded-lg border border-[var(--border)] bg-white px-3">
            {DOCUMENTATION_CONTEXT_TYPES.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
        <label className="text-sm">Eintrag suchen
          <input type="search" value={query} maxLength={120} onChange={event=>{setQuery(event.target.value);setOptions([]);setStatus("loading");}} className="mt-1 block w-full min-h-11 rounded-lg border border-[var(--border)] bg-white px-3" />
        </label>
      </div>
      <p className="text-xs text-[var(--text-2)]">Ein Link gewährt keinen Zugriff auf den Eintrag. Der Linktext enthält standardmässig keinen vertraulichen Titel.</p>
      <div aria-live="polite" className="text-sm">
        {status==="loading"?"Einträge werden geladen …":status==="error"?"Einträge konnten nicht geladen werden.":options.length===0?"Keine zugänglichen Einträge gefunden.":null}
      </div>
      <ul className="max-h-56 overflow-y-auto">
        {options.map(option=><li key={option.id}>
          <button type="button" className="min-h-11 w-full break-words rounded-lg px-3 py-2 text-left text-sm hover:bg-[var(--surface-2)]" onClick={()=>{
            if(!editor.isEditable)return;
            const label=DOCUMENTATION_CONTEXT_TYPES.find(item=>item.id===type)!.linkLabel;
            editor.chain().focus().insertContent({type:"text",text:label,marks:[{type:"link",attrs:{href:documentationContextHref(type,option.id),target:null}}]}).run();
            setOpen(false);
          }}>{option.label}</button>
        </li>)}
      </ul>
    </section>}
  </div>;
}
