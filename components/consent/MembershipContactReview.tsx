"use client";
import Link from "next/link";
import {useState} from "react";
import s from "./MemberPrivacy.module.css";

type Entry={id:string;name:string;group:string;review:boolean};
export function MembershipContactReview({entries}:{entries:Entry[]}){
 const [filter,setFilter]=useState(""),[search,setSearch]=useState(""),[page,setPage]=useState(0);
 const groups=Array.from(new Set(entries.map(e=>e.group))).sort();
 const query=search.trim().toLocaleLowerCase("de");
 const visible=entries.filter(e=>(filter==="review"?e.review:!filter||filter===e.group)&&e.name.toLocaleLowerCase("de").includes(query));
 const pages=Math.max(1,Math.ceil(visible.length/25)),index=Math.min(page,pages-1);
 function select(group:string){setFilter(group);setPage(0);}
 const options=[["","Alle Kontakte"],["review","Zu prüfen"],...groups.map(g=>[g,g])];
 const groupCounts=new Map<string,number>();let reviewCount=0;
 for(const e of entries){groupCounts.set(e.group,(groupCounts.get(e.group)??0)+1);if(e.review)reviewCount++;}
 const counts=options.map(([key,label])=>({key,label,count:key==="review"?reviewCount:!key?entries.length:groupCounts.get(key)??0}));
 return <section className={s.panel} aria-label="Kontaktprüfung">
  <h2>Kontaktprüfung</h2>
  <p>Importierte CSV-Kontakte werden automatisch erkannt. Nur fehlende oder widersprüchliche Angaben müssen geprüft werden. Kontakte mit offener Zuordnung sind nicht versandbereit. Ein Kontakt ist keine Medienfreigabe.</p>
  <div className={s.stats}>{counts.map(({key,label,count})=>
    <button type="button" key={key} aria-pressed={filter===key} onClick={()=>select(key)} data-alert={key==="review"&&count>0}>
      <strong>{count}</strong>{label}
    </button>)}</div>
  <div className={s.tools}>
   <input aria-label="Mitglied suchen" placeholder="Mitglied suchen …" type="search" value={search} onChange={e=>{setSearch(e.target.value);setPage(0);}}/>
   <select aria-label="Kontaktstatus" value={filter} onChange={e=>select(e.target.value)}>
    {counts.map(({key,label,count})=><option value={key} key={key}>{label} ({count})</option>)}
   </select>
   <span role="status">{visible.length} Treffer</span>
   {(filter||search)&&<button type="button" onClick={()=>{select("");setSearch("");}}>Filter löschen</button>}
  </div>
  <ul>{visible.slice(index*25,index*25+25).map(e=><li key={e.id}>
   <Link prefetch={false} className={s.person} href={"/dashboard/persons/"+encodeURIComponent(e.id)}>
    <strong>{e.name}</strong>
    <span data-alert={e.review}>{e.group}</span><b aria-hidden>›</b>
   </Link>
  </li>)}</ul>
  {!visible.length&&<p>{!entries.length?"Keine aktiven Personen.":filter==="review"&&!query?"Keine offenen Kontaktprüfungen.":"Keine Treffer. Ändere den Namen oder den Filter."}</p>}
  {pages>1&&<div className={s.tools}>
   <button type="button" disabled={!index} onClick={()=>setPage(index-1)}>Zurück</button>
   <span aria-live="polite">Seite {index+1} von {pages}</span>
   <button type="button" disabled={index+1>=pages} onClick={()=>setPage(index+1)}>Weiter</button>
  </div>}
 </section>;
}