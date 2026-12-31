"use client";

import { SwitchThumb } from "@/components/ui/SwitchToggle";
import type { TrackingMode } from "./inventory-tracking";
import { reviewerLabels } from "../reviewer-labels";
import {PersonPicker} from "./PersonPicker";
import {useEffect,useId,useMemo,useRef,useState,useTransition} from "react";

type Option={id:string;name:string};
type Prefill={article:string;team:string;quantity:number;due:string;teamSeasonId?:string;custodian?:Option};
const input="mt-1 block min-h-11 w-full min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-base";

type Options={articles:(Option&{free:number;trackingMode?:TrackingMode})[];teams:Option[]};

export function MaterialFields({articles:stored,teams:groups,today,initial,loadAction,loadSeasons,lookupCustodians}:Options&{
  loadAction?:()=>Promise<Options|null>;
  today:string;
  initial?:Prefill;
  loadSeasons:(team:string)=>Promise<Option[]>;
  lookupCustodians:(term:string)=>Promise<Option[]>;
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
  const [team,setTeam]=useState(initial?.team??"");
  const [id,select]=useState(initial?.article??"");
  const [amount,setAmount]=useState(String(initial?.quantity??1));
  const [reviewedKey,setReviewedKey]=useState("");
  const reviewSwitchId=useId();
  const teamOptions=useMemo(()=>reviewerLabels(teams,"Team"),[teams]);
  const stockOptions=useMemo(()=>reviewerLabels(articles,"Artikel"),[articles]);
  const current=articles.find(a=>a.id===id);
  const remaining=(current?.free??0)-Number(amount);
  const serialInvalid=current?.trackingMode==="serialized"&&Number(amount)!==1;
  const missing=current&&!serialInvalid&&Number.isSafeInteger(remaining)&&remaining<0&&Number(amount)<=9999999?-remaining:0;
  const reviewKey=JSON.stringify([id,team,amount,current?.free]);
  const reviewed=missing>0&&reviewedKey===reviewKey;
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
          setReviewedKey("");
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
          <select required name="team" className={input} value={team} onChange={e=>{setTeam(e.target.value);setReviewedKey("");}}>
            <option value="">Team wählen</option>
            {teamOptions.map(team=><option key={team.id} value={team.id}>{team.name}</option>)}
          </select>
        </label>
        {team&&<CustodyFields key={team} team={team} initial={team===initial?.team?initial:undefined} loadSeasons={loadSeasons} lookupCustodians={lookupCustodians}/>}
        <label>Menge<input key={id} type="number" name="quantity" className={input} required min={1} max={current.trackingMode==="serialized"?(reviewed?1:Math.min(1,current.free)):(reviewed?9999999:current.free)}
          value={amount} onChange={e=>{setAmount(e.target.value);setReviewedKey("");}}/></label>
        <label>Rückgabe bis<input type="date" name="due" className={input} required min={today} defaultValue={initial?.due}/></label>
        <p aria-live="polite" className="sm:col-span-2">{serialInvalid?"Für einen Serienartikel genau ein Stück anfordern.":current.free===0?"Kein Bestand frei. Fehlmenge zur Prüfung einreichen oder Entwurf speichern.":
          Number.isSafeInteger(remaining)&&Number(amount)>0&&remaining<0?
          "Es fehlen "+(-remaining)+" Stück. Menge reduzieren, Fehlmenge prüfen oder Entwurf speichern.":
          current.free+" verfügbar. Erst die Genehmigung bucht die Ausleihe."}</p>
        {missing>0&&<div className="sm:col-span-2 space-y-2">
          <div className="flex min-h-11 items-center justify-between gap-3">
            <span>Fehlmenge von {missing} Stück zur Beschaffungsprüfung einreichen</span>
            <SwitchThumb id={reviewSwitchId} aria-label={`Fehlmenge von ${missing} Stück zur Beschaffungsprüfung einreichen`} checked={reviewed}
              onChange={checked=>setReviewedKey(checked?reviewKey:"")}/>
          </div>
          {reviewed&&<><input type="hidden" name="shortageReview" value="yes"/><input type="hidden" name="shortageExpected" value={missing}/></>}
          <p className="text-sm">Verfügbarer Bestand wird reserviert. Keine Bestellung oder Ausgabe ohne weitere Prüfung.</p>
        </div>}
      </>}
    </div>}
  </details>;
}


function CustodyFields({team,initial,loadSeasons,lookupCustodians}:{team:string;initial?:Prefill;loadSeasons:(team:string)=>Promise<Option[]>;lookupCustodians:(term:string)=>Promise<Option[]>}){
  const [seasons,setSeasons]=useState<Option[]|null>(null);
  const [season,setSeason]=useState(initial?.teamSeasonId??"");
  const [loading,start]=useTransition();
  const [attempt,retry]=useState(0);
  useEffect(()=>{
    let active=true;
    start(async()=>{try{const result=await loadSeasons(team);if(active){setSeasons(result);if(!result.some(s=>s.id===season))setSeason("");}}catch{if(active)setSeasons([]);}});
    return ()=>{active=false};
    // Season choices are fetched on team change or deliberate retry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[team,loadSeasons,attempt]);
  return <div className="sm:col-span-2 grid gap-3 sm:grid-cols-2">
    <label>Saison<select name="teamSeasonId" required className={input} value={season} onChange={e=>setSeason(e.target.value)}>
      <option value="">{loading||seasons===null?"Saisons werden geladen …":"Saison wählen"}</option>
      {seasons?.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
    </select></label>
    <PersonPicker lookup={lookupCustodians} initialChoice={initial?.custodian} fieldName="custodian" fieldLabel="Verantwortliche Person suchen"/>
    {seasons?.length===0&&<p role="status" className="sm:col-span-2">Keine aktive Teamsaison verfügbar. <button type="button" className="underline min-h-11" onClick={()=>retry(n=>n+1)}>Erneut versuchen</button></p>}
  </div>;
}
