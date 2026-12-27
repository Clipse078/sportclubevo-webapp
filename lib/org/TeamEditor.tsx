"use client";

import { NativeSwitch } from "@/components/ui/SwitchToggle";
import {createContext,useContext,useRef,useActionState,useMemo,useState,useTransition,useId,type ReactNode} from "react";
import {unitLabels} from "./unit-outline";
import {reviewerLabels} from "../reviewer-labels";
import {linkVersion,type Link} from "./season-links";

export type EditorTeam={id:string;displayName:string;ownershipConflict?:boolean;orgUnits:Link[]};
export type EditorUnit={id:string;name:string;parentId?:string|null};
export type SaveResult={ok:boolean}|null;
type TeamPlacement={id:string;name:string;primary:boolean;order:number};
export function teamPlacementIndex(teams: EditorTeam[], activeUnits: ReadonlySet<string>, names?: ReadonlyMap<string,string>) {
  const labels = names ?? new Map(reviewerLabels(teams.map(team => ({ id: team.id, name: team.displayName })), "Team")
    .map(team => [team.id, team.name]));
  const groups = new Map<string, TeamPlacement[]>();
  for (const team of teams) {
    const main = team.orgUnits.filter(link => link.isPrimary);
    if (team.ownershipConflict || main.length !== 1 || !activeUnits.has(main[0].orgUnitId)) continue;
    for (const link of team.orgUnits) {
      if (!activeUnits.has(link.orgUnitId)) continue;
      const group = groups.get(link.orgUnitId) ?? [];
      group.push({ id: team.id, name: labels.get(team.id) ?? team.displayName, primary: link.isPrimary, order: link.displayOrder });
      groups.set(link.orgUnitId, group);
    }
  }
  for (const group of groups.values()) group.sort((a, b) => Number(b.primary) - Number(a.primary) ||
    a.order - b.order || a.name.localeCompare(b.name, "de"));
  return groups;
}
const PlacementContext=createContext<{
  byUnit:Map<string,TeamPlacement[]>;open:(team:string)=>void;pending:boolean;
}|null>(null);
export function useTeamPlacements(){return useContext(PlacementContext)}

type HistoryEntry={at:string;when:string;author:string;event:string};
type LoadHistory=(team:string)=>Promise<HistoryEntry[]|null>;
type Props={
  historyAction?:LoadHistory;
  children?:ReactNode;
  units:EditorUnit[];
  teams:EditorTeam[];
  saveAction:(previous:SaveResult,data:FormData)=>Promise<SaveResult>;
};
const field="mt-1 block min-h-11 w-full min-w-0 max-w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-base";
const button="fca-button-secondary min-h-11";

function TeamHistory({load,team}:{load:LoadHistory;team:string}){
  const [entries,set]=useState<HistoryEntry[]|null|undefined>();
  const [pending,start]=useTransition();
  const id=useId();
  const open=pending||entries!==undefined;
  function toggle(){
    if(open){set(undefined);return}
    start(async()=>{
      try{set(await load(team))}
      catch{set(null)}
    });
  }
  return <div className="border-t border-[var(--border)]">
    <button type="button" disabled={pending} aria-expanded={open} aria-controls={id}
      onClick={toggle} className="min-h-11 py-2 font-semibold">
      {open?"Zuordnungsverlauf schliessen":"Zuordnungsverlauf anzeigen"}
    </button>
    <div id={id} role="status" aria-busy={pending}>
      {pending?<p>Verlauf wird geladen …</p>:entries===null?<p>Verlauf nicht verfügbar. Bitte die Seite neu laden.</p>:
        entries&&(!entries.length?<p>Noch keine Änderungen in dieser Saison.</p>:<>
          <p className="text-[color:var(--text-2)]">Letzte Änderungen · heutige Namen der Einheiten</p>
          <ol className="max-h-72 overflow-y-auto overscroll-contain" tabIndex={0} aria-label="Zuordnungsverlauf">
            {entries.map(({author,event,at,when},i)=><li key={at+i} className="border-b border-[var(--border)] py-2 last:border-0">
              <strong className="block">{event}</strong>
              <span className="text-[color:var(--text-2)]">{author} · <time dateTime={at}>
                {when}
              </time></span>
            </li>)}
          </ol>
        </>)}
    </div>
  </div>;
}

export function TeamEditor({units,teams,saveAction,historyAction,children}:Props){
  const editor=useRef<HTMLDetailsElement>(null);
  const picker=useRef<HTMLSelectElement>(null);
  const [selected,select]=useState("");
  const [query,search]=useState("");
  const [onlyIssues,filter]=useState(false);
  const [result,send,pending]=useActionState(saveAction,null);
  const [edited,setEdited]=useState("");
  const [choice,choose]=useState({team:"",unit:"",mode:"",version:""});
  const names=useMemo(()=>unitLabels(units),[units]);
  const teamNames=useMemo(()=>new Map(reviewerLabels(teams.map(t=>({id:t.id,name:t.displayName})),"Team")
    .map(t=>[t.id,t.name])),[teams]);
  const index=useMemo(()=>teams.map(team=>{
    const displayName=teamNames.get(team.id)!;
    const links=team.orgUnits;
    const main=links.filter(l=>l.isPrimary);
    const primary=!team.ownershipConflict&&main.length===1&&names.has(main[0].orgUnitId)?main[0]:undefined;
    const extra=links.filter(l=>!l.isPrimary);
    const reason=team.ownershipConflict?"Ungültige Teamzuordnung":main.length>1?"Mehrere Haupteinheiten":main.length?"Haupteinheit inaktiv":"Haupteinheit fehlt";
    const label=primary?names.get(primary.orgUnitId):reason;
    return {team:{...team,displayName},primary,label,extra,main,search:[displayName,...links.map(l=>names.get(l.orgUnitId))].join(" ").toLowerCase()};
  }).sort((a,b)=>Number(!!a.primary)-Number(!!b.primary)),[teams,names,teamNames]);
  // Reuse this editor's authorised, season-bound records. Never expose a
  // second set of team data through the general organisation query.
  const byUnit=useMemo(()=>children
    ?teamPlacementIndex(teams,new Set(names.keys()),teamNames) : new Map<string,TeamPlacement[]>(),
  [teams,names,teamNames,children]);
  const conflicts=index.filter(r=>!r.primary).length;
  const term=query.trim().toLowerCase();
  const rows=index.filter(r=>(!onlyIssues||!r.primary)&&r.search.includes(term));
  const row=rows.find(r=>r.team.id===selected)??rows[0];
  const version=row?linkVersion(row.team.orgUnits):"";
  const same=row&&choice.team===row.team.id&&choice.version===version;
  const target=same?choice.unit:"";
  const mode=!row?.primary?"primary":same?choice.mode:"";
  const assigned=row?.extra.some(l=>l.orgUnitId===target);
  const duplicate=!!assigned&&mode==="secondary";
  const former=row?.main.filter(l=>l.orgUnitId!==target).map(l=>names.get(l.orgUnitId)??"Inaktiv");
  const hidden=row&&<>
    <input type="hidden" name="team" value={row.team.id}/>
    <input type="hidden" name="version" value={version}/>
  </>;
  function resetChoice(){choose({team:"",unit:"",mode:"",version:""});setEdited("")}
  function track(){setEdited(row?.team.displayName??"")}
  function jump(id:string){
    if(!editor.current||pending||!index.some(r=>r.team.id===id))return;
    search("");filter(false);select(id);resetChoice();
    editor.current.open=true;
    requestAnimationFrame(()=>{
      picker.current?.focus({preventScroll:true});
      editor.current?.scrollIntoView({block:"start"});
    });
  }
  return <><details ref={editor} className="mb-3 scroll-mt-24 rounded-2xl border border-[var(--border)] px-4 text-sm [overflow-wrap:anywhere]" id="season-links">
    <summary className="min-h-11 cursor-pointer py-3 font-semibold">Teams zuordnen · {teams.length}
      {conflicts>0&&<span className="ml-2 text-[color:var(--sce-warning)]">Haupteinheit prüfen · {conflicts}</span>}
    </summary>
    <fieldset disabled={pending} className="min-w-0 space-y-3 pb-4" aria-busy={pending}>
      <legend className="sr-only">Zuordnung in der gewählten Saison</legend>
      <div className="grid items-end gap-3 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1.5fr)]">
        <label className="min-w-0">Suche
          <input type="search" placeholder="Team oder Einheit" className={field} value={query} autoComplete="off"
            maxLength={100} onChange={e=>{search(e.target.value);select("");resetChoice()}}/>
        </label>
        <label className="flex min-h-11 items-center gap-2"><NativeSwitch checked={onlyIssues}
          onChange={e=>{filter(e.target.checked);select("");resetChoice()}}/>Nur Konflikte ({conflicts})</label>
        <label className="min-w-0">Team · {rows.length}
          <select ref={picker} className={field} disabled={!rows.length} value={row?.team.id??""} onChange={e=>{select(e.target.value);resetChoice()}}>
            {rows.map(r=><option key={r.team.id} value={r.team.id}>{r.team.displayName} · {r.label}</option>)}
          </select>
        </label>
      </div>
      <div role="status" aria-live="polite">
        {pending?"Zuordnung wird gespeichert …":result&&edited&&
          <p className={result.ok?"text-[color:var(--sce-success)]":"text-[color:var(--sce-warning)]"}>{edited} · {result.ok?"Gespeichert":"Nicht gespeichert. Aktuellen Stand und Berechtigung prüfen."}</p>}
        {!row&&<p>{onlyIssues&&!conflicts?"Alle Teams haben eine Haupteinheit.":"Keine passenden Teams."}</p>}
      </div>
      {row&&<div key={JSON.stringify([row.team.id,version])} className="min-w-0 space-y-3 rounded-xl bg-[var(--surface-2)] p-3">
        <p className="font-semibold">{row.team.displayName}</p>
        <p className={row.primary?"":"text-[color:var(--sce-warning)]"}>{row.primary?"Haupteinheit · "+row.label:row.label}
          {row.main.length>1&&" · "+row.main.map(l=>names.get(l.orgUnitId)??"Inaktiv").join(", ")}</p>
        {row.extra.length>0&&<p>Zusätzlich · {row.extra.map(l=>names.get(l.orgUnitId)??"Inaktiv").join(", ")}</p>}
        {row.team.ownershipConflict?<p role="alert" className="text-[color:var(--sce-warning)]">Zuordnung gesperrt. Die Vereinsverwaltung muss die Verknüpfung prüfen.</p>:<><form action={send} onSubmit={track} className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
          {hidden}
          <label className="min-w-0">Einheit
            <select name="unit" required className={field} value={target}
              onChange={e=>choose({team:row.team.id,version,unit:e.target.value,mode})}>
              <option value="">Einheit wählen</option>
              {units.map(u=><option key={u.id} value={u.id} disabled={u.id===row.primary?.orgUnitId}>{names.get(u.id)}</option>)}
            </select>
          </label>
          <label className="min-w-0">Zuordnung
            <select name="mode" required className={field} value={mode}
              onChange={e=>choose({team:row.team.id,version,unit:target,mode:e.target.value})}>
              {row.primary&&<option value="">Art wählen</option>}
              <option value="primary">Als Haupteinheit</option>
              {row.primary&&<option value="secondary">Zusätzlich zuweisen</option>}
            </select>
          </label>
          <button className="fca-button-primary min-h-11" disabled={!target||!mode||duplicate||!names.has(target)}>Zuweisen</button>
        </form>
        <p className="text-[color:var(--text-2)]" aria-live="polite">
          {duplicate?"Bereits zusätzlich zugeordnet. Eine andere Einheit wählen oder zur Haupteinheit machen.":
            target&&mode==="primary"?<>Neue Haupteinheit · <strong>{names.get(target)}</strong>
              {!!former?.length&&<> · Künftig zusätzlich · {former.join(", ")}</>}
              <span className="block">Nur die Haupteinheit zählt für die Teamübersicht und die Website-Vorschau.</span></>:
            target&&mode==="secondary"?<>Zusätzlich · {names.get(target)}. Die Hauptgruppe bleibt unverändert.</>:
            "Nur für die gewählte Saison. Bisherige Haupteinheiten bleiben zusätzlich zugeordnet."}
        </p>
        {row.primary&&<details>
          <summary className="min-h-11 cursor-pointer py-3">Reihenfolge in der Hauptgruppe · {row.primary.displayOrder}</summary>
          <form action={send} onSubmit={track} className="flex flex-wrap items-end gap-2">
            {hidden}
            <input type="hidden" name="mode" value="order"/>
            <input type="hidden" name="unit" value={row.primary.orgUnitId}/>
            <label className="min-w-0">Position
              <input className={field} name="order" type="number" min={0} max={999999} required defaultValue={row.primary.displayOrder}/>
            </label>
            <button className={button}>Reihenfolge speichern</button>
          </form>
          <p className="pt-2">Kleinere Zahlen zuerst, bei Gleichstand alphabetisch.</p>
        </details>}
        </>}{historyAction&&<TeamHistory team={row.team.id} load={historyAction}/>}
      </div>}
    </fieldset>
  </details>
  {children&&<PlacementContext.Provider value={{byUnit,open:jump,pending}}>{children}</PlacementContext.Provider>}
  </>;
}
