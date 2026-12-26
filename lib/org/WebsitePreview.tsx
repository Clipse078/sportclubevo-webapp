"use client";
import { NativeSwitch } from "@/components/ui/SwitchToggle";
import { useMemo,useState,useSyncExternalStore,useTransition } from "react";
import {unitLabels} from "./unit-outline";
import {reviewerLabels} from "../reviewer-labels";
import { selectionCounts,missingParents,sameSelection,validSelection,projectStructure,publicLabel,navigationGroups,type PublicBranch,type Selection,type PublicTeamSource,type PublicUnitSource } from "./website-projection";

function Tree({nodes}:{nodes:PublicBranch[]}) {
  return <ul className="space-y-3">{nodes.map((n,i)=><li key={i} className="border-l-2 border-[var(--border)] pl-3">
    <strong className="block py-1">{n.label}</strong>
    {n.teams.length>0&&<ul className="mb-2 flex flex-wrap gap-2">{n.teams.map((t,index)=><li className="rounded-lg bg-[var(--surface-3)] px-2 py-1" key={index}>{t}</li>)}</ul>}
    {n.children.length>0&&<Tree nodes={n.children}/>}
  </li>)}</ul>;
}

const subscribe=()=>()=>{};
const pageSize=20;

type Counts=ReturnType<typeof selectionCounts>;
function SelectionChanges({counts,heading}:{counts:Counts & {structureChanged?:boolean};heading:string}){
  const {units,teams}=counts;
  return <div className="space-y-1 rounded-xl bg-[var(--surface-2)] p-3 text-sm">
    <strong>{heading}</strong>
    {units.added+units.removed+teams.added+teams.removed===0
      ?counts.structureChanged===true
        ?<p className="font-semibold text-[color:var(--sce-warning)]">Gleiche Auswahl, andere Darstellung. Bezeichnungen, Zuordnung und Reihenfolge prüfen.</p>
        :<p>Auswahl und Darstellung unverändert.</p>
      :<ul className="tabular-nums">
        {(units.added>0||units.removed>0)&&<li>Einheiten · {units.added} neu · {units.removed} entfernt</li>}
        {(teams.added>0||teams.removed>0)&&<li>Teams · {teams.added} neu · {teams.removed} entfernt</li>}
      </ul>}
  </div>;
}

export function WebsitePreview({units,teams,initial,save,approve,withdraw,needsReview=false,priorName,suggest,comparison}:{
  comparison?:(Counts & {revision:number;structureChanged:boolean})|null;
  withdraw?:(data:FormData)=>Promise<void>;
  priorName?:string;suggest?:()=>Promise<(Selection & {skipped:number})|null>;
  units:PublicUnitSource[];teams:PublicTeamSource[];initial:Selection;needsReview?:boolean;approve?:(data:FormData)=>Promise<void>;save:(data:FormData)=>Promise<void>;
}){
  const [loading,load]=useTransition();
  const [hint,explain]=useState("");
  const [menu,showMenu]=useState(false);
  const [draft,set]=useState<Selection|null>(null);
  const [search,query]=useState("");
  const [selectedOnly,filter]=useState(false);
  const [limit,show]=useState(pageSize);
  const [group,selectGroup]=useState<"units"|"teams">("units");
  const hydrated=useSyncExternalStore(subscribe,()=>true,()=>false);
  const choice=draft??initial;
  const changed=!sameSelection(choice,initial);
  const changes=useMemo(()=>changed?selectionCounts(initial,choice):null,[changed,initial,choice]);
  const invalid=useMemo(()=>!!draft&&!validSelection(choice,units,teams),[draft,choice,units,teams]);
  const {roots,blocked,unavailable,conflicts,assignments,duplicates}=useMemo(()=>projectStructure(units,teams,choice),[units,teams,choice]);
  const selectedUnits=new Set(choice.units),selectedTeams=new Set(choice.teams);
  const navigation=useMemo(()=>menu?navigationGroups(roots):[],[menu,roots]);
  const parents=useMemo(()=>blocked.length?missingParents(units,teams,choice):[],[blocked,choice,units,teams]);
  const clearing=changed&&!choice.units.length&&!choice.teams.length;
  const names=useMemo(()=>unitLabels(units),[units]);
  const teamNames=useMemo(()=>new Map(reviewerLabels(teams.map(t=>({id:t.id,name:t.displayName})),"Team")
    .map(t=>[t.id,t.name])),[teams]);
  const needle=search.trim().toLocaleLowerCase("de");
  const match=(value:string)=>value.toLocaleLowerCase("de").includes(needle);
  const matchingUnits=units.filter(u=>(!selectedOnly||selectedUnits.has(u.id))&&
    (match(names.get(u.id)!)||match(names.get(u.parentId??"")??"")));
  const matchingTeams=teams.filter(t=>(!selectedOnly||selectedTeams.has(t.id))&&
    (match(teamNames.get(t.id)!)||t.orgUnits.some(link=>match(names.get(link.orgUnitId)??""))));
  const count=group==="units"?matchingUnits.length:matchingTeams.length;
  function propose(){
    if(!suggest||loading||changed)return;
    explain("");
    load(async()=>{
      let next;
      try{next=await suggest()}catch{explain("Vorschlag nicht verfügbar. Bitte erneut versuchen.");return}
      if(!next||!validSelection(next,units,teams)||projectStructure(units,teams,next).blocked.length){
        explain("Keine passende, aktuell freigegebene Auswahl. Bitte manuell auswählen.");
        return;
      }
      // Keep any selection the user made during the request.
      const proposal={units:next.units,teams:next.teams};
      set(value=>value??proposal);
      explain(next.skipped?"Nicht übernommen · "+next.skipped+" Teams. Sichtbarkeit, Namen und Zuordnung prüfen.":"");
    });
  }
  function toggle(key:"units"|"teams",id:string) {
    explain("");
    const ids=choice[key];
    const next={...choice,[key]:ids.includes(id)?ids.filter(k=>k!==id):[...ids,id]};
    set(sameSelection(next,initial)?null:next);
  }
  return <div className="grid min-w-0 items-start gap-4 text-sm [overflow-wrap:anywhere] lg:grid-cols-2">
    <div className="min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
      <h2 className="mb-2 text-lg font-bold">Website-Auswahl</h2>
      <p className="mb-3 text-[color:var(--text-2)]">Nur öffentliche Bezeichnungen auswählen. Übergeordnete Einheiten ebenfalls markieren.</p>
      {suggest&&<div className="mb-3">
        {!changed&&<button type="button" className="fca-button-secondary min-h-11 max-w-full whitespace-normal"
          onClick={propose} disabled={!hydrated||loading}>{loading?"Prüfung läuft …":"Auswahl aus "+priorName+" vorschlagen"}</button>}
        {hint&&<p role="status" className="mt-1 text-[color:var(--text-2)]">{hint}</p>}
      </div>}
      <input className="min-h-11 w-full rounded-xl border px-3" type="search" aria-label="Einheit oder Team suchen"
        placeholder="Einheit oder Team suchen" disabled={!hydrated} value={search} onChange={e=>{query(e.target.value);show(pageSize)}}/>
      <div className="mt-2 flex flex-wrap items-center gap-1" role="group" aria-label="Treffer">
        {(["units","teams"] as const).map(key=><button key={key} type="button" aria-pressed={key===group} disabled={!hydrated}
          className="min-h-11 rounded-xl px-3 aria-pressed:bg-orange-50 aria-pressed:font-semibold aria-pressed:text-amber-950"
          onClick={()=>{selectGroup(key);show(pageSize)}}>
          {key==="units"?"Einheiten · "+matchingUnits.length:"Teams · "+matchingTeams.length}
        </button>)}
        <label className="flex min-h-11 items-center gap-2 px-2">
          <NativeSwitch disabled={!hydrated} checked={selectedOnly} onChange={e=>{filter(e.target.checked);show(pageSize)}}/>
          Nur Auswahl
        </label>
      </div>
      {!count&&<p role="status" className="py-3">{selectedOnly||needle?"Keine Treffer für diesen Filter.":"Noch keine Einträge."}</p>}
      {group==="units"?matchingUnits.slice(0,limit).map(u=><label className="flex min-h-11 items-center gap-3 border-t border-[var(--border)]" key={"u"+u.id}>
        <NativeSwitch disabled={!hydrated||!publicLabel(u.name)} checked={selectedUnits.has(u.id)} onChange={()=>toggle("units",u.id)}/>
        <span>{names.get(u.id)}{!publicLabel(u.name)&&" · Bezeichnung prüfen"}{u.name===names.get(u.id)&&u.parentId&&<small className="ml-2 text-[color:var(--text-2)]">unter {names.get(u.parentId)??"–"}</small>}</span>
      </label>):matchingTeams.slice(0,limit).map(t=>{
        const link=assignments.get(t.id);
        return <label className="flex min-h-11 items-center gap-3 border-t border-[var(--border)] py-2" key={"t"+t.id}>
          <NativeSwitch disabled={!hydrated||(!link&&!selectedTeams.has(t.id))||!t.websiteVisible||!publicLabel(t.displayName)}
            checked={selectedTeams.has(t.id)} onChange={()=>toggle("teams",t.id)}/>
          <span>{teamNames.get(t.id)}{!publicLabel(t.displayName)&&" · Bezeichnung prüfen"}{!t.websiteVisible&&" · privat"}
            {!link&&" · Zuordnung prüfen"}
            {link&&<small className="block text-[color:var(--text-2)]">Hauptgruppe · {names.get(link.primary)}
              {link.secondary.length>0&&" · Zusätzlich "+link.secondary.map(k=>names.get(k)).join(", ")}</small>}
          </span>
        </label>
      })}
      {limit<count&&<button type="button" className="min-h-11 underline" onClick={()=>show(limit+pageSize)}>Weitere anzeigen · {count-limit} verbleibend</button>}
      {parents.length>0&&<div className="my-2 rounded-xl bg-amber-50 p-3 text-amber-950" role="status">
        <p>Fehlende Einheiten · {parents.map(p=>p.name).join(" · ")}</p>
        <button type="button" className="min-h-11 font-semibold underline" disabled={!hydrated}
          onClick={()=>{
            const next={units:[...choice.units,...parents.map(p=>p.id)],teams:choice.teams};
            set(sameSelection(next,initial)?null:next);
          }}>Fehlende Einheiten auswählen</button>
      </div>}
      {changes&&<SelectionChanges counts={changes} heading="Ungespeicherte Änderungen"/>}
      {changes&&withdraw&&!clearing&&<p className="py-2 text-sm text-amber-900">Ein neuer Entwurf benötigt eine erneute interne Freigabe.</p>}
      <form action={save} className="mt-2 flex flex-wrap items-center justify-between gap-3 border-t pt-3">
        {!invalid&&(["units","teams"] as const).map(key=>choice[key].map(id=><input key={key+id} type="hidden" name={key} value={id}/>))}
        <span aria-live="polite">Auswahl insgesamt · {choice.units.length} Einheiten · {choice.teams.length} Teams</span>
        {invalid&&<p role="alert">Daten geändert. Bitte Auswahl zurücksetzen.</p>}
        <button className="fca-button-primary min-h-11" disabled={!hydrated||invalid||blocked.length>0||(!changed&&!needsReview)}>{clearing?"Leere Auswahl speichern":"Entwurf speichern"}</button>
      </form>
      {clearing?<p role="status" className="mt-2 rounded-xl bg-amber-50 p-3 text-amber-950">Nach dem Speichern entfällt die interne Freigabe für diese Saison. Der Verlauf bleibt erhalten.</p>:
        !!(choice.units.length||choice.teams.length)&&<button type="button" disabled={!hydrated} className="min-h-11 text-[color:var(--text-2)] underline"
          onClick={()=>{explain("");set({units:[],teams:[]});filter(false);query("");show(pageSize)}}>Gesamte Auswahl leeren</button>}
    </div>
    <section className="min-w-0 space-y-4 lg:sticky lg:top-20">
      <div className="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
        <h2 className="text-lg font-bold">Website-Vorschau</h2>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Darstellung der Vorschau">
          {[false,true].map(option=><button type="button" key={String(option)} aria-pressed={menu===option}
            onClick={()=>showMenu(option)} className="min-h-11 rounded-xl px-3 aria-pressed:bg-orange-50 aria-pressed:font-semibold aria-pressed:text-amber-950">
            {option?"Teammenü":"Organigramm"}
          </button>)}
        </div>
        <p className="text-[color:var(--text-2)]">Nur Bezeichnungen. Bitte auf Namen und Kontaktdaten prüfen.</p>
        {!roots.length?<p>Die bestehende Website bleibt unverändert.</p>:!menu?<Tree nodes={roots}/>:
          !navigation.length?<p>Noch keine Teams zur Navigation hinzugefügt.</p>:
          <ul className="space-y-4">{navigation.map(({path,teams},i)=><li key={i}>
            <strong>{path.join(" › ")}</strong>
            <ul>{teams.map((label,j)=><li key={j} className="mt-2 border-t border-[var(--border)] pt-2">{label}</li>)}</ul>
          </li>)}</ul>}
        {duplicates.length>0&&<div role="alert" className="rounded-xl bg-amber-50 p-3 text-amber-950">
          <strong>Doppelte Bezeichnungen</strong>
          <p>Pro Gruppe nur einen gleichnamigen Eintrag auswählen oder die Bezeichnung in der Vereinsstruktur ändern.</p>
          <ul className="mt-2">{duplicates.map((label,i)=><li key={i}>{label}</li>)}</ul>
        </div>}
        {!parents.length&&unavailable.length>0&&<p role="alert" className="rounded-xl bg-amber-50 p-3 text-amber-900">Auswahl und übergeordnete Einheiten prüfen · {unavailable.join(", ")}</p>}
      </div>
      {!changed&&!needsReview&&comparison&&<SelectionChanges counts={comparison}
        heading={"Auswahl seit Freigabe · Version "+comparison.revision}/>}
      {changed?<div role="status">Ungespeicherte Vorschau
        <button type="button" className="ml-3 min-h-11 underline" onClick={()=>{set(null);explain("")}}>Zurücksetzen</button></div>:!invalid&&!blocked.length&&!needsReview&&approve&&<form action={approve}>
        <label className="mb-2 flex min-h-11 items-center gap-2">
          <NativeSwitch name="checkedLabels" value="yes" required/>
          Bezeichnungen geprüft · keine personenbezogenen Angaben
        </label>
        <button className="fca-button-secondary min-h-11">Diese Version intern freigeben</button>
      </form>}
      {!changed&&!invalid&&!blocked.length&&!needsReview&&withdraw&&<details>
        <summary className="min-h-11 cursor-pointer py-3 font-semibold">Interne Freigabe zurückziehen</summary>
        <form action={withdraw} className="space-y-3">
          <p>Die Auswahl bleibt als Entwurf erhalten. Für eine neue Freigabe muss eine zweite Person die Struktur prüfen. Die Website bleibt unverändert.</p>
          <button type="submit" className="fca-button-secondary min-h-11" name="withdraw" value="yes">
            Freigabe zurückziehen
          </button>
        </form>
      </details>}
      {conflicts.length>0&&<details className="rounded-xl bg-amber-50 p-4 text-amber-950">
        <summary className="cursor-pointer font-semibold">Zuordnung prüfen · {conflicts.length}</summary>
        {conflicts.map((c,i)=><p className="mt-2" key={i}>{c.team} · {c.reason}</p>)}
      </details>}
    </section>
  </div>;
}
