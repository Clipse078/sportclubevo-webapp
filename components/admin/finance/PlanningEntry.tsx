"use client";
import {useState,useTransition} from "react";
import {useRouter} from "next/navigation";
import {createAnnualBudgetAction,saveBudgetLineAction,startWorkingRevisionAction} from "@/app/(admin)/dashboard/finance/budget/actions";
import {createForecastAction,saveForecastLineAction} from "@/app/(admin)/dashboard/finance/forecast/actions";
import {createActualEntryAction,updateActualEntryAction,deleteActualEntryAction} from "@/app/(admin)/dashboard/finance/actuals/actions";
import s from "./planning.module.css";

type Entry={id:string;date:string;amount:number;description:string;manual:boolean};
type Plan={all:Record<string,number|null>;version:string|null;locked:boolean;lines:Record<string,number|null>};
export type Editors={budget:Plan|null;forecast:Plan|null;actual:Record<string,Entry[]>|null};
export type Edit={id:string;name:string;column:number};
export function PlanningEntry({edit,editors,close,year,currency,divisor,de,label}:{edit:Edit;editors:Editors;close:()=>void;year:string;currency:string;divisor:number;de:boolean;label:string}){
 const router=useRouter();
 const [pending,start]=useTransition();
 const [error,fail]=useState("");
 const [selected,select]=useState<Entry|null>(null);
 const {id,column,name}=edit;
 const actual=column===1;
 const plan=column===0?editors.budget:editors.forecast;
 const original=plan?.lines[id]??null;
 const prior=actual?selected?.amount:original;
 const entries=editors.actual?.[id]??[];
 const tr=(a:string,b:string)=>de?a:b;
 const digits=Math.log10(divisor);
 const display=(value:number)=>(value/divisor).toFixed(digits);
 function run(fn:()=>Promise<{ok:true}|{ok:false;error:string}>){
   if(pending)return;
   fail("");
   start(async()=>{try{
    const result=await fn();
    if(!result.ok){fail(result.error);return}
    router.refresh();close();
   }catch{fail(tr("Speicherstatus unklar. Bitte neu laden.","Save status unknown. Reload before retrying."))}});
 }
 function saveLine(amountMinor:number|null){
   if(!plan?.version||plan.locked)return;
   const version=plan.version;
   const input={financialAccountId:id,amountMinor,expectedMinor:original??undefined};
   run(()=>column===0?saveBudgetLineAction({...input,budgetVersionId:version}):saveForecastLineAction({...input,forecastVersionId:version}));
 }
 const cancel=<button type="button" onClick={close}>{tr("Abbrechen","Cancel")}</button>;
 return <fieldset className={s.editor} disabled={pending}>
   <legend>{name} · {label}</legend>
   {actual&&entries.map(entry=><div key={entry.id} className={s.entry}>
    <span>{entry.date} · {entry.description}</span><strong>{display(entry.amount)} {currency}</strong>
    {entry.manual&&<button type="button" onClick={()=>{select(entry);fail("")}}>{tr("Bearbeiten","Edit")}</button>}
   </div>)}
   {!actual&&(!plan?.version||plan.locked)?<div className={s.entry}>
    <button type="button" data-primary onClick={()=>run(()=>column===2?createForecastAction({financeYearId:year,mode:"EMPTY"}):plan?.locked?startWorkingRevisionAction(year):createAnnualBudgetAction({targetFinanceYearId:year,mode:"EMPTY"}))}>
     {column===2?tr("Leere Prognose erstellen","Create empty forecast"):plan?.locked?tr("Budgetrevision starten","Start budget revision"):tr("Leeres Budget erstellen","Create empty budget")}
    </button>{cancel}</div>:
    <form className={s.entry} key={selected?.id??"new"} onSubmit={event=>{
     event.preventDefault();
     const fields=new FormData(event.currentTarget);
     const raw=String(fields.get("amount")).trim().replace(",",".");
     const [units,fraction=""]=raw.split(".");
     const amountMinor=Number(units)*divisor+Number(fraction.padEnd(digits,"0"));
     if(!/^\d+(?:\.\d+)?$/.test(raw)||fraction.length>digits||!Number.isSafeInteger(amountMinor))return fail(tr("Betrag prüfen","Check amount"));
     if(!actual)return saveLine(amountMinor);
     const args={effectiveDate:String(fields.get("date")),amountMinor,description:String(fields.get("note")).trim()||null};
     run(()=>selected?updateActualEntryAction({...args,entryId:selected.id}):createActualEntryAction({...args,currency,financialAccountId:id,financeYearId:year}));
    }}>
    {actual&&<><label>{tr("Datum","Date")}<input type="date" required name="date" defaultValue={selected?.date}/></label>
    <label>{tr("Beschreibung","Description")}<input name="note" defaultValue={selected?.description}/></label></>}
    <label>{label} · {currency}<input inputMode="decimal" name="amount" required defaultValue={prior==null?"":display(prior)} placeholder="0"/></label>
    <button data-primary type="submit">{actual&&!selected?tr("Buchung hinzufügen","Add entry"):tr("Speichern","Save")}</button>
    {cancel}
    {prior!=null&&<button type="button" data-remove onClick={()=>{
      if(!window.confirm(name+" · "+label+" · "+display(prior)+" "+currency+(selected?" · "+selected.date:"")+tr(" löschen?"," delete?")))return;
      if(actual&&selected?.manual)run(()=>deleteActualEntryAction(selected.id));else if(!actual)saveLine(null)
    }}>{tr("Löschen","Delete")}</button>}
   </form>}
   {error&&<p role="alert">{error}</p>}
 </fieldset>
}