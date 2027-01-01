"use client";
import { useId, useRef, useState } from "react";
import { SwitchToggle } from "@/components/ui/SwitchToggle";
import { formatBudgetPlanningMinor, parseBudgetInputToMinor } from "@/lib/finance/budget/budget-amount-presentation";
import { exactFundingSplit, summarizeFundingPlan, type FundingAssignmentInput, type FundingBalanceSnapshot } from "@/lib/finance/budget/season-funding-attribution";
import s from "./budgetReview.module.css";
import shell from "./budgetPlannerShell.module.css";

type AssignmentResult={ok:true;snapshot:FundingBalanceSnapshot}|{ok:false;error:string};
export type SeasonFundingAttributionProps={
  yearId:string;baselineId:string;locale:string;
  load:(yearId:string,baselineId:string)=>Promise<FundingBalanceSnapshot>;
  assign:(kind:"commitment"|"actual",input:FundingAssignmentInput)=>Promise<AssignmentResult>;
  onRevision:(previous:number,revision:number)=>void;
};
const unavailable={AUTHORITY:"Die Abstimmung benötigt die entsprechenden Budget-, Verpflichtungs- und Ist-Buchungsrechte.",
  PLAN:"Kein aktueller geprüfter Saisonplan.",RECONCILIATION:"Bestehende Zuordnungen, Buchungen oder frühere Budgetversionen müssen zuerst abgestimmt werden.",LIMIT:"Zu viele Datensätze für eine vollständige Abstimmung."};

export function SeasonFundingAttribution({yearId,baselineId,locale,load,assign,onRevision}:SeasonFundingAttributionProps){
  const heading=useId(),pending=useRef(false);
  const [data,setData]=useState<FundingBalanceSnapshot>();
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
  const [kind,setKind]=useState<"commitment"|"actual">("commitment");
  const [source,setSource]=useState(""),[amounts,setAmounts]=useState<Record<string,string>>({}),[confirmed,setConfirmed]=useState(false);
  const [teamFilter,setTeamFilter]=useState("");
  const ready=data?.kind==="ready"?data:null;
  const totals=ready?summarizeFundingPlan(ready.rows):null;
  const teams=ready?[...new Map(ready.rows.map(row=>[row.teamSeasonId,`${row.teamName} · ${row.seasonName}`])).entries()]:[];
  const selectedTeam=teams.some(([id])=>id===teamFilter)?teamFilter:"";
  const visibleRows=ready?.rows.filter(row=>!selectedTeam||row.teamSeasonId===selectedTeam)??[];
  const used=totals?totals.bookedMinor+totals.committedMinor:0;
  const usedPercent=totals?.approvedMinor?Math.round(100*(used/totals.approvedMinor)):0;
  const entries=kind==="commitment"?ready?.commitments??[]:ready?.actuals??[];
  const selected=entries.find(entry=>entry.id===source);
  const targets=kind==="commitment"?(ready?ready.rows.filter(row=>ready.commitments.find(entry=>entry.id===source)?.targets.includes(row.id))
    .map(row=>({id:row.id,label:row.teamName+" · "+row.seasonName+" · "+row.accountName,maximumMinor:row.attributedRemainderMinor})):[]):
    ready?.actuals.find(entry=>entry.id===source)?.targets??[];
  const allocation=targets.filter(t=>amounts[t.id]?.trim()).map(t=>({targetId:t.id,amountMinor:parseBudgetInputToMinor(amounts[t.id]??"")??-1}));
  const valid=!!selected&&exactFundingSplit(selected.amountMinor,allocation,new Map(targets.map(t=>[t.id,t.maximumMinor])));
  const money=(value:number)=>formatBudgetPlanningMinor(value,ready?.currency??null,locale);
  const reset=()=>{setSource("");setAmounts({});setConfirmed(false);};
  async function refresh(){
    if(pending.current)return;
    pending.current=true;setBusy(true);setData(undefined);setError("");setNotice("");setTeamFilter("");reset();
    try{const next=await load(yearId,baselineId);setData(next);}
    catch{setError("Abstimmung konnte nicht geladen werden. Bitte erneut versuchen.");}
    finally{pending.current=false;setBusy(false);}
  }
  async function save(){
    if(pending.current||!ready?.canAssign||!selected||!valid||!confirmed)return;
    pending.current=true;setBusy(true);setError("");setNotice("");
    try{
      const result=await assign(kind,{financeYearId:yearId,baselineId,expectedRevision:ready.revision,sourceId:selected.id,allocations:allocation});
      if(!result.ok){setError(result.error);return;}
      if(result.snapshot.kind!=="ready"||result.snapshot.revision!==ready.revision+1){setError("Abstimmung nicht bestätigt. Bitte neu laden.");return;}
      setData(result.snapshot);onRevision(ready.revision,result.snapshot.revision);reset();setNotice("Zuordnung gespeichert. Keine neue Buchung oder Zahlung erstellt.");
    }catch{setError("Abstimmung nicht bestätigt. Bitte neu laden.");}
    finally{pending.current=false;setBusy(false);}
  }
  return <section aria-labelledby={heading} className={s.fundingReview}>
    <div className={shell.teamReviewHeader}><h3 id={heading}>Verpflichtungen und gebuchte Beträge</h3>
      <button type="button" disabled={busy} onClick={()=>void refresh()}>{busy?"Lädt…":data?"Neu laden":"Abstimmung öffnen"}</button></div>
    {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
    {data?.kind==="unavailable"&&<p role="status">{unavailable[data.reason]}</p>}
    {ready&&<>
      <p>Nur explizit zugeordnete Beträge im ausgewählten Finanzjahr. Nicht abgeglichene Kosten und weitere Jahresperioden sind keine bestätigte Bestellfreigabe.</p>
      {totals?<section aria-label="Saisonbudget-Übersicht" className={s.fundingOverview}>
        <dl className={s.fundingMetrics}>
          {([["approved","Bewilligt",totals.approvedMinor],["booked","Gebucht",totals.bookedMinor],["committed","Gebunden",totals.committedMinor],["remainder","Zuordnungsrest",totals.attributedRemainderMinor]] as const).map(([key,label,value])=>
            <div key={key} className={s.fundingMetric}><dt>{label}</dt><dd data-testid={"funding-summary-"+key}>{money(value)}</dd></div>)}
        </dl>
        <div className={s.fundingUtilization}>
          <div className="flex flex-wrap justify-between gap-2"><h4 className="font-semibold">Budgetauslastung</h4><span>{money(used)} gebucht oder gebunden · {usedPercent}%</span></div>
          <div className={s.fundingMeter} role="meter" aria-label="Gebuchte und gebundene Zuteilungen" aria-valuemin={0} aria-valuemax={100} aria-valuenow={usedPercent} aria-valuetext={usedPercent+" Prozent"}>
            {totals.approvedMinor>0&&<><span className={s.fundingMeterBooked} style={{width:(100*(totals.bookedMinor/totals.approvedMinor))+"%"}}/><span className={s.fundingMeterCommitted} style={{width:(100*(totals.committedMinor/totals.approvedMinor))+"%"}}/></>}
          </div>
          <p className="text-xs text-[var(--text-2)]">Vollständige geprüfte Zuteilungen dieses Finanzjahres; Zuordnungsrest ist keine Bestellfreigabe.</p>
        </div>
      </section>:<p role="alert">Gesamtsumme nicht verlässlich berechenbar. Bitte Abstimmung prüfen.</p>}
      {teams.length>0&&<label className={s.fundingFilter}>Team und Saison <select value={selectedTeam} onChange={event=>setTeamFilter(event.target.value)} aria-label="Team und Saison für Ansicht"><option value="">Alle Team-Saisons</option>{teams.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>}
      {selectedTeam&&<p className="text-sm break-words">Ansicht: {teams.find(([id])=>id===selectedTeam)?.[1]} · {visibleRows.length} Zuteilung(en). Gesamtsummen oben bleiben unverändert.</p>}
      <div className={s.attributionTable} tabIndex={0} role="region" aria-label="Saisonbudget-Zuordnungen">
        <table className={s.attributionGrid}>
          <thead><tr>{["Team / Konto","Bewilligt","Gebucht","Gebunden","Zuordnungsrest"].map(label=><th key={label} scope="col" className="p-2">{label}</th>)}</tr></thead>
          <tbody>{visibleRows.map(row=><tr key={row.id} className="border-t border-[var(--border)]">
            <th scope="row" className="p-2 font-medium">{row.teamName}<br/><span className="text-xs text-[var(--text-2)]">{row.seasonName} · {row.accountName}</span></th>
            {[row.approvedMinor,row.bookedMinor,row.committedMinor,row.attributedRemainderMinor].map((value,index)=><td key={index} className="p-2 tabular-nums whitespace-nowrap">{money(value)}</td>)}
          </tr>)}</tbody>
        </table>
      </div>
      <div className={s.attributionCards}>{visibleRows.map(row=><article key={row.id} className={s.attributionCard}>
        <h4 className="font-medium">{row.teamName}</h4><p className="text-xs text-[var(--text-2)]">{row.seasonName} · {row.accountName}</p>
        <dl className={s.attributionDetails}>{[["Bewilligt",row.approvedMinor],["Gebucht",row.bookedMinor],["Gebunden",row.committedMinor],["Zuordnungsrest",row.attributedRemainderMinor]].map(([label,value])=><div key={String(label)}><dt className="text-xs text-[var(--text-2)]">{label}</dt><dd className="font-semibold tabular-nums">{money(Number(value))}</dd></div>)}</dl>
      </article>)}</div>
      {ready.unmatchedActualCount>0&&<p role="status" data-sce-status-tone="waiting">{ready.unmatchedActualCount} verknüpfte Ist-Buchungen noch nicht abgestimmt. Abweichungen bleiben zur Prüfung offen.</p>}
      {ready.canAssign&&<div className={s.fundingFields}>
        <label>Zuordnung<select value={kind} disabled={busy} onChange={event=>{setKind(event.target.value==="actual"?"actual":"commitment");reset();}}>
          <option value="commitment">Bestehende Verpflichtung</option><option value="actual">Bereits gebuchte Ist-Position</option>
        </select></label>
        <label>Position<select value={source} disabled={busy||!entries.length} onChange={event=>{setSource(event.target.value);setAmounts({});setConfirmed(false);}}>
          <option value="">{entries.length?"Position wählen":"Keine zuordenbare Position"}</option>
          {entries.map(entry=><option key={entry.id} value={entry.id}>{entry.title} · {money(entry.amountMinor)}</option>)}
        </select></label>
      </div>}
      {ready.canAssign&&selected&&<>
        <p className="break-words"><strong>{selected.title}</strong> · Vollständig zuordnen: <b>{money(selected.amountMinor)}</b></p>
        <div className={s.fundingFields}>{targets.map(target=><label key={target.id}>{target.label} · max. {money(target.maximumMinor)}
          <input inputMode="decimal" value={amounts[target.id]??""} disabled={busy||target.maximumMinor<=0} placeholder="0"
            onChange={event=>{setAmounts({...amounts,[target.id]:event.target.value});setConfirmed(false);}}/></label>)}</div>
        {!valid&&<p role="status">Die gesamte Position ohne Überschreitung zuordnen. Preis- oder Betragsabweichungen zuerst klären.</p>}
        <SwitchToggle id={heading+"-confirm"} label="Zuordnung geprüft" checked={confirmed} disabled={!valid||busy} onChange={setConfirmed}
          description="Die Zuordnung ändert weder die bestehende Buchung noch die Freigabe der Verpflichtung."/>
        <button type="button" className={s.commit} disabled={busy||!valid||!confirmed} onClick={()=>void save()}>Zuordnung speichern</button>
      </>}
    </>}
  </section>;
}
