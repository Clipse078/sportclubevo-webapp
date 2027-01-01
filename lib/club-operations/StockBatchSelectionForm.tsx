"use client";

import type { Dispatch, SetStateAction, RefObject, RefCallback } from "react";
import {formatIsoDateKeyToDisplay,parseDisplayDateInput} from "@/lib/sce/activity-datetime/sce-activity-datetime";
import {OperationForm,type OperationAction} from "./OperationForm";
import {BATCH_LIMIT,type BatchChoice,type BatchRow} from "./inventory-batch";

export type Selection={key:number;article:BatchChoice;quantity:string;action:BatchRow["action"];returnDue:string;allocation?:string};
const field="mt-1 block min-h-11 w-full min-w-0 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-base";
const button="fca-button-secondary min-h-11";

/** Mounted only after an authorised stock result is explicitly selected. */
export function StockBatchSelectionForm({issue,handover,kind,destination,today,holder,teamSeasonId,custodian,selected,setSelected,
  dueText,setDueText,pending,save,setSaving,nextKey,selectionSummary}:{
  issue:boolean;handover:boolean;kind:"team"|"person";destination:boolean;today:string;holder:string;
  teamSeasonId:string;custodian:string;selected:Selection[];setSelected:Dispatch<SetStateAction<Selection[]>>;
  dueText:string;setDueText:Dispatch<SetStateAction<string>>;pending:boolean;save:OperationAction;
  setSaving:(value:boolean)=>void;nextKey:RefObject<number>;selectionSummary:RefCallback<HTMLHeadingElement>;
}){
  const parsedDue=parseDisplayDateInput(dueText);
  const due=parsedDue.ok&&parsedDue.isoDateKey>=today?parsedDue.isoDateKey:"";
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
  return <OperationForm action={save} onPendingChange={setSaving} className="min-w-0 space-y-3 border-t border-[var(--border)] pt-4">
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
    </OperationForm>;
}

