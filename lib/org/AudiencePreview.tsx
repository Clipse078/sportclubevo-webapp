"use client";
import {startTransition,useActionState,useState} from "react";
import type {Counts} from "./audience-preview";

export function AudiencePreview({units,preview,seasonName}:{
  seasonName?:string;
  units:{id:string;name:string}[];preview:(previous:Counts,data:FormData)=>Promise<Counts>;
}){
  const [result,action,pending]=useActionState<Counts,FormData>(preview,null);
  const [chosen,set]=useState<string[]>([]);
  const [roster,include]=useState(false);
  const [requested,show]=useState(false);
  const [query,search]=useState("");
  const term=query.trim().toLocaleLowerCase("de");
  const matches=units.filter(u=>u.name.toLocaleLowerCase("de").includes(term));
  const hidden=chosen.length-matches.filter(u=>chosen.includes(u.id)).length;
  return <details className="mb-3 rounded-xl border border-slate-200 bg-white px-4 text-sm">
    <summary className="cursor-pointer py-3 font-semibold">Zielgruppe prüfen</summary>
    <form method="post" autoComplete="off" onSubmit={event=>{
      event.preventDefault();
      if(pending)return;
      if(!chosen.length||chosen.length>100)return;
      // The visible filter must not silently change the intended scope.
      const data=new FormData();
      for(const id of chosen)data.append("units",id);
      if(roster&&seasonName)data.set("roster","yes");
      show(true);
      startTransition(()=>action(data));
    }} className="space-y-3 pb-4">
      <p>Vereinsinformation in der App · Nur Vorschau. Mehrfachzuordnungen zählen einmal.</p>
      {seasonName&&<label className="flex min-h-11 items-center gap-2 [overflow-wrap:anywhere]">
        <input type="checkbox" disabled={pending} checked={roster} onChange={e=>{include(e.target.checked);show(false)}}/>
        Kader und Trainerteams der Haupteinheiten einbeziehen · {seasonName}
      </label>}
      {units.length>8&&<div className="flex flex-wrap items-center gap-3">
        <input type="search" className="min-h-11 w-full min-w-0 rounded-xl border border-slate-300 px-3 text-base sm:w-72"
          aria-label="Einheiten filtern" placeholder="Einheit suchen" autoComplete="off" disabled={pending}
          maxLength={80} value={query} onChange={e=>search(e.target.value)}/>
        {term&&<button type="button" disabled={pending} className="min-h-11 underline" onClick={()=>search("")}>Alle anzeigen</button>}
        {hidden>0&&<span>{hidden} ausserhalb der Suche ausgewählt</span>}
      </div>}
      {!matches.length&&<p>{units.length?"Keine passenden Einheiten.":"Keine aktiven Einheiten."}</p>}
      <fieldset disabled={pending} className="grid max-h-72 min-w-0 gap-x-4 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
        {matches.map(u=><label key={u.id} className="flex min-h-11 items-center gap-2 border-t border-slate-100 [overflow-wrap:anywhere]">
          <input type="checkbox" name="units" value={u.id} disabled={chosen.length>=100&&!chosen.includes(u.id)} checked={chosen.includes(u.id)} onChange={e=>{
            show(false);set(e.target.checked?[...chosen,u.id]:chosen.filter(id=>id!==u.id));
          }}/>{u.name}</label>)}
      </fieldset>
      <button type="submit" className="fca-button-secondary min-h-11" disabled={pending||!chosen.length||chosen.length>100}>
        {pending?"Prüfung läuft …":"Vorschau berechnen · "+chosen.length}
      </button>
      {!!chosen.length&&<button type="button" className="min-h-11 px-3 underline" disabled={pending}
        onClick={()=>{show(false);set([]);include(false)}}>Auswahl löschen</button>}
      {chosen.length>=100&&<p>Maximal 100 Einheiten pro Vorschau.</p>}
      {requested&&!pending&&<div role="status" className="rounded-xl bg-slate-50 p-3">
        {result?<><strong>{result.total} {result.total===1?"erreichbares Konto":"erreichbare Konten"}</strong> · davon {result.viaGuardian} über Erziehungsberechtigte
          <p>{result.units} {result.units===1?"Einheit":"Einheiten"}{result.teams!==undefined&&
            " · "+result.teams+(result.teams===1?" Team":" Teams")+" · "+seasonName}</p>
          <p>Aktive Konten nach Berechtigungen, Schutzregeln und Benachrichtigungseinstellungen. Kein Versand.</p></>:
          "Vorschau nicht verfügbar. Auswahl und Zugriffsrechte prüfen."}
      </div>}
    </form>
  </details>;
}
