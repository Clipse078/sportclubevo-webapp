"use client";

import {useActionState,useMemo,useState} from "react";
import {linkVersion,type Link} from "./season-links";

export type EditorTeam={id:string;displayName:string;orgUnits:Link[]};
export type EditorUnit={id:string;name:string};
export type SaveResult={ok:boolean}|null;
type Props={
  units:EditorUnit[];
  teams:EditorTeam[];
  saveAction:(previous:SaveResult,data:FormData)=>Promise<SaveResult>;
};
const field="mt-1 block min-h-11 w-full min-w-0 max-w-full rounded-xl border border-slate-300 bg-white px-3 text-base";
const button="fca-button-secondary min-h-11";

export function TeamEditor({units,teams,saveAction}:Props){
  const [selected,select]=useState("");
  const [query,search]=useState("");
  const [onlyIssues,filter]=useState(false);
  const [result,send,pending]=useActionState(saveAction,null);
  const [edited,setEdited]=useState("");
  const [choice,choose]=useState({team:"",unit:"",mode:"",version:""});
  const names=useMemo(()=>new Map(units.map(u=>[u.id,u.name])),[units]);
  const index=useMemo(()=>teams.map(team=>{
    const links=team.orgUnits;
    const main=links.filter(l=>l.isPrimary);
    const primary=main.length===1&&names.has(main[0].orgUnitId)?main[0]:undefined;
    const extra=links.filter(l=>!l.isPrimary);
    const reason=main.length>1?"Mehrere Haupteinheiten":main.length?"Haupteinheit inaktiv":"Haupteinheit fehlt";
    const label=primary?names.get(primary.orgUnitId):reason;
    return {team,primary,label,extra,main,search:[team.displayName,...links.map(l=>names.get(l.orgUnitId))].join(" ").toLowerCase()};
  }).sort((a,b)=>Number(!!a.primary)-Number(!!b.primary)),[teams,names]);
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
  const hidden=row&&<>
    <input type="hidden" name="team" value={row.team.id}/>
    <input type="hidden" name="version" value={version}/>
  </>;
  function resetChoice(){choose({team:"",unit:"",mode:"",version:""});setEdited("")}
  function track(){setEdited(row?.team.displayName??"")}
  return <details className="mb-3 scroll-mt-24 rounded-2xl border border-slate-200 px-4 text-sm [overflow-wrap:anywhere]" id="season-links">
    <summary className="min-h-11 cursor-pointer py-3 font-semibold">Teams zuordnen · {teams.length}
      {conflicts>0&&<span className="ml-2 text-amber-900">Haupteinheit prüfen · {conflicts}</span>}
    </summary>
    <fieldset disabled={pending} className="min-w-0 space-y-3 pb-4" aria-busy={pending}>
      <legend className="sr-only">Zuordnung in der gewählten Saison</legend>
      <div className="grid items-end gap-3 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1.5fr)]">
        <label className="min-w-0">Suche
          <input type="search" placeholder="Team oder Einheit" className={field} value={query} autoComplete="off"
            maxLength={100} onChange={e=>{search(e.target.value);select("");resetChoice()}}/>
        </label>
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={onlyIssues}
          onChange={e=>{filter(e.target.checked);select("");resetChoice()}}/>Nur Konflikte ({conflicts})</label>
        <label className="min-w-0">Team · {rows.length}
          <select className={field} disabled={!rows.length} value={row?.team.id??""} onChange={e=>{select(e.target.value);resetChoice()}}>
            {rows.map(r=><option key={r.team.id} value={r.team.id}>{r.team.displayName} · {r.label}</option>)}
          </select>
        </label>
      </div>
      <div role="status" aria-live="polite">
        {pending?"Zuordnung wird gespeichert …":result&&edited&&
          <p className={result.ok?"text-emerald-900":"text-amber-900"}>{edited} · {result.ok?"Gespeichert":"Nicht gespeichert. Aktuellen Stand und Berechtigung prüfen."}</p>}
        {!row&&<p>{onlyIssues&&!conflicts?"Alle Teams haben eine Haupteinheit.":"Keine passenden Teams."}</p>}
      </div>
      {row&&<div key={row.team.id+version} className="min-w-0 space-y-3 rounded-xl bg-slate-50 p-3">
        <p className="font-semibold">{row.team.displayName}</p>
        <p className={row.primary?"":"text-amber-900"}>{row.primary?"Haupteinheit · "+row.label:row.label}
          {row.main.length>1&&" · "+row.main.map(l=>names.get(l.orgUnitId)??"Inaktiv").join(", ")}</p>
        {row.extra.length>0&&<p>Zusätzlich · {row.extra.map(l=>names.get(l.orgUnitId)??"Inaktiv").join(", ")}</p>}
        <form action={send} onSubmit={track} className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
          {hidden}
          <label className="min-w-0">Einheit
            <select name="unit" required className={field} value={target}
              onChange={e=>choose({team:row.team.id,version,unit:e.target.value,mode})}>
              <option value="">Einheit wählen</option>
              {units.map(u=><option key={u.id} value={u.id} disabled={u.id===row.primary?.orgUnitId}>{u.name}</option>)}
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
          <button className="fca-button-primary min-h-11" disabled={!units.length||duplicate}>Zuweisen</button>
        </form>
        <p className="text-slate-600" aria-live="polite">
          {duplicate?"Bereits zusätzlich zugeordnet. Eine andere Einheit wählen oder zur Haupteinheit machen.":
            target&&mode==="primary"?"Neue Haupteinheit · "+names.get(target)+". Weitere Zuordnungen bleiben erhalten.":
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
      </div>}
    </fieldset>
  </details>;
}
