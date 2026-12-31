"use client";
import {useState,useTransition} from "react";
import {useRouter} from "next/navigation";
import {SwitchToggle} from "@/components/ui/SwitchToggle";
import {currencyDigits,formatQuoteAmount,parseSupplierQuote} from "./supplier-quote-policy";
import type {OrderRegister,LoadCommitments} from "./supplier-order-view";
import type {Choice,SupplierDraft} from "./supplier-draft";
import type {QuoteLine} from "./supplier-order";
export type SaveExternalOrder=(choices:Choice[],supplierId:string,commitmentId:string,reference:string,quote:QuoteLine[],confirmed:boolean)=>Promise<{ok:true;id:string}|{ok:false;message:string}>;
const input="min-h-11 w-full min-w-0 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-base";
function decimalMinor(value:string,currency:string){
  const digits=currencyDigits(currency);
  if(/^0+(?:[.,]0+)?$/.test(value.trim())&&(value.trim().split(/[.,]/)[1]?.length??0)<=digits)return 0;
  return parseSupplierQuote(value,currency).amountMinor;
}
export function SupplierOrderCapturePanel({group,choices,commitments:initial,more,loadCommitments,capture}:{more:boolean;loadCommitments:LoadCommitments;group:SupplierDraft[number];choices:Choice[];commitments:OrderRegister["commitments"];capture:SaveExternalOrder}){
  const router=useRouter();
  const [commitmentId,setCommitmentId]=useState("");
  const [reference,setReference]=useState("");
  const [amounts,setAmounts]=useState<Record<string,{net:string;tax:string}>>({});
  const [confirmed,setConfirmed]=useState(false);
  const [message,setMessage]=useState("");
  const [pending,startTransition]=useTransition();
  const [slice,setSlice]=useState<{page:number;items:OrderRegister["commitments"];more:boolean}|null>(null);
  const commitments=slice?.items??initial;
  const current=slice?.page??1;
  const next=slice?.more??more;
  function changePage(page:number){
    setConfirmed(false);setCommitmentId("");setAmounts({});setMessage("");
    startTransition(async()=>{
      try{
        const result=await loadCommitments(page);
        if(!result)throw Error();
        setSlice({page,items:result.commitments.filter(c=>c.supplierId===group.supplier.id),more:result.moreCommitments});
      }catch{setSlice({page,items:[],more:false});setMessage("Verpflichtungen nicht verfügbar. Bitte neu laden.");}
    });
  }
  const commitment=commitments.find(c=>c.id===commitmentId);
  const products=[...new Map(group.lines.map(l=>[l.article,l.title])??[]).entries()];
  let quote:QuoteLine[]|null=null,total:number|null=null;
  if(commitment){
    try{
      quote=products.map(([article])=>({article,netMinor:decimalMinor(amounts[article]?.net??"",commitment.currency),taxMinor:decimalMinor(amounts[article]?.tax??"",commitment.currency)}));
      total=quote.reduce((sum,q)=>sum+q.netMinor+q.taxMinor,0);
    }catch{quote=null;}
  }
  const valid=Boolean(commitment&&quote&&total===commitment.amountMinor&&reference.trim()===reference&&reference.length>0&&reference.length<=160);
  function submit(){
    if(!valid||!confirmed||pending||!quote||!commitment)return;
    const selected=quote;
    setMessage("");
    startTransition(async()=>{try{
      const result=await capture(choices,group.supplier.id,commitment.id,reference,selected,true);
      if(!result.ok){setMessage(result.message);setConfirmed(false);return;}
      setMessage("Externe Bestellung intern zugeordnet.");setConfirmed(false);setCommitmentId("");setAmounts({});setReference("");setSlice(null);router.refresh();
    }catch{setMessage("Bestellzuordnung nicht gespeichert. Bitte neu laden und prüfen.");setConfirmed(false);}});
  }
  return <section aria-label="Externe Bestellung erfassen" className="space-y-3 rounded-xl border border-[var(--border)] p-3">
    <h4 className="font-semibold">Bereits extern ausgelöste Bestellung zuordnen</h4>
    <p className="text-sm">Nur mit aktiver passender Finanzverpflichtung und exaktem Angebot. SCE bestellt oder bezahlt nichts.</p>
    {(current>1||next)&&<div className="flex flex-wrap items-center gap-3">
      {current>1&&<button className="fca-button-secondary min-h-11" type="button" disabled={pending} onClick={()=>changePage(current-1)}>Vorherige Verpflichtungen</button>}
      <span>Verpflichtungen · Seite {current}</span>
      {next&&<button className="fca-button-secondary min-h-11" type="button" disabled={pending} onClick={()=>changePage(current+1)}>Weitere Verpflichtungen</button>}
    </div>}
    {!commitments.length?<p role="status">{current>1||next?"Keine passende Verpflichtung auf dieser Seite.":"Keine passende freigegebene Verpflichtung verfügbar."}</p>:<>
      <label className="block">Finanzverpflichtung<select className={input+" mt-1"} value={commitmentId} disabled={pending} onChange={e=>{setCommitmentId(e.target.value);setAmounts({});setConfirmed(false)}}><option value="">Auswählen</option>{commitments.map(c=><option key={c.id} value={c.id}>{c.title} · {formatQuoteAmount(c.amountMinor,c.currency)}</option>)}</select></label>
      {commitment&&<>
        <label className="block">Externe Bestellreferenz<input className={input+" mt-1"} maxLength={160} value={reference} disabled={pending} onChange={e=>{setReference(e.target.value);setConfirmed(false)}}/></label>
        <div className="space-y-2">{products.map(([article,title])=><div key={article} className="grid gap-2 rounded-xl border border-[var(--border)] p-3 sm:grid-cols-2">
          <strong className="sm:col-span-2">{title} · {group.lines.filter(l=>l.article===article).reduce((n,l)=>n+l.quantity,0)} Stück</strong>
          {(["net","tax"] as const).map(field=><label key={field}>{field==="net"?"Netto":"Steuer"} ({commitment.currency})<input className={input+" mt-1"} aria-label={title+" "+(field==="net"?"Netto":"Steuer")} inputMode="decimal" value={amounts[article]?.[field]??""} disabled={pending} onChange={e=>{setAmounts(a=>({...a,[article]:{net:a[article]?.net??"",tax:a[article]?.tax??"",[field]:e.target.value}}));setConfirmed(false)}}/></label>)}
        </div>)}</div>
        <p role="status">Angebot {total===null?"–":formatQuoteAmount(total,commitment.currency)} · Verpflichtung {formatQuoteAmount(commitment.amountMinor,commitment.currency)}{total!==null&&total!==commitment.amountMinor?" · Beträge stimmen nicht überein.":""}</p>
        <SwitchToggle id={"order-confirm-"+group.supplier.id} label="Bereits extern ausgelöste Bestellung und Angebot geprüft" checked={confirmed} disabled={pending||!valid} onChange={setConfirmed}/>
        <button type="button" className="fca-button-primary min-h-11" disabled={!valid||!confirmed||pending} onClick={submit}>Externe Bestellung zuordnen</button>
      </>}
    </>}
    {message&&<p role="status">{message}</p>}
  </section>;
}
