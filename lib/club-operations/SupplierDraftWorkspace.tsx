"use client";
import {useState,useSyncExternalStore,useTransition} from "react";
import type {Choice,DemandLine,SupplierParty,SupplierDraft} from "./supplier-draft";
import {SupplierQuotePolicyPanel} from "./SupplierQuotePolicyPanel";
import {SupplierOrderCapturePanel,type SaveExternalOrder} from "./SupplierOrderCapturePanel";
import type {OrderRegister,LoadCommitments} from "./supplier-order-view";
import type {SupplierQuoteResult} from "./supplier-quote-policy";
type Result={ok:true;groups:SupplierDraft}|{ok:false;message:string};
const input="min-h-11 w-full min-w-0 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-base";
const key=(row:DemandLine)=>row.article+":"+row.teamSeasonId;
// Do not accept controlled input before React owns the server-rendered form.
const subscribeHydration=()=>()=>{};
const clientReady=()=>true;
const serverReady=()=>false;
export function SupplierDraftWorkspace({lines,suppliers,preview,quotePreview,orderRegister,loadCommitments,captureOrder,reviewed=false}:{lines:DemandLine[];suppliers:SupplierParty[];reviewed?:boolean;orderRegister?:OrderRegister|null;loadCommitments?:LoadCommitments;captureOrder?:SaveExternalOrder;preview:(choices:Choice[])=>Promise<Result>;quotePreview?:(choices:Choice[],supplierId:string,gross:string,currency:string)=>Promise<SupplierQuoteResult>}){
  const hydrated=useSyncExternalStore(subscribeHydration,clientReady,serverReady);
  const [query,setQuery]=useState("");const [page,setPage]=useState(0);
  const [quantities,setQuantities]=useState<Record<string,string>>({});
  const [parties,setParties]=useState<Record<string,string>>({});
  const [result,setResult]=useState<Result|null>(null);const [previewedChoices,setPreviewedChoices]=useState<Choice[]>([]);const [pending,startTransition]=useTransition();
  const matches=lines.filter(l=>[l.title,l.team,l.season].join(" ").toLocaleLowerCase("de").includes(query.trim().toLocaleLowerCase("de")));
  const selected=lines.filter(l=>Number(quantities[key(l)]??0)>0);
  const totals=new Map<string,number>();
  for(const l of selected)totals.set(l.article,(totals.get(l.article)??0)+Number(quantities[key(l)]));
  const valid=selected.length>0&&selected.length<=100&&selected.every(l=>{
    const q=Number(quantities[key(l)]);return Number.isSafeInteger(q)&&q>0&&q<=l.shortage&&(totals.get(l.article)??0)<=l.net&&suppliers.some(s=>s.id===parties[l.article]);
  });
  function submit(){
    if(!valid||pending)return;
    const choices=selected.map(l=>({article:l.article,revision:l.revision,teamSeasonId:l.teamSeasonId,quantity:Number(quantities[key(l)]),supplierId:parties[l.article],supplierVersion:suppliers.find(s=>s.id===parties[l.article])!.version,...(l.cartId?{cartId:l.cartId,cartRevision:l.cartRevision}:{})}));
    setResult(null);setPreviewedChoices(choices);startTransition(async()=>{try{setResult(await preview(choices))}catch{setResult({ok:false,message:"Vorschau nicht verfügbar. Bitte erneut versuchen."})}});
  }
  return <section className="min-w-0 space-y-4" aria-label="Lieferantenentwurf">
    <p className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3 text-sm">{reviewed?"Planungsentwurf aus ausdrücklich geprüften Team-Fehlmengen.":"Planungsentwurf aus aktiven Kit-Zielen."} Zuerst vorhandenen Lagerbestand einplanen. Keine Budgetfreigabe, Bestellung, Reservierung oder Buchung.</p>
    {!suppliers.length&&<p role="status" className="rounded-xl border border-[var(--border)] p-4">Keine aktiven Lieferanten im Finanzmodul vorhanden.</p>}
    <div className="flex flex-wrap items-center gap-3"><input aria-label="Bedarf suchen" type="search" disabled={!hydrated} value={query} maxLength={100} onChange={e=>{setQuery(e.target.value);setPage(0)}} className={input+" sm:max-w-xs"} placeholder="Artikel, Team, Saison"/><strong>{matches.length} {matches.length===1?"Bedarfslinie":"Bedarfslinien"}</strong></div>
    {!matches.length&&<p className="rounded-xl border border-[var(--border)] p-4">{reviewed?"Keine geprüften ungedeckten Team-Fehlmengen.":"Kein ungedeckter Kit-Bedarf in dieser Ansicht."}</p>}
    <div className="space-y-2">{matches.slice(page*25,page*25+25).map(row=>{
      const id=key(row),over=(totals.get(row.article)??0)>row.net;
      return <article key={id} className="grid min-w-0 gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_7rem] [overflow-wrap:anywhere]">
        <div><h3 className="font-semibold">{row.title}</h3><p className="text-sm text-[var(--text-2)]">{row.team} · {row.season}</p><p className="text-sm">{reviewed?"Geprüfter Bedarf":"Ungedeckte Ziellücke"} {row.shortage}{!reviewed&&<> · Reserviert fürs Ziel {row.held}</>} · Lager frei {row.free} · Nettobedarf Artikel {row.net}</p>{over&&<p role="alert" data-sce-status-tone="danger">Nettobedarf überschritten</p>}</div>
        <label className="min-w-0">Lieferant<select aria-label={"Lieferant "+row.title+" "+row.team+" "+row.season} className={input+" mt-1"} disabled={!hydrated||pending||!suppliers.length} value={parties[row.article]??""} onChange={e=>{setParties(p=>({...p,[row.article]:e.target.value}));setResult(null)}}><option value="">Auswählen</option>{suppliers.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <label>Menge<input aria-label={"Menge "+row.title+" "+row.team+" "+row.season} type="number" min={0} max={row.shortage} step={1} value={quantities[id]??"0"} disabled={!hydrated||pending||!suppliers.length} onChange={e=>{setQuantities(q=>({...q,[id]:e.target.value}));setResult(null)}} className={input+" mt-1"}/></label>
      </article>;
    })}</div>
    {matches.length>25&&<div className="flex flex-wrap items-center gap-3"><button type="button" className="fca-button-secondary min-h-11" disabled={page===0} onClick={()=>setPage(p=>p-1)}>Zurück</button><span>Seite {page+1} / {Math.ceil(matches.length/25)}</span><button type="button" className="fca-button-secondary min-h-11" disabled={(page+1)*25>=matches.length} onClick={()=>setPage(p=>p+1)}>Weiter</button></div>}
    <div className="flex flex-wrap items-center gap-3"><button type="button" className="fca-button-primary min-h-11" disabled={!hydrated||!valid||pending} onClick={submit}>{pending?"Wird geprüft …":"Entwurf prüfen"}</button><span>{selected.length} ausgewählt</span>{selected.length>0&&!valid&&<span role="status">Mengen und Lieferanten prüfen.</span>}</div>
    {result&&!result.ok&&<p role="alert" className="rounded-xl border border-[var(--border)] p-3" data-sce-status-tone="waiting">{result.message}</p>}
    {result?.ok&&<section aria-label="Geprüfte Lieferantenvorschau" className="space-y-3" aria-live="polite"><h2 className="text-lg font-semibold">Geprüfte Lieferantenvorschau</h2><p className="text-sm">Nicht freigegeben · nicht versendet · keine Preis- oder Budgetzusage.</p>{result.groups.map(g=><article key={g.supplier.id} className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 [overflow-wrap:anywhere]"><h3 className="font-semibold">{g.supplier.name}</h3><section aria-label="Artikelvorschau" className="space-y-2"><h4 className="font-medium">Artikel und Mengen</h4>{g.products.map((p,i)=><div key={i} className="flex justify-between gap-3 border-t border-[var(--border)] pt-2"><span>{p.title}</span><strong>{p.quantity}</strong></div>)}</section><details><summary className="min-h-11 cursor-pointer font-medium">Interne Bedarfszuordnung</summary>{g.lines.map(l=><p key={key(l)} className="py-1 text-sm">{l.title} · {l.team} · {l.season} · {l.quantity}</p>)}</details>{quotePreview&&<SupplierQuotePolicyPanel supplier={g.supplier.name} assess={(gross,currency)=>quotePreview(previewedChoices,g.supplier.id,gross,currency)}/>}{reviewed&&orderRegister&&loadCommitments&&captureOrder&&<SupplierOrderCapturePanel loadCommitments={loadCommitments} more={orderRegister.moreCommitments} group={g} choices={previewedChoices.filter(c=>c.supplierId===g.supplier.id)} commitments={orderRegister.commitments.filter(c=>c.supplierId===g.supplier.id)} capture={captureOrder}/>}</article>)}</section>}
  </section>;
}
