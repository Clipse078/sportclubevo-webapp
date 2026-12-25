"use client";
import { useMemo,useState } from "react";
import { projectStructure,type PublicBranch,type Selection,type PublicTeamSource,type PublicUnitSource } from "./website-projection";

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
  const [choice,set]=useState<Selection>(initial);
  const {roots,blocked,conflicts,assignments}=useMemo(()=>projectStructure(units,teams,choice),[units,teams,choice]);
  const names=new Map(units.map(u=>[u.id,u.name]));
  function toggle(key:"units"|"teams",id:string) {
    set(old=>({...old,[key]:old[key].includes(id)?old[key].filter(value=>value!==id):[...old[key],id]}));
  }
  return <div className="grid min-w-0 items-start gap-4 text-sm [overflow-wrap:anywhere] lg:grid-cols-2">
    <form action={save} className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4">
      <h2 className="mb-2 text-lg font-bold">Sichtbare Einheiten</h2>
      <p className="mb-3 text-slate-600">Nur öffentliche Bezeichnungen auswählen. Übergeordnete Einheiten ebenfalls markieren.</p>
      {units.map(u=><label className="flex min-h-11 items-center gap-3 border-t border-slate-100" key={u.id}>
        <input type="checkbox" name="units" value={u.id} checked={choice.units.includes(u.id)} onChange={()=>toggle("units",u.id)}/>
        <span>{u.name}{u.parentId&&<small className="ml-2 text-slate-600">unter {names.get(u.parentId)??"–"}</small>}</span>
      </label>)}
      <details className="mt-3 border-t py-3">
        <summary className="cursor-pointer py-2 font-semibold">Teamnavigation · {choice.teams.length} von {teams.length}</summary>
        {teams.map(t=>{
          const link=assignments.get(t.id);
          return <label className="flex min-h-11 items-center gap-3 border-t border-slate-100 py-2" key={t.id}>
            <input type="checkbox" name="teams" value={t.id} disabled={!link||!t.websiteVisible} checked={choice.teams.includes(t.id)}
              onChange={()=>toggle("teams",t.id)}/>
            <span>{t.displayName}{!t.websiteVisible&&" · privat"}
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
        <p className="text-slate-600">Nur Struktur und Teamnamen. Keine Personen oder Kontaktdaten.</p>
        {roots.length?<Tree nodes={roots}/>:<p>Die bestehende Website bleibt unverändert.</p>}
        {blocked.length>0&&<p role="alert" className="rounded-xl bg-amber-50 p-3 text-amber-900">Bitte übergeordnete Einheit prüfen · {blocked.join(", ")}</p>}
      </div>
      {choice!==initial?<p role="status">Ungespeicherte Vorschau</p>:approve&&<form action={approve}>
        <button className="fca-button-secondary min-h-11">Diese Version intern freigeben</button>
      </form>}
      {conflicts.length>0&&<details className="rounded-xl bg-amber-50 p-4 text-amber-950">
        <summary className="cursor-pointer font-semibold">Zuordnung prüfen · {conflicts.length}</summary>
        {conflicts.map((c,i)=><p className="mt-2" key={i}>{c.team} · {c.reason}</p>)}
      </details>}
    </section>
  </div>;
}
