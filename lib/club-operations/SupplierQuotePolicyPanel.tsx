"use client";
import {useState,useTransition} from "react";
import {formatQuoteAmount,type SupplierQuoteResult} from "./supplier-quote-policy";
const field="min-h-11 w-full min-w-0 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-base";
export function SupplierQuotePolicyPanel({supplier,assess}:{supplier:string;assess:(gross:string,currency:string)=>Promise<SupplierQuoteResult>}){
  const [gross,setGross]=useState(""),[currency,setCurrency]=useState(""),[result,setResult]=useState<SupplierQuoteResult|null>(null);
  const [pending,start]=useTransition();
  function submit(){
    if(pending||!gross.trim()||!currency.trim())return;
    setResult(null);start(async()=>{try{setResult(await assess(gross,currency))}catch{setResult({ok:false,message:"Richtlinienprüfung nicht verfügbar."})}});
  }
  const value=result?.ok?result.assessment:null;
  const label=value?({
    POLICY_DISABLED:"Tenant-Richtlinie deaktiviert",
    NOT_REQUIRED_BELOW_THRESHOLD:"Unter der Freigabegrenze",
    REQUIRED_AT_OR_ABOVE_THRESHOLD:"Unabhängige Freigabe einplanen",
    REQUIRED_CURRENCY_MISMATCH:"Währungsabweichung – unabhängige Freigabe einplanen",
    DRAFT_PREVIEW:"Richtlinie prüfen"
  }[value.explanationKind]):"";
  return <section aria-label={"Angebotsprüfung "+supplier} className="space-y-3 border-t border-[var(--border)] pt-3 min-w-0">
    <h4 className="font-semibold">Angebot und Freigabegrenze</h4>
    <p className="text-sm">Brutto-Angebot dieses Lieferanten mit der aktuellen Finanzrichtlinie vergleichen. Keine Freigabe oder Verpflichtung.</p>
    <form className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_7rem_auto] sm:items-end" onSubmit={e=>{e.preventDefault();submit()}}>
      <label className="min-w-0">Bruttobetrag<input className={field} aria-label={"Bruttobetrag "+supplier} value={gross} maxLength={18} inputMode="decimal" required disabled={pending} onChange={e=>{setGross(e.target.value);setResult(null)}}/></label>
      <label className="min-w-0">Währung<input className={field} aria-label={"Währung "+supplier} value={currency} maxLength={3} required placeholder="CHF" autoCapitalize="characters" disabled={pending} onChange={e=>{setCurrency(e.target.value.toUpperCase());setResult(null)}}/></label>
      <button className="fca-button-secondary min-h-11" disabled={pending||!gross.trim()||!currency.trim()}>{pending?"Wird geprüft …":"Freigabegrenze prüfen"}</button>
    </form>
    {result&&!result.ok&&<p role="alert">{result.message}</p>}
    {value&&<div role="status" className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3 space-y-1" data-sce-status-tone={value.approvalRequired?"waiting":undefined}>
      <strong>{label}</strong>
      <p className="text-sm">{formatQuoteAmount(value.quote.amountMinor,value.quote.currency)} · {value.policy.persisted?"Gespeicherte Richtlinie":"Standardrichtlinie"}: {value.policy.enabled?formatQuoteAmount(value.policy.thresholdAmountMinor,value.policy.thresholdCurrency):"deaktiviert"}</p>
      <p className="text-sm">Unverbindliche Momentaufnahme. Verbindliche Verpflichtungen werden separat geprüft; keine Aufteilung zur Umgehung von Freigaben.</p>
    </div>}
  </section>;
}
