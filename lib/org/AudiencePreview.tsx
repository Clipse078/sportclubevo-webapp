"use client";
import {startTransition,useActionState,useState} from "react";
import type {Counts} from "./audience-preview";

export function AudiencePreview({units,preview}:{
  units:{id:string;name:string}[];preview:(previous:Counts,data:FormData)=>Promise<Counts>;
}){
  const [result,action,pending]=useActionState<Counts,FormData>(preview,null);
  const [chosen,set]=useState<string[]>([]);
  const [requested,show]=useState(false);
  return <details className="mb-3 rounded-xl border border-slate-200 bg-white px-4 text-sm">
    <summary className="cursor-pointer py-3 font-semibold">Zielgruppe prüfen</summary>
    <form onSubmit={event=>{
      event.preventDefault();
      if(pending)return;
      const data=new FormData(event.currentTarget);
      show(true);
      startTransition(()=>action(data));
    }} className="space-y-3 pb-4">
      <p>Vereinsinformation in der App · Nur Vorschau. Mehrfachzuordnungen zählen einmal.</p>
      <fieldset disabled={pending} className="grid max-h-72 min-w-0 gap-x-4 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
        {units.map(u=><label key={u.id} className="flex min-h-11 items-center gap-2 border-t border-slate-100 [overflow-wrap:anywhere]">
          <input type="checkbox" name="units" value={u.id} checked={chosen.includes(u.id)} onChange={e=>{
            show(false);set(e.target.checked?[...chosen,u.id]:chosen.filter(id=>id!==u.id));
          }}/>{u.name}</label>)}
      </fieldset>
      <button type="submit" className="fca-button-secondary min-h-11" disabled={pending||!chosen.length||chosen.length>100}>
        {pending?"Prüfung läuft …":"Vorschau berechnen · "+chosen.length}
      </button>
      {chosen.length>100&&<p>Bitte maximal 100 Einheiten wählen.</p>}
      {requested&&!pending&&<div role="status" className="rounded-xl bg-slate-50 p-3">
        {result?<><strong>{result.total} erreichbare Konten</strong> · davon {result.viaGuardian} über Erziehungsberechtigte
          <p>Aktive Konten nach Berechtigungen, Schutzregeln und Benachrichtigungseinstellungen. Kein Versand.</p></>:
          "Vorschau nicht verfügbar. Auswahl und Zugriffsrechte prüfen."}
      </div>}
    </form>
  </details>;
}
