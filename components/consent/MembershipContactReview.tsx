"use client";
import Link from "next/link";
import {useState} from "react";
export function MembershipContactReview({entries}:{entries:{id:string;name:string;group:string}[]}){
 const [filter,setFilter]=useState(""),[search,setSearch]=useState(""),[page,setPage]=useState(0);
 const groups=Array.from(new Set(entries.map(e=>e.group))).sort();
 const visible=entries.filter(e=>(!filter||filter===e.group)&&e.name.toLocaleLowerCase("de").includes(search.trim().toLocaleLowerCase("de")));
 const pages=Math.max(1,Math.ceil(visible.length/25)),index=Math.min(page,pages-1);
 return <section className="my-5 space-y-4 rounded-xl border border-[var(--border)] p-4">
  <h2 className="font-semibold">Kontaktprüfung</h2>
  <div className="flex flex-wrap gap-3">
   <input className="min-w-0 rounded-xl border p-2" aria-label="Mitglied suchen" placeholder="Mitglied suchen" type="search" value={search} onChange={e=>{setSearch(e.target.value);setPage(0);}}/>
   <select className="max-w-full rounded-xl border p-2" aria-label="Kontaktstatus" value={filter} onChange={e=>{setFilter(e.target.value);setPage(0);}}>
    <option value="">Alle Kontakte ({entries.length})</option>
    {groups.map(group=><option value={group} key={group}>{group} ({entries.filter(e=>e.group===group).length})</option>)}
   </select>
  </div>
  <ul className="divide-y">{visible.slice(index*25,index*25+25).map(e=><li key={e.id} className="flex flex-wrap justify-between gap-2 py-2">
   <Link prefetch={false} className="break-words font-semibold underline" href={"/dashboard/persons/"+encodeURIComponent(e.id)}>{e.name}</Link>
   <span className="text-sm">{e.group}</span>
  </li>)}</ul>
  <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
   <button type="button" className="rounded-xl border px-3 py-2 disabled:opacity-50" disabled={!index} onClick={()=>setPage(index-1)}>Zurück</button>
   <span role="status">{visible.length} Treffer · Seite {index+1} von {pages}</span>
   <button type="button" className="rounded-xl border px-3 py-2 disabled:opacity-50" disabled={index+1>=pages} onClick={()=>setPage(index+1)}>Weiter</button>
  </div>
 </section>;
}
