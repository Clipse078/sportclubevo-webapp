"use client";
import {useState} from "react";
import {PackageCheck} from "lucide-react";
import type {TrainerEquipmentResult} from "./trainer-team-equipment";
const size=20,formatted=new Intl.NumberFormat("de-CH");
const date=(value:string|null)=>value?value.split("-").reverse().join("."):"Ohne Frist";
export function TrainerTeamEquipment({result}:{result:TrainerEquipmentResult}){
  const [search,setSearch]=useState(""),[page,setPage]=useState(0);
  const matches=result.ok?result.items.filter(item=>[item.title,item.category].join(" ").toLocaleLowerCase("de-CH").includes(search.trim().toLocaleLowerCase("de-CH"))):[];
  const pages=Math.max(1,Math.ceil(matches.length/size)),current=Math.min(page,pages-1);
  return <section aria-label="Teambestand dieser Saison" className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3 min-w-0">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold flex items-center gap-2"><PackageCheck size={20} aria-hidden/> Teambestand dieser Saison</h2>{result.ok&&<span className="text-sm font-medium">{formatted.format(result.items.length)} Artikel</span>}</div>
    {!result.ok?<p role="alert">Teambestand nicht verfügbar. Es werden keine unvollständigen Angaben angezeigt.</p>:result.items.length===0?<p className="text-sm">Für diese Team-Saison ist kein Material mit eindeutiger Saisonzuordnung ausgegeben.</p>:<>
      <label className="block text-sm">Teambestand durchsuchen<input type="search" maxLength={100} value={search} onChange={e=>{setSearch(e.target.value);setPage(0)}} className="mt-1 block min-h-11 w-full sm:max-w-sm min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3" placeholder="Artikel oder Kategorie"/></label>
      {matches.length===0?<p>Keine Artikel für diese Suche.</p>:<ul className="space-y-2">{matches.slice(current*size,(current+1)*size).map(item=><li key={item.id} className="rounded-xl border border-[var(--border)] p-3 min-w-0"><div className="flex flex-wrap gap-2 justify-between"><h3 className="font-medium break-words min-w-0">{item.title}</h3><span className="font-semibold">{formatted.format(item.quantity)} Stück</span></div><p className="text-sm">{item.category}</p><div className="text-sm flex flex-wrap gap-x-3 gap-y-1">{item.dueGroups.map(g=><span key={g.date??"none"}>{formatted.format(g.quantity)} · {date(g.date)}</span>)}</div></li>)}</ul>}
      {pages>1&&<nav aria-label="Teambestand Seiten" className="flex flex-wrap items-center justify-between gap-2"><button type="button" className="fca-button-secondary min-h-11" disabled={current===0} onClick={()=>setPage(current-1)}>Zurück</button><span className="text-sm">Seite {current+1} von {pages}</span><button type="button" className="fca-button-secondary min-h-11" disabled={current+1===pages} onClick={()=>setPage(current+1)}>Weiter</button></nav>}
    </>}
    <p className="text-sm text-[var(--text-2)]">Nur eindeutig dieser Team-Saison zugeordnetes Material; keine Budget- oder Lagerfreigabe.</p>
  </section>;
}
