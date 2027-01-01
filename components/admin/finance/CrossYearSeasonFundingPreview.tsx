"use client";

import { useId, useRef, useState } from "react";
import { CalendarRange } from "lucide-react";
import { useFundingEditorProximity } from "./useFundingEditorProximity";
import type { ApprovedFundingYear, CrossYearFundingSelection, CrossYearFundingLoad, CrossYearFundingDraft, CrossYearFundingPreview } from "@/lib/finance/budget/cross-year-season-funding-preview";
import s from "./budgetPlannerShell.module.css";

export type CrossYearRules = typeof import("@/lib/finance/budget/cross-year-season-funding-preview");
export type YearOptions={kind:"ready";years:ApprovedFundingYear[]}|{kind:"unavailable";reason:"LIMIT"|"PLAN"};
export type CheckResult={kind:"checked";preview:CrossYearFundingPreview}|Extract<CrossYearFundingLoad,{kind:"unavailable"}>;
export type CrossYearSeasonFundingPreviewProps={locale:string;loadOptions:()=>Promise<YearOptions>;loadContexts:(selection:CrossYearFundingSelection[])=>Promise<CrossYearFundingLoad>;evaluate:(selection:CrossYearFundingSelection[],teamSeasonId:string,drafts:CrossYearFundingDraft[])=>Promise<CheckResult>};

type CrossYearFields = typeof import("./CrossYearSeasonFundingFields")["CrossYearSeasonFundingFields"];
const loadFields = () => import("./CrossYearSeasonFundingFields");
const loadRules = () => import("@/lib/finance/budget/cross-year-season-funding-preview");
export function warmCrossYearFundingEditor(){void Promise.all([loadFields(),loadRules()]).catch(()=>{});}
const button = "fca-button-secondary min-h-11";

export function CrossYearSeasonFundingPreview({locale,loadOptions,loadContexts,evaluate}:CrossYearSeasonFundingPreviewProps){
  const heading=useId();
  const section=useRef<HTMLElement>(null);
  useFundingEditorProximity(section,true,warmCrossYearFundingEditor);
  const [options,setOptions]=useState<YearOptions>();
  const [rules,setRules]=useState<CrossYearRules>();
  const [Fields,setFields]=useState<CrossYearFields>();
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const pending=useRef(false);

  async function refresh(){
    if(busy||pending.current)return;
    pending.current=true;setBusy(true);setError("");setOptions(undefined);
    try{
      const [next,nextRules,module]=await Promise.all([loadOptions(),loadRules(),loadFields()]);
      setRules(nextRules);setFields(()=>module.CrossYearSeasonFundingFields);setOptions(next);
    }catch{setError("Freigegebene Finanzjahre konnten nicht geladen werden.");}
    finally{pending.current=false;setBusy(false);}
  }
  return <section data-finance-budget-planner data-finance-season-funding id="finance-cross-year-funding" tabIndex={-1} ref={section} aria-labelledby={heading} className={`${s.plan} ${s.seasonFunding} scroll-mt-28`}>
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 id={heading} className="flex items-center gap-2"><CalendarRange size={19} aria-hidden/> Saisonbudget über Finanzjahre</h2><button type="button" className={button} onFocus={warmCrossYearFundingEditor} onPointerEnter={warmCrossYearFundingEditor} onClick={()=>void refresh()} disabled={busy}>{options?"Finanzjahre neu laden":"Finanzjahre laden"}</button></div>
    <p className="text-sm">Eine Team-Saison über zwei explizite freigegebene Jahresbudgets planen. Nur Vorschau: keine freigegebene Saisonfinanzierung, Reservierung oder Ausgabenberechtigung.</p>
    {error&&<p role="alert">{error}</p>}
    {options?.kind==="unavailable"&&<p role="alert">Finanzjahre nicht verfügbar. Keine Teilvorschau.</p>}
    {options?.kind==="ready"&&rules&&Fields&&<Fields years={options.years} rules={rules} locale={locale} loadContexts={loadContexts} evaluate={evaluate} busy={busy} setBusy={setBusy} setError={setError}/>}
  </section>;
}
