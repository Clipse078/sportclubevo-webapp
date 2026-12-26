"use client";

import { reviewerLabels } from "../reviewer-labels";
import {useMemo,useRef,useState,useTransition} from "react";

type Option={id:string;name:string};
type Prefill={article:string;team:string;quantity:number;due:string};
const input="mt-1 block min-h-11 w-full min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-base";

type Options={articles:(Option&{free:number})[];teams:Option[]};

export function MaterialFields({articles:stored,teams:groups,today,initial,loadAction}:Options&{
  loadAction?:()=>Promise<Options|null>;
  today:string;
  initial?:Prefill;
}){
  const lazy=!!loadAction&&!initial;
  const [options,set]=useState<Options|null|undefined>();
  const [pending,start]=useTransition();
  const fetching=useRef(false);
  const articles=options?.articles??stored;
  const teams=options?.teams??groups;
  function load(){
    if(!loadAction||!lazy||options||fetching.current)return;
    fetching.current=true;
    start(async()=>{
      try{set(await loadAction())}
      catch{set(null)}
      finally{fetching.current=false}
    });
  }
  const [id,select]=useState(initial?.article??"");
  const [amount,setAmount]=useState(String(initial?.quantity??1));
  const teamOptions=useMemo(()=>reviewerLabels(teams,"Team"),[teams]);
  const stockOptions=useMemo(()=>reviewerLabels(articles,"Artikel"),[articles]);
  const current=articles.find(a=>a.id===id);
  const remaining=(current?.free??0)-Number(amount);
  return <details className="sm:col-span-2" open={!!initial} onToggle={e=>{if(e.currentTarget.open&&options===undefined)load()}}>
    <summary className="cursor-pointer py-3 font-semibold">Material für ein Team anfordern
      {id&&<span className="mt-1 block [overflow-wrap:anywhere] font-normal text-[color:var(--text-2)]">{amount||"–"} × {stockOptions.find(a=>a.id===id)?.name??"Artikel prüfen"}</span>}
    </summary>
    {lazy&&!options?<div aria-busy={pending} className="py-2">
      {pending||options===undefined?<p role="status">Bestand wird geladen …</p>:<>
        <p role="alert">Bestand nicht verfügbar. Bitte Berechtigung und Verbindung prüfen.</p>
        <button type="button" onClick={load} className="min-h-11 font-semibold underline">Erneut versuchen</button>
      </>}
    </div>:!id&&(!articles.length||!teams.length)?
      <p className="py-2" role="status">{!articles.length?"Keine aktiven Artikel vorhanden.":"Keine aktiven Teams vorhanden."}</p>:
    <div className="grid min-w-0 gap-3 rounded-xl bg-[var(--surface-2)] p-3 sm:grid-cols-2">
      <label className="min-w-0 sm:col-span-2">Artikel
        <select className={input} name="article" value={id} onChange={e=>{
          select(e.target.value);
          setAmount(String(initial?.article===e.target.value?initial.quantity:1));
        }}>
          <option value="">Kein Material</option>
          {id&&!current&&<option value={id}>Artikel nicht mehr verfügbar</option>}
          {stockOptions.map((a,i)=><option key={a.id} value={a.id}>{a.name} ({articles[i].free} verfügbar)</option>)}
        </select>
      </label>
      {id&&(!current||!teams.length)&&<p role="alert" className="sm:col-span-2">Bitte Artikel und Team prüfen oder «Kein Material» wählen.</p>}
      {current&&teams.length>0&&<>
        <label className="min-w-0 sm:col-span-2">Team
          <select required name="team" className={input} defaultValue={initial?.team}>
            <option value="">Team wählen</option>
            {teamOptions.map(team=><option key={team.id} value={team.id}>{team.name}</option>)}
          </select>
        </label>
        <label>Menge<input key={id} type="number" name="quantity" className={input} required min={1} max={current.free}
          value={amount} onChange={e=>setAmount(e.target.value)}/></label>
        <label>Rückgabe bis<input type="date" name="due" className={input} required min={today} defaultValue={initial?.due}/></label>
        <p aria-live="polite" className="sm:col-span-2">{current.free===0?"Kein Bestand frei. Entwurf speichern oder Artikel wechseln.":
          Number.isSafeInteger(remaining)&&Number(amount)>0&&remaining<0?
          "Es fehlen "+(-remaining)+" Stück. Menge reduzieren oder Entwurf speichern.":
          current.free+" verfügbar. Erst die Genehmigung bucht die Ausleihe."}</p>
      </>}
    </div>}
  </details>;
}
