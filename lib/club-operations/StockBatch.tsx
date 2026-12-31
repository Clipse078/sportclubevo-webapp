"use client";

import {useCallback,useId,useRef,useState,useTransition} from "react";
import {formatIsoDateKeyToDisplay,parseDisplayDateInput} from "@/lib/sce/activity-datetime/sce-activity-datetime";
import {PersonPicker} from "./PersonPicker";
import {OperationForm,type OperationAction} from "./OperationForm";
import {BATCH_LIMIT,type BatchChoice,type BatchRow,type BatchSearch} from "./inventory-batch";

type Mode="issue"|"return"|"handover";
type Team={id:string;name:string;isActive:boolean};
type Selection={key:number;article:BatchChoice;quantity:string;action:BatchRow["action"];returnDue:string;allocation?:string};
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
  const parsedDue=parseDisplayDateInput(dueText);
  const due=parsedDue.ok&&parsedDue.isoDateKey>=today?parsedDue.isoDateKey:"";
  const [result,setResult]=useState<BatchSearch|null>(null);
  const [catalogOpen,setCatalogOpen]=useState(true);
  const catalogId=useId();
  const selectionSummary=useRef<HTMLHeadingElement>(null);
  const [selected,setSelected]=useState<Selection[]>([]);
  const [pending,start]=useTransition();
  const sequence=useRef(0);
  const nextKey=useRef(0);
  const changeHolder=(id:string)=>{
    ++sequence.current;setHolder(id);setResult(null);setSelected([]);setTerm("");setCatalogOpen(true);setTeamSeasonId("");setCustodian("");
  };
  function search(){
    const seq=++sequence.current;
    start(async()=>{
      try{const next=await load(holder,issue,term);if(sequence.current===seq){setResult(next);setCatalogOpen(true);if(next.ok&&destination&&teamSeasonId&&!next.seasons?.some(s=>s.id===teamSeasonId)){setTeamSeasonId("");setCustodian("");}}}
      catch{if(sequence.current===seq)setResult({ok:false})}
    });
  }
  const limit=(row:Selection)=>row.allocation?row.article.allocations?.find(a=>a.id===row.allocation)?.quantity??0:row.returnDue?row.article.dates.find(([d])=>(d||"undated")===row.returnDue)?.[1]??0:row.article.legacyQuantity??row.article.quantity;
  const lotKey=(row:Selection)=>JSON.stringify([row.article.id,row.allocation??"",row.returnDue]);
  const distinct=new Set(selected.map(row=>JSON.stringify([row.article.id,row.action,row.returnDue,row.allocation??""])));
  const totals=new Map<string,number>();
  const dueTotals=new Map<string,number>();
  const legacyTotals=new Map<string,number>();
  for(const row of selected){
    const id=row.article.id;totals.set(id,(totals.get(id)??0)+Number(row.quantity));
    if(!row.allocation)legacyTotals.set(id,(legacyTotals.get(id)??0)+Number(row.quantity));
    if(row.returnDue){const key=lotKey(row);dueTotals.set(key,(dueTotals.get(key)??0)+Number(row.quantity))}
  }
  const valid=selected.length>0&&distinct.size===selected.length&&selected.every(row=>/^\d{1,7}$/.test(row.quantity)&&Number(row.quantity)>0&&Number(row.quantity)<=limit(row)
    &&(totals.get(row.article.id)??0)<=row.article.quantity&&(!row.article.allocations?.length||(legacyTotals.get(row.article.id)??0)<=(row.article.legacyQuantity??0))&&(!handover||Boolean(row.returnDue))&&(!row.returnDue||(dueTotals.get(lotKey(row))??0)<=limit(row)));
  const quantityTotal=selected.reduce((sum,row)=>sum+(Number.isSafeInteger(Number(row.quantity))&&Number(row.quantity)>0?Number(row.quantity):0),0);
  const conditionTotals=selected.reduce((counts,row)=>{
    const n=Number(row.quantity);
    if(Number.isSafeInteger(n)&&n>0)counts[row.action]+=n;
    return counts;
  },{issue:0,return:0,broken:0,missing:0,handover:0});
  const reason=handover||selected.some(row=>row.action==="broken"||row.action==="missing");
  const update=(key:number,patch:Partial<Selection>)=>setSelected(rows=>rows.map(row=>row.key===key?{...row,...patch}:row));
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
    </label>:people?<PersonPicker lookup={personLookup} onChoice={changeHolder}/>:<p role="status">Keine berechtigten Teams verfügbar.</p>}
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
      <PersonPicker key={holder} staff lookup={custodianLookup} onChoice={setCustodian}/></>}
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
            onClick={()=>{const key=++nextKey.current;setSelected(rows=>rows.some(row=>row.article.id===article.id)?rows.filter(row=>row.article.id!==article.id):
              rows.length>=BATCH_LIMIT?rows:[...rows,{key,article,quantity:"1",action:issue?"issue":handover?"handover":"return",returnDue:""}])}}>
            <span className="min-w-0">{article.name}<span className="block text-xs text-[color:var(--text-2)]">{article.quantity} {issue?"frei":"ausgeliehen"}</span></span>
            <span className="shrink-0 font-semibold">{chosen?"Entfernen":"+ Hinzufügen"}</span>
          </button></li>;
        })}
      </ul>
      {selected.length>0&&<button type="button" className={button+" w-full"} onClick={()=>{setCatalogOpen(false);selectionSummary.current?.focus();}}>Zur Buchung · {selected.length} Bewegungen</button>}
      </div>
    </div>}
    </fieldset>
    {selected.length>0&&<OperationForm action={save} onPendingChange={setSaving} className="min-w-0 space-y-3 border-t border-[var(--border)] pt-4">
      <h3 className="font-semibold" ref={selectionSummary} tabIndex={-1} role="status">{totals.size} Artikel · {selected.length} Bewegungen · {quantityTotal} Stück</h3>
      {!issue&&!handover&&valid&&<dl aria-label="Rücknahmeübersicht" className="grid grid-cols-3 gap-2 rounded-xl bg-[var(--surface-2)] p-2">
        {([["Intakt",conditionTotals.return],["Defekt",conditionTotals.broken],["Fehlt",conditionTotals.missing]] as const).map(([label,value])=><div key={label} className="min-w-0 text-center"><dt className="text-xs">{label}</dt><dd className="font-semibold tabular-nums">{value} Stk.</dd></div>)}
      </dl>}
      <input type="hidden" name="holder" value={holder}/>
      <input type="hidden" name="rows" value={JSON.stringify(selected.map(row=>({
        id:row.article.id,revision:row.article.revision,quantity:Number(row.quantity),action:row.action,returnDue:row.returnDue,...(row.allocation?{allocation:row.allocation}:{})
      })))}/>
      {destination&&<><input type="hidden" name="teamSeasonId" value={teamSeasonId}/><input type="hidden" name="custodian" value={custodian}/></>}
      {selected.map(row=><fieldset key={row.key} className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-end gap-2 rounded-xl border border-[var(--border)] p-2">
        <legend className="max-w-full px-1 font-medium [overflow-wrap:anywhere]">{row.article.name}</legend>
        {!issue&&!handover&&<label className="col-span-2">Bewegung<select className={field} value={row.action}
          onChange={e=>update(row.key,{action:e.target.value as BatchRow["action"]})}>
          <option value="return">Intakt zurück</option><option value="broken">Defekt zurück</option><option value="missing">Fehlt / Verlust</option>
        </select></label>}
        {!issue&&(row.article.dates.length>0||Boolean(row.article.allocations?.length))&&<label className="col-span-2">Ausleihe<select className={field} value={row.allocation?"allocation:"+row.allocation:row.returnDue}
          onChange={ev=>{const val=ev.target.value;const a=row.article.allocations?.find(x=>"allocation:"+x.id===val);update(row.key,a?{allocation:a.id,returnDue:a.due||"undated"}:{allocation:undefined,returnDue:val})}}>
          <option value="">{handover||row.article.legacyQuantity===0?"Ausleihe wählen":kind==="team"?"Altbestand · Älteste zuerst":"Älteste zuerst"}</option>{row.article.dates.map(([due,n])=><option key={due} value={due||"undated"}>{kind==="team"?"Altbestand · ":""}{due?formatIsoDateKeyToDisplay(due):"Ohne Frist"} · {n} Stück</option>)}
          {row.article.allocations?.map(a=><option key={a.id} value={"allocation:"+a.id}>{a.season} · {a.custodian} · {a.due?formatIsoDateKeyToDisplay(a.due):"Ohne Frist"} · {a.quantity} Stück</option>)}
        </select></label>}
        <label>Menge<input className={field} type="number" required min={1} max={limit(row)} value={row.quantity}
          onChange={e=>update(row.key,{quantity:e.target.value})}/><span className="text-xs">Max. {limit(row)} Stück</span></label>
        <button type="button" aria-label={"Bewegung entfernen: "+row.article.name} className={button+" self-end justify-self-end text-sm"} onClick={()=>setSelected(rows=>rows.filter(r=>r.key!==row.key))}>Entfernen</button>
        {!issue&&!handover&&selected.length<BATCH_LIMIT&&<button type="button" className={button+" col-span-2 justify-self-start"} onClick={()=>{
          const key=++nextKey.current;
          setSelected(rows=>rows.length>=BATCH_LIMIT?rows:[...rows,{...row,key,quantity:"1",action:row.action==="return"?"broken":"return"}]);
        }}>Weitere Teilrücknahme</button>}
      </fieldset>)}
      {(issue||handover)?<div className="space-y-1"><label className="block">Rückgabe bis (TT.MM.JJJJ)<input className={field} type="text" inputMode="numeric" autoComplete="off" placeholder="TT.MM.JJJJ" required value={dueText} aria-invalid={Boolean(dueText&&!due)} onChange={e=>setDueText(e.target.value)} onBlur={()=>{if(parsedDue.ok)setDueText(parsedDue.display)}}/></label>{dueText&&!due&&<p role="alert" className="text-sm text-[var(--sce-danger)]">Gültiges Datum ab {formatIsoDateKeyToDisplay(today)} eingeben.</p>}</div>:null}
      <input type="hidden" name="due" value={issue||handover?due:""}/>
      <label className="block">{reason?"Grund (Pflicht)":"Vermerk (optional)"}
        <input className={field} name="movementNote" maxLength={300} required={reason}/>
      </label>
      {!valid&&<p role="status">Mengen und Fristen der ausgewählten Bewegungen prüfen. Doppelte Bewegungen mit gleicher Frist zusammenfassen.</p>}
      <p className="text-[color:var(--text-2)]">Alle Artikel werden gemeinsam gebucht. Bei einem Fehler bleibt der gesamte Bestand unverändert.</p>
      <button className="fca-button-primary min-h-11" disabled={!valid||pending||((issue||handover)&&!due)||(destination&&(!teamSeasonId||!custodian))}>{issue?"Ausgabe bestätigen":handover?"Übergabe bestätigen":"Rücknahme bestätigen"}</button>
    </OperationForm>}
  </div>;
}
