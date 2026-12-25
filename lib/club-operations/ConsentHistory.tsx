"use client";
import {useState,useTransition} from "react";
import type {LogResult} from "./consent-review";
import {PersonPicker} from "./PersonPicker";

export function ConsentHistory({lookup,review}:{
  lookup:(term:string)=>Promise<{id:string;name:string}[]>;
  review:(value:string)=>Promise<LogResult>;
}){
  const [result,show]=useState<LogResult>(null);
  const [failed,fail]=useState(false);
  const [pending,start]=useTransition();
  const clear=()=>{show(null);fail(false)};
  return <details className="rounded-2xl border border-slate-200 p-4">
    <summary className="cursor-pointer font-semibold">Einwilligungen und Widerrufe</summary>
    <p className="my-3">Historische Nachweise für eine Person. Vor einer Veröffentlichung ist die aktuelle Berechtigung gesondert zu prüfen.</p>
    <form onSubmit={e=>{
      e.preventDefault();
      const value=new FormData(e.currentTarget).get("holder");
      clear();
      if(typeof value!=="string"||!value){fail(true);return}
      start(async()=>{
        try{const history=await review(value);show(history);fail(!history)}
        catch{fail(true)}
      });
    }}>
      <fieldset disabled={pending} className="min-w-0 space-y-3">
        <div onClick={clear} onChange={clear}><PersonPicker lookup={lookup}/></div>
        <button className="fca-button-secondary min-h-11">{pending?"Wird geprüft …":"Verlauf prüfen"}</button>
      </fieldset>
    </form>
    <div aria-live="polite" className="mt-3 space-y-2">
      {failed&&<p>Bitte eine berechtigte Person auswählen oder den Zugriff prüfen.</p>}
      {result&&<>
        <strong>{result.name} · {result.limited?"Letzte 50 Einträge":result.entries.length+" Einträge"}</strong>
        {!result.entries.length&&<p>Keine dokumentierte Entscheidung.</p>}
        {result.entries.map((entry,i)=><div key={i} className="grid gap-1 border-t border-slate-100 py-3 sm:grid-cols-[2fr_1fr_1fr]">
          <div>{entry.category}<p className="text-xs text-slate-600">{entry.time} · Nr. {entry.sequence}</p></div>
          <strong>{entry.decision}</strong><span>{entry.source}</span>
        </div>)}
      </>}
    </div>
  </details>;
}
