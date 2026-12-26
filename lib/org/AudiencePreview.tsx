"use client";
import { NativeSwitch } from "@/components/ui/SwitchToggle";
import {createContext,startTransition,useActionState,useContext,useMemo,useRef,useState,type ReactNode} from "react";
import {descendantChoices,unitLimit,type AudienceUnit} from "./audience-branches";
import {unitLabels} from "./unit-outline";
import type {Counts} from "./audience-preview";

type Picker={has:(id:string)=>boolean;selected:Set<string>;pending:boolean;choose:(id:string)=>void};
const UnitPicker=createContext<Picker|null>(null);

// The inspector contributes a selection only, never a computed recipient count.
export function UnitAudienceButton({unit}:{unit:string}){
  const picker=useContext(UnitPicker);
  if(!picker?.has(unit))return null;
  const included=picker.selected.has(unit);
  const full=!included&&picker.selected.size>=unitLimit;
  return <button type="button" className="fca-button-secondary min-h-11"
    disabled={picker.pending||full} onClick={()=>picker.choose(unit)}>
    {full?"Zielgruppe voll":included?"Zur Zielgruppenauswahl":"Zur Zielgruppe hinzufügen"}
  </button>;
}

export function AudiencePreview({units,preview,seasonName,children}:{
  children?:ReactNode;
  seasonName?:string;
  units:AudienceUnit[];preview:(previous:Counts,data:FormData)=>Promise<Counts>;
}){
  const [result,action,pending]=useActionState<Counts,FormData>(preview,null);
  const [chosen,set]=useState<string[]>([]);
  const [roster,include]=useState(false);
  const [requested,show]=useState(false);
  const [query,search]=useState("");
  const [onlySelection,restrict]=useState(false);
  const names=useMemo(()=>unitLabels(units),[units]);
  const selected=useMemo(()=>new Set(chosen),[chosen]);
  const extra=useMemo(()=>chosen.length?descendantChoices(units,chosen):[],[units,chosen]);
  const term=query.trim().toLocaleLowerCase("de");
  const matches=units.filter(u=>(!onlySelection||selected.has(u.id))&&
    (names.get(u.id)!.toLocaleLowerCase("de").includes(term)||(names.get(u.parentId??"")??"").toLocaleLowerCase("de").includes(term)));
  const hidden=chosen.length-matches.filter(u=>selected.has(u.id)).length;
  const panel=useRef<HTMLDetailsElement>(null);
  function choose(id:string){
    if(!panel.current||pending||!names.has(id))return;
    if(!selected.has(id)){
      if(chosen.length>=unitLimit)return;
      set([...chosen,id]);show(false);
      // Extra recipients always require an explicit choice in this panel.
      include(false);
    }
    search("");restrict(true);
    panel.current.open=true;
    panel.current.querySelector("summary")?.focus({preventScroll:true});
    panel.current.scrollIntoView({block:"start"});
  }
  return <>
  <details ref={panel} className="mb-3 scroll-mt-24 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 text-sm">
    <summary className="cursor-pointer py-3 font-semibold">Zielgruppe prüfen</summary>
    <form method="post" autoComplete="off" onSubmit={event=>{
      event.preventDefault();
      if(pending)return;
      if(!chosen.length||chosen.length>unitLimit)return;
      // The visible filter must not silently change the intended scope.
      const data=new FormData();
      for(const id of chosen)data.append("units",id);
      if(roster&&seasonName)data.set("roster","yes");
      show(true);
      startTransition(()=>action(data));
    }} className="space-y-3 pb-4">
      <p>Vereinsinformation in der App · Nur Vorschau. Mehrfachzuordnungen zählen einmal.</p>
      {seasonName&&<label className="flex min-h-11 items-center gap-2 [overflow-wrap:anywhere]">
        <NativeSwitch disabled={pending} checked={roster} onChange={e=>{include(e.target.checked);show(false)}}/>
        Kader und Trainerteams der Haupteinheiten einbeziehen · {seasonName}
      </label>}
      {!!chosen.length&&<div className="flex flex-wrap items-center gap-x-4 rounded-xl bg-[var(--surface-2)] px-3">
        <label className="flex min-h-11 items-center gap-2">
          <NativeSwitch disabled={pending} checked={onlySelection}
            onChange={e=>{restrict(e.target.checked);search("")}}/>Nur Auswahl · {chosen.length}
        </label>
        {extra===null?<p role="alert">Hierarchie prüfen. Einheiten einzeln auswählen.</p>:
          extra.length>0&&(chosen.length+extra.length>unitLimit?
            <p>Zu viele Untereinheiten für eine Vorschau. Bitte einzeln auswählen.</p>:
            <button type="button" className="min-h-11 font-semibold underline" disabled={pending}
              onClick={()=>{show(false);set([...chosen,...extra]);restrict(true);search("")}}>
              Untereinheiten hinzufügen · {extra.length}
            </button>)}
      </div>}
      {units.length>8&&<div className="flex flex-wrap items-center gap-3">
        <input type="search" className="min-h-11 w-full min-w-0 rounded-xl border border-[var(--border-strong)] px-3 text-base sm:w-72"
          aria-label="Einheiten filtern" placeholder="Einheit suchen" autoComplete="off" disabled={pending}
          maxLength={80} value={query} onChange={e=>search(e.target.value)}/>
        {term&&<button type="button" disabled={pending} className="min-h-11 underline" onClick={()=>search("")}>Alle anzeigen</button>}
        {hidden>0&&<span>{hidden} ausserhalb der Suche ausgewählt</span>}
      </div>}
      {!matches.length&&<p>{units.length?"Keine passenden Einheiten.":"Keine aktiven Einheiten."}</p>}
      <fieldset disabled={pending} className="grid max-h-72 min-w-0 gap-x-4 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
        {matches.map(u=><label key={u.id} className="flex min-h-11 items-center gap-2 border-t border-[var(--border)] [overflow-wrap:anywhere]">
          <NativeSwitch name="units" value={u.id} disabled={chosen.length>=unitLimit&&!selected.has(u.id)} checked={selected.has(u.id)} onChange={e=>{
            show(false);if(!e.target.checked&&chosen.length===1)restrict(false);set(e.target.checked?[...chosen,u.id]:chosen.filter(id=>id!==u.id));
          }}/><span>{names.get(u.id)}{u.name===names.get(u.id)&&u.parentId&&names.has(u.parentId)&&<small className="block text-[color:var(--text-2)]">unter {names.get(u.parentId)}</small>}</span></label>)}
      </fieldset>
      <button type="submit" className="fca-button-secondary min-h-11" disabled={pending||!chosen.length||chosen.length>unitLimit}>
        {pending?"Prüfung läuft …":"Vorschau berechnen · "+chosen.length}
      </button>
      {!!chosen.length&&<button type="button" className="min-h-11 px-3 underline" disabled={pending}
        onClick={()=>{show(false);set([]);include(false);restrict(false)}}>Auswahl löschen</button>}
      {chosen.length>=unitLimit&&<p>Maximal 100 Einheiten pro Vorschau.</p>}
      {requested&&!pending&&<div role="status" className="rounded-xl bg-[var(--surface-2)] p-3">
        {result?<><strong>{result.total} {result.total===1?"erreichbares Konto":"erreichbare Konten"}</strong> · davon {result.viaGuardian} über Erziehungsberechtigte
          <p>{result.units} {result.units===1?"Einheit":"Einheiten"}{result.teams!==undefined&&
            " · "+result.teams+(result.teams===1?" Team":" Teams")+" · "+seasonName}</p>
          <p>Aktive Konten nach Berechtigungen, Schutzregeln und Benachrichtigungseinstellungen. Kein Versand.</p></>:
          "Vorschau nicht verfügbar. Auswahl und Zugriffsrechte prüfen."}
      </div>}
    </form>
  </details>
  <UnitPicker.Provider value={{has:id=>names.has(id),selected,pending,choose}}>{children}</UnitPicker.Provider>
  </>;
}
