"use client";

import {lazy,Suspense,useCallback,useId,useRef,useState,useTransition} from "react";
import type {OperationAction} from "./OperationForm";
import type {Selection} from "./StockBatchSelectionForm";
import {BATCH_LIMIT,type BatchSearch} from "./inventory-batch";

const loadSelectionForm=()=>import("./StockBatchSelectionForm");
const StockBatchSelectionForm=lazy(()=>loadSelectionForm().then(module=>({default:module.StockBatchSelectionForm})));
const loadPersonPicker=()=>import("./PersonPicker");
const PersonPicker=lazy(()=>loadPersonPicker().then(module=>({default:module.PersonPicker})));
const warmSelectionForm=()=>{void loadSelectionForm().catch(()=>undefined);};
const pickerFallback=<p className="min-h-12" role="status">Personenauswahl wird geladen …</p>;

type Mode="issue"|"return"|"handover";
type Team={id:string;name:string;isActive:boolean};
const field="mt-1 block min-h-11 w-full min-w-0 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-base";
const button="fca-button-secondary min-h-11";
export function StockBatch({teams,people,today,load,lookup,save,initialTeam,lockedTeam=false,initialMode="issue",custodyPeople=people,sourceSeasonName=""}:{
  teams:Team[];people:boolean;today:string;initialTeam?:string;lockedTeam?:boolean;initialMode?:Mode;custodyPeople?:boolean;sourceSeasonName?:string;
  load:(holder:string,issue:boolean,term:string)=>Promise<BatchSearch>;
  lookup:(issue:boolean,term:string)=>Promise<{id:string;name:string}[]>;
  save:OperationAction;
}){
  const [mode,setMode]=useState<Mode>(initialMode);
  const issue=mode==="issue";
  const [saving,setSaving]=useState(false);
  // Switching mode deliberately starts a new booking, with no stale selections.
  return <section className="min-w-0 space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
    <h2 className="text-lg font-semibold">Sammelbuchung</h2>
    {sourceSeasonName&&<p role="status" className="rounded-xl bg-[var(--surface-2)] p-3 text-sm"><strong>Quellsaison: {sourceSeasonName}</strong><span className="block">Nur Ausleihen dieser Saison können zurückgenommen oder übergeben werden.</span></p>}
    <div role="group" aria-label="Buchungsart" className="flex flex-wrap gap-2">
      {!sourceSeasonName&&<button type="button" aria-pressed={issue} disabled={saving||(lockedTeam&&!teams[0]?.isActive)} className={button+(issue?" ring-2 ring-[var(--sce-primary)]":"")} onClick={()=>setMode("issue")}>Ausgabe</button>}
      <button type="button" aria-pressed={mode==="return"} disabled={saving} className={button+(mode==="return"?" ring-2 ring-[var(--sce-primary)]":"")} onClick={()=>setMode("return")}>Rücknahme / Abgleich</button>
      {custodyPeople&&teams.some(t=>t.isActive)&&(!lockedTeam||teams[0]?.isActive)&&<button type="button" aria-pressed={mode==="handover"} disabled={saving} className={button+(mode==="handover"?" ring-2 ring-[var(--sce-primary)]":"")} onClick={()=>setMode("handover")}>Übergabe / Saisonwechsel</button>}
    </div>
    <BatchEditor key={mode} {...{mode,issue,teams,people,custodyPeople,today,load,lookup,save,initialTeam,lockedTeam,saving,setSaving}}/>
  </section>;
}
function BatchEditor({mode,issue,teams,people,custodyPeople,today,load,lookup,save,initialTeam,lockedTeam,saving,setSaving}:Parameters<typeof StockBatch>[0]&{mode:Mode;issue:boolean;saving:boolean;setSaving:(value:boolean)=>void}){
  const handover=mode==="handover";
  const [kind,setKind]=useState<"team"|"person">(teams.length?"team":"person");
  const destination=kind==="team"&&(issue||handover);
  const [teamSeasonId,setTeamSeasonId]=useState("");
  const [custodian,setCustodian]=useState("");
  const custodianLookup=useCallback((term:string)=>lookup(true,term),[lookup]);
  const [holder,setHolder]=useState(teams.some(team=>team.id===initialTeam&&(!(issue||handover)||team.isActive))?"team:"+initialTeam:"");
  const personLookup=useCallback((term:string)=>lookup(issue,term),[lookup,issue]);
  const [term,setTerm]=useState("");
  const [dueText,setDueText]=useState("");
  const [result,setResult]=useState<BatchSearch|null>(null);
  const [catalogOpen,setCatalogOpen]=useState(true);
  const catalogId=useId();
  const selectionSummary=useRef<HTMLHeadingElement>(null);
  const focusRequested=useRef(false);
  const registerSelectionSummary=useCallback((node:HTMLHeadingElement|null)=>{
    selectionSummary.current=node;
    if(node&&focusRequested.current){focusRequested.current=false;node.focus();}
  },[]);
  const [selected,setSelected]=useState<Selection[]>([]);
  const [pending,start]=useTransition();
  const sequence=useRef(0);
  const nextKey=useRef(0);
  const changeHolder=(id:string)=>{
    ++sequence.current;focusRequested.current=false;setHolder(id);setResult(null);setSelected([]);setTerm("");setCatalogOpen(true);setTeamSeasonId("");setCustodian("");
  };
  function search(){
    const seq=++sequence.current;
    // Load only code needed for the requested destination. Do not compete
    // with the article preview by loading the detailed booking form yet.
    if(destination&&custodyPeople)void loadPersonPicker().catch(()=>undefined);
    start(async()=>{
      try{const next=await load(holder,issue,term);if(sequence.current===seq){setResult(next);setCatalogOpen(true);if(next.ok&&destination&&teamSeasonId&&!next.seasons?.some(s=>s.id===teamSeasonId)){setTeamSeasonId("");setCustodian("");}}}
      catch{if(sequence.current===seq)setResult({ok:false})}
    });
  }
  return <div className="space-y-3">
    <fieldset disabled={saving} className="contents">
    {!handover&&!lockedTeam&&people&&teams.length>0&&<label className="block">Empfängerart
      <select className={field} value={kind} onChange={e=>{setKind(e.target.value as typeof kind);changeHolder("")}}>
        <option value="team">Team</option><option value="person">Person</option>
      </select>
    </label>}
    {kind==="team"?<label className="block">Team
      <select className={field} value={holder} disabled={lockedTeam} onChange={e=>changeHolder(e.target.value)}>
        <option value="">Team wählen</option>
        {teams.filter(team=>!(issue||handover)||team.isActive).map(team=><option key={team.id} value={"team:"+team.id}>{team.name}{!team.isActive?" · inaktiv":""}</option>)}
      </select>
    </label>:people?<Suspense fallback={pickerFallback}><PersonPicker lookup={personLookup} onChoice={changeHolder}/></Suspense>:<p role="status">Keine berechtigten Teams verfügbar.</p>}
    <div className={lockedTeam?"grid gap-2":"grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end"}>
      <label>Artikel suchen<input type="search" className={field} maxLength={100} value={term} onChange={e=>setTerm(e.target.value)}
        onKeyDown={e=>{if(e.key==="Enter"&&holder&&!pending){e.preventDefault();search()}}}/></label>
      <button type="button" className={button} disabled={!holder||pending} onClick={search}>{issue?"Verfügbaren Bestand laden":"Ausleihen laden"}</button>
    </div>
    {pending&&<p role="status">Bestand wird geladen …</p>}
    {result&&!result.ok&&<p role="alert">Bestand nicht verfügbar. Bitte Berechtigung und Verbindung prüfen.</p>}
    {result?.ok&&destination&&<div className="space-y-2 rounded-xl border border-[var(--border)] p-3">
      <h3 className="font-semibold">{handover?"Neue Verantwortung":"Saison und Verantwortung"}</h3>
      {!custodyPeople||!result.seasons?.length?<p role="status">Keine berechtigte aktive Teamsaison verfügbar. Eine Ausgabe oder Übergabe benötigt eine aktive Saison und Personenberechtigung.</p>:<>
      <label>Saison<select className={field} value={teamSeasonId} onChange={ev=>setTeamSeasonId(ev.target.value)}><option value="">Saison wählen</option>{result.seasons.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <Suspense fallback={pickerFallback}><PersonPicker key={holder} staff lookup={custodianLookup} onChoice={setCustodian}/></Suspense></>}
    </div>}
    {result?.ok&&<div className="space-y-2">
      <button type="button" className={button+" flex w-full items-center justify-between"} aria-expanded={catalogOpen} aria-controls={catalogId} onClick={()=>setCatalogOpen(open=>!open)}><span>Artikelauswahl · {result.articles.length}</span><span aria-hidden>{catalogOpen?"−":"+"}</span></button>
      <div id={catalogId} hidden={!catalogOpen} className="space-y-2">
      <p role="status">{result.articles.length} Artikel{result.more?" (erste 100 · Suche verfeinern)":""}. Maximal {BATCH_LIMIT} Bewegungen pro Buchung.</p>
      {!result.articles.length&&<p>Keine passenden Artikel.</p>}
      <ul className="max-h-80 divide-y divide-[var(--border)] overflow-y-auto rounded-xl border border-[var(--border)]">
        {result.articles.map(article=>{
          const chosen=selected.some(row=>row.article.id===article.id);
          return <li key={article.id}><button type="button" aria-pressed={chosen} disabled={!chosen&&selected.length>=BATCH_LIMIT}
            className="flex min-h-11 w-full items-center justify-between gap-3 px-3 py-2 text-left [overflow-wrap:anywhere] hover:bg-[var(--surface-2)]"
            onPointerEnter={warmSelectionForm} onFocus={warmSelectionForm}
            onClick={()=>{warmSelectionForm();const key=++nextKey.current;setSelected(rows=>rows.some(row=>row.article.id===article.id)?rows.filter(row=>row.article.id!==article.id):
              rows.length>=BATCH_LIMIT?rows:[...rows,{key,article,quantity:"1",action:issue?"issue":handover?"handover":"return",returnDue:""}])}}>
            <span className="min-w-0">{article.name}<span className="block text-xs text-[color:var(--text-2)]">{article.quantity} {issue?"frei":"ausgeliehen"}</span></span>
            <span className="shrink-0 font-semibold">{chosen?"Entfernen":"+ Hinzufügen"}</span>
          </button></li>;
        })}
      </ul>
      {selected.length>0&&<button type="button" className={button+" w-full"} onClick={()=>{setCatalogOpen(false);if(selectionSummary.current)selectionSummary.current.focus();else focusRequested.current=true;}}>Zur Buchung · {selected.length} Bewegungen</button>}
      </div>
    </div>}
    </fieldset>
    {selected.length>0&&<Suspense fallback={<p role="status">Buchung wird vorbereitet …</p>}>
      <StockBatchSelectionForm {...{issue,handover,kind,destination,today,holder,teamSeasonId,custodian,selected,setSelected,
        dueText,setDueText,pending,save,setSaving,nextKey}} selectionSummary={registerSelectionSummary}/>
    </Suspense>}
  </div>;
}
