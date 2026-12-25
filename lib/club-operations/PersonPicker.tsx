"use client";
import { useEffect, useState } from "react";

type Option = {id:string; name:string};
export function PersonPicker({lookup,staff=false}:{lookup:(term:string)=>Promise<Option[]>;staff?:boolean}) {
  const [term,setTerm]=useState("");
  const [results,setResults]=useState<Option[]>([]);
  const [status,setStatus]=useState("");
  const [choice,choose]=useState<Option|null>(null);
  useEffect(()=>{
    if(term.trim().length<2 || choice) return;
    let ignore=false;
    const timer=setTimeout(async()=>{
      try {
        const options=await lookup(term);
        if(!ignore){setResults(options);setStatus(options.length?"Bitte auswählen":"Keine Treffer");}
      }catch{if(!ignore)setStatus("Suche fehlgeschlagen.");}
    },350);
    return ()=>{ignore=true;clearTimeout(timer)};
  },[term,choice,lookup]);
  const clear=()=>{choose(null);setTerm("");setResults([]);setStatus("")};
  const name=staff?"responsible":"holder";
  if(choice)return <div className="flex flex-wrap items-center gap-2">
    <input type="hidden" name={name} value={choice.id}/>{choice.name}
    <button type="button" className="min-h-11 underline" onClick={clear}>Ändern</button>
  </div>;
  return <div className="min-w-0">
    <label>{staff?"Verantwortung ändern":"Person suchen"}
      <input className="mt-1 block min-h-11 w-full rounded-xl border bg-white px-3" autoComplete="off"
        placeholder="Mindestens 2 Zeichen" maxLength={60} value={term}
        onChange={e=>{setTerm(e.target.value);setResults([]);setStatus(e.target.value.trim().length>=2?"Suche …":"")}}/>
    </label>
    <small role="status">{status}</small>
    {results.map(r=><button type="button" key={r.id} onClick={()=>choose(r)}
      className="block min-h-11 w-full border-b text-left hover:bg-slate-50">{r.name} · {r.id.slice(-5)}</button>)}
    {staff && <button type="button" className="min-h-11 underline" onClick={()=>choose({id:"",name:"Nicht zugewiesen"})}>Zuweisung entfernen</button>}
  </div>;
}
