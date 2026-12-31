"use client";
import {useId,useState} from "react";
import {CalendarRange} from "lucide-react";
import {formatBudgetPlanningMinor,parseBudgetInputToMinor} from "@/lib/finance/budget/budget-amount-presentation";
import type {ApprovedFundingYear,CrossYearFundingSelection,CrossYearFundingLoad,CrossYearFundingDraft,CrossYearFundingPreview} from "@/lib/finance/budget/cross-year-season-funding-preview";
type CrossYearRules=typeof import("@/lib/finance/budget/cross-year-season-funding-preview");
import s from "./budgetReview.module.css";
type YearOptions={kind:"ready";years:ApprovedFundingYear[]}|{kind:"unavailable";reason:"LIMIT"|"PLAN"};
type CheckResult={kind:"checked";preview:CrossYearFundingPreview}|Extract<CrossYearFundingLoad,{kind:"unavailable"}>;
type Props={locale:string;loadOptions:()=>Promise<YearOptions>;loadContexts:(selection:CrossYearFundingSelection[])=>Promise<CrossYearFundingLoad>;evaluate:(selection:CrossYearFundingSelection[],teamSeasonId:string,drafts:CrossYearFundingDraft[])=>Promise<CheckResult>};
type FormRow={lineId:string;amount:string;from:string;through:string};
const empty:FormRow={lineId:"",amount:"",from:"",through:""};
const invalid:Record<Extract<CrossYearFundingPreview,{kind:"invalid"}>["reason"],string>={SELECTION:"Zwei verschiedene freigegebene Finanzjahre und vollständige Beträge wählen.",TEAM:"Die gleiche aktive Team-Saison mit eindeutiger Organisationseinheit wählen.",CURRENCY:"Die Jahreswährungen stimmen nicht überein.",OVERLAP:"Finanz- oder Planungszeiträume überschneiden sich.",YEAR_CAP:"Betrag, Aufwandskonto, Zeitraum oder Jahresanteil eines Finanzjahres prüfen.",AMOUNT:"Gesamtbetrag prüfen."};
const unavailable:Record<Extract<CrossYearFundingLoad,{kind:"unavailable"}>["reason"],string>={SELECTION:"Zwei verschiedene Finanzjahre wählen.",BASELINE:"Freigegebene Jahresbudgetversion geändert oder nicht verfügbar. Neu laden.",YEAR:"Ein Finanzjahr ist nicht aktiv.",PLAN:"Eine Jahresplanung kann nicht verlässlich gelesen werden.",LIMIT:"Zu viele Datensätze. Keine Teilvorschau.",CURRENCY:"Die Basiswährungen stimmen nicht überein.",OVERLAP:"Die Finanzjahre dürfen sich nicht überschneiden."};
const field="mt-1 block w-full min-w-0 min-h-11 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-base";
const button="fca-button-secondary min-h-11";
export function CrossYearSeasonFundingPreview({locale,loadOptions,loadContexts,evaluate}:Props){
  const heading=useId();
  const [options,setOptions]=useState<YearOptions>();
  const [rules,setRules]=useState<CrossYearRules>();
  const [first,setFirst]=useState(""),[second,setSecond]=useState("");
  const [context,setContext]=useState<CrossYearFundingLoad>();
  const [teamId,setTeamId]=useState("");
  const [rows,setRows]=useState<Record<string,FormRow>>({});
  const [checked,setChecked]=useState<CheckResult>();
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const years=options?.kind==="ready"?options.years:[];
  const contexts=context?.kind==="ready"?context.years:undefined;
  const teams=contexts&&rules?rules.commonFundingTeamSeasons(contexts):[];
  const selection=[first,second].flatMap(id=>{const y=years.find(v=>v.yearId===id);return y?[{yearId:y.yearId,baselineId:y.baselineId}]:[]});
  const drafts:CrossYearFundingDraft[]=contexts?.map(c=>{const r=rows[c.year.yearId]??empty;return {yearId:c.year.yearId,teamSeasonId:teamId,budgetLineId:r.lineId,amountMinor:parseBudgetInputToMinor(r.amount)??-1,from:r.from,through:r.through}})??[];
  const provisional=contexts&&teamId&&rules?rules.previewCrossYearSeasonFunding(contexts,teamId,drafts):null;
  const money=(amount:number,currency:string)=>formatBudgetPlanningMinor(amount,currency,locale);
  const dateLabel=(value:string)=>new Date(value+"T00:00:00Z").toLocaleDateString(locale,{timeZone:"UTC"});
  function resetContext(){setContext(undefined);setTeamId("");setRows({});setChecked(undefined);setError("");}
  async function refresh(){
    if(busy)return;setBusy(true);resetContext();setOptions(undefined);
    try{const [next,nextRules]=await Promise.all([loadOptions(),import("@/lib/finance/budget/cross-year-season-funding-preview")]);setRules(nextRules);setOptions(next);if(next.kind==="ready"){setFirst(next.years[0]?.yearId??"");setSecond(next.years[1]?.yearId??"");}}
    catch{setError("Freigegebene Finanzjahre konnten nicht geladen werden.");}finally{setBusy(false);}
  }
  async function open(){
    if(busy||selection.length!==2||first===second)return;setBusy(true);resetContext();
    try{const next=await loadContexts(selection);setContext(next);}catch{setError("Jahresbudgets nicht verfügbar. Bitte neu laden.");}finally{setBusy(false);}
  }
  function chooseTeam(id:string){
    setTeamId(id);setChecked(undefined);
    setRows(Object.fromEntries((contexts??[]).map(c=>{const t=c.context.teams.find(t=>t.id===id);return [c.year.yearId,{...empty,from:t?.from??"",through:t?.through??""}]})));
  }
  function update(yearId:string,key:keyof FormRow,value:string){setChecked(undefined);setRows(previous=>({...previous,[yearId]:{...(previous[yearId]??empty),[key]:value}}));}
  async function check(){
    if(busy||provisional?.kind!=="valid")return;setBusy(true);setChecked(undefined);setError("");
    try{setChecked(await evaluate(selection,teamId,drafts));}catch{setError("Aktuelle Planungsprüfung nicht verfügbar. Bitte neu laden.");}finally{setBusy(false);}
  }
  return <section id="finance-cross-year-funding" tabIndex={-1} aria-labelledby={heading} className={`${s.plan} ${s.seasonFunding} scroll-mt-28`}>
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 id={heading} className="flex items-center gap-2"><CalendarRange size={19} aria-hidden/> Saisonbudget über Finanzjahre</h2><button type="button" className={button} onClick={()=>void refresh()} disabled={busy}>{options?"Finanzjahre neu laden":"Finanzjahre laden"}</button></div>
    <p className="text-sm">Eine Team-Saison über zwei explizite freigegebene Jahresbudgets planen. Nur Vorschau: keine freigegebene Saisonfinanzierung, Reservierung oder Ausgabenberechtigung.</p>
    {error&&<p role="alert">{error}</p>}
    {options?.kind==="unavailable"&&<p role="alert">Finanzjahre nicht verfügbar. Keine Teilvorschau.</p>}
    {options?.kind==="ready"&&(years.length<2?<p>Zwei aktive Finanzjahre mit freigegebenem Jahresbudget sind erforderlich.</p>:<div className="grid gap-3 sm:grid-cols-2">
      <label>Erstes Finanzjahr<select className={field} aria-label="Erstes Finanzjahr" disabled={busy} value={first} onChange={e=>{setFirst(e.target.value);resetContext()}}>{years.map(y=><option key={y.yearId} value={y.yearId}>{y.name} · {dateLabel(y.from)}–{dateLabel(y.through)}</option>)}</select></label>
      <label>Zweites Finanzjahr<select className={field} aria-label="Zweites Finanzjahr" disabled={busy} value={second} onChange={e=>{setSecond(e.target.value);resetContext()}}>{years.map(y=><option key={y.yearId} value={y.yearId}>{y.name} · {dateLabel(y.from)}–{dateLabel(y.through)}</option>)}</select></label>
      <div className="sm:col-span-2"><button type="button" className={button} disabled={busy||first===second} onClick={()=>void open()}>Jahresbudgets vergleichen</button></div>
    </div>)}
    {context?.kind==="unavailable"&&<p role="alert">{unavailable[context.reason]}</p>}
    {contexts&&(!teams.length?<p>Keine gemeinsame aktive Team-Saison mit eindeutiger Organisationseinheit in beiden Jahresbudgets.</p>:<>
      <label className="block">Gemeinsame Team-Saison<select className={field} aria-label="Gemeinsame Team-Saison" value={teamId} disabled={busy} onChange={e=>chooseTeam(e.target.value)}><option value="">Team-Saison auswählen</option>{teams.map(t=><option key={t.id} value={t.id}>{t.name} · {t.seasonName}</option>)}</select></label>
      {teamId&&<div className="grid gap-4 lg:grid-cols-2">{contexts.map(c=>{
        const team=c.context.teams.find(t=>t.id===teamId),row=rows[c.year.yearId]??empty;
        return <section key={c.year.yearId} aria-label={"Planungsanteil "+c.year.name} className="min-w-0 space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <h3 className="font-semibold">{c.year.name} · Freigegebenes Jahresbudget</h3>
          <p className="text-sm">{team?dateLabel(team.from)+"–"+dateLabel(team.through):"Zeitraum nicht verfügbar"}</p>
          <p>{team?.annualShareMinor==null?"Jahresanteil fehlt – prüfen":"Gespeicherter Jahresanteil: "+money(team.annualShareMinor,c.context.currency)}</p>
          <label className="block">Aufwandskonto<select className={field} aria-label={"Aufwandskonto "+c.year.name} value={row.lineId} disabled={busy} onChange={e=>update(c.year.yearId,"lineId",e.target.value)}><option value="">Konto auswählen</option>{c.context.lines.map(l=><option key={l.id} value={l.id}>{l.name} · {money(l.amountMinor,c.context.currency)}</option>)}</select></label>
          <label className="block">Planungsbetrag ({c.context.currency})<input className={field} aria-label={"Planungsbetrag "+c.year.name} inputMode="numeric" value={row.amount} disabled={busy} onChange={e=>update(c.year.yearId,"amount",e.target.value)}/></label>
          <div className="grid gap-2 sm:grid-cols-2"><label>Von<input className={field} aria-label={"Von "+c.year.name} type="date" min={team?.from} max={team?.through} value={row.from} disabled={busy} onChange={e=>update(c.year.yearId,"from",e.target.value)}/></label><label>Bis<input className={field} aria-label={"Bis "+c.year.name} type="date" min={team?.from} max={team?.through} value={row.through} disabled={busy} onChange={e=>update(c.year.yearId,"through",e.target.value)}/></label></div>
        </section>
      })}</div>}
      {provisional&&<div className="space-y-2">
        {provisional.kind==="invalid"?<p role="alert">{invalid[provisional.reason]}</p>:<p className="text-sm">Ungeprüfte Vorschau: {money(provisional.totalMinor,provisional.currency)}.</p>}
        <button type="button" className="fca-button-primary min-h-11" disabled={busy||provisional.kind!=="valid"} onClick={()=>void check()}>Planungsabgleich prüfen</button>
      </div>}
      {checked?.kind==="unavailable"&&<p role="alert">{unavailable[checked.reason]}</p>}
      {checked?.kind==="checked"&&(checked.preview.kind==="invalid"?<p role="alert">{invalid[checked.preview.reason]}</p>:<div role="status" className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4 space-y-2"><p className="font-semibold">Geprüfte unverbindliche Planungssumme: {money(checked.preview.totalMinor,checked.preview.currency)}</p>{checked.preview.needsAnnualShareReview&&<p>Fehlender Jahresanteil muss im Jahresbudget geprüft werden.</p>}{checked.preview.hasGap&&<p>Die geplanten Zeiträume enthalten eine Lücke.</p>}<p className="text-sm">Die beiden Jahresgrenzen wurden getrennt geprüft. Keine Speicherung oder Budgetfreigabe.</p></div>)}
    </>)}
  </section>;
}
