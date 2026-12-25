"use client";
import { useMemo,useState } from "react";
import { projectStructure,publicLabel,navigationGroups,type PublicBranch,type Selection,type PublicTeamSource,type PublicUnitSource } from "./website-projection";

function Tree({nodes}:{nodes:PublicBranch[]}) {
  return <ul className="space-y-3">{nodes.map((n,i)=><li key={i} className="border-l-2 border-slate-200 pl-3">
    <strong className="block py-1">{n.label}</strong>
    {n.teams.length>0&&<ul className="mb-2 flex flex-wrap gap-2">{n.teams.map((t,index)=><li className="rounded-lg bg-slate-100 px-2 py-1" key={index}>{t}</li>)}</ul>}
    {n.children.length>0&&<Tree nodes={n.children}/>}
  </li>)}</ul>;
}

export function WebsitePreview({units,teams,initial,save,approve}:{
  units:PublicUnitSource[];teams:PublicTeamSource[];initial:Selection;approve?:(data:FormData)=>Promise<void>;save:(data:FormData)=>Promise<void>;
}){
  const [menu,showMenu]=useState(false);
  const [choice,set]=useState<Selection>(initial);
  const {roots,blocked,conflicts,assignments}=useMemo(()=>projectStructure(units,teams,choice),[units,teams,choice]);
  const selectedUnits=new Set(choice.units),selectedTeams=new Set(choice.teams);
  const navigation=navigationGroups(roots);
  const names=new Map(units.map(u=>[u.id,u.name]));
  function toggle(key:"units"|"teams",id:string) {
    set(old=>({...old,[key]:old[key].includes(id)?old[key].filter(value=>value!==id):[...old[key],id]}));
  }
  return <div className="grid min-w-0 items-start gap-4 text-sm [overflow-wrap:anywhere] lg:grid-cols-2">
    <form action={save} className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4">
      <h2 className="mb-2 text-lg font-bold">Sichtbare Einheiten</h2>
      <p className="mb-3 text-slate-600">Nur öffentliche Bezeichnungen auswählen. Übergeordnete Einheiten ebenfalls markieren.</p>
      {units.map(u=><label className="flex min-h-11 items-center gap-3 border-t border-slate-100" key={u.id}>
        <input type="checkbox" name="units" value={u.id} disabled={!publicLabel(u.name)} checked={selectedUnits.has(u.id)} onChange={()=>toggle("units",u.id)}/>
        <span>{u.name}{!publicLabel(u.name)&&" · Bezeichnung prüfen"}{u.parentId&&<small className="ml-2 text-slate-600">unter {names.get(u.parentId)??"–"}</small>}</span>
      </label>)}
      <details className="mt-3 border-t py-3">
        <summary className="cursor-pointer py-2 font-semibold">Teamnavigation · {choice.teams.length} von {teams.length}</summary>
        {teams.map(t=>{
          const link=assignments.get(t.id);
          return <label className="flex min-h-11 items-center gap-3 border-t border-slate-100 py-2" key={t.id}>
            <input type="checkbox" name="teams" value={t.id} disabled={!link||!t.websiteVisible||!publicLabel(t.displayName)} checked={selectedTeams.has(t.id)}
              onChange={()=>toggle("teams",t.id)}/>
            <span>{t.displayName}{!publicLabel(t.displayName)&&" · Bezeichnung prüfen"}{!t.websiteVisible&&" · privat"}
              {link&&<small className="block text-slate-600">Hauptgruppe · {names.get(link.primary)}
                {link.secondary.length>0&&" · Zusätzlich "+link.secondary.map(k=>names.get(k)).join(", ")}</small>}
            </span>
          </label>
        })}
      </details>
      <button className="fca-button-primary min-h-11" disabled={blocked.length>0}>Entwurf speichern</button>
    </form>
    <section className="min-w-0 space-y-4 lg:sticky lg:top-20">
      <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="text-lg font-bold">Website-Vorschau</h2>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Darstellung der Vorschau">
          {[false,true].map(option=><button type="button" key={String(option)} aria-pressed={menu===option}
            onClick={()=>showMenu(option)} className="min-h-11 rounded-xl px-3 aria-pressed:bg-orange-50 aria-pressed:font-semibold aria-pressed:text-amber-950">
            {option?"Teammenü":"Organigramm"}
          </button>)}
        </div>
        <p className="text-slate-600">Nur Bezeichnungen. Bitte auf Namen und Kontaktdaten prüfen.</p>
        {!roots.length?<p>Die bestehende Website bleibt unverändert.</p>:!menu?<Tree nodes={roots}/>:
          !navigation.length?<p>Noch keine Teams zur Navigation hinzugefügt.</p>:
          <ul className="space-y-4">{navigation.map(({path,teams},i)=><li key={i}>
            <strong>{path.join(" › ")}</strong>
            <ul>{teams.map((label,j)=><li key={j} className="mt-2 border-t border-slate-100 pt-2">{label}</li>)}</ul>
          </li>)}</ul>}
        {blocked.length>0&&<p role="alert" className="rounded-xl bg-amber-50 p-3 text-amber-900">Auswahl und übergeordnete Einheiten prüfen · {blocked.join(", ")}</p>}
      </div>
      {choice!==initial?<div role="status">Ungespeicherte Vorschau
        <button type="button" className="ml-3 min-h-11 underline" onClick={()=>set(initial)}>Zurücksetzen</button></div>:approve&&<form action={approve}>
        <label className="mb-2 flex min-h-11 items-center gap-2">
          <input type="checkbox" name="checkedLabels" value="yes" required/>
          Bezeichnungen geprüft · keine personenbezogenen Angaben
        </label>
        <button className="fca-button-secondary min-h-11">Diese Version intern freigeben</button>
      </form>}
      {conflicts.length>0&&<details className="rounded-xl bg-amber-50 p-4 text-amber-950">
        <summary className="cursor-pointer font-semibold">Zuordnung prüfen · {conflicts.length}</summary>
        {conflicts.map((c,i)=><p className="mt-2" key={i}>{c.team} · {c.reason}</p>)}
      </details>}
    </section>
  </div>;
}
