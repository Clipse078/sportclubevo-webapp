"use client";
import {useState,useTransition} from "react";
import {useRouter} from "next/navigation";
import type {CartArticle,CartChoice,CartLine} from "./team-order-cart";
type Own={id:string;revision:number;lines:CartLine[]};
type Result={ok:true;id:string;revision:number;lines:CartLine[]}|{ok:false;message:string};
const input="min-h-11 w-full min-w-0 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-base";
export function TeamOrderCartWorkspace({articles,own,open,submit,withdraw}:{articles:CartArticle[];own:Own|null;open:boolean;submit:(choices:CartChoice[])=>Promise<Result>;withdraw:(id:string,rev:number)=>Promise<boolean>}){
  const [query,setQuery]=useState("");const [page,setPage]=useState(0);const [quantities,setQuantities]=useState<Record<string,string>>({});const [submitted,setSubmitted]=useState<Own|null>(own);
  const [message,setMessage]=useState("");const [pending,startTransition]=useTransition();const router=useRouter();
  const matches=articles.filter(a=>[a.title,a.category].join(" ").toLocaleLowerCase("de").includes(query.trim().toLocaleLowerCase("de")));
  const selected=articles.filter(a=>Number(quantities[a.id]??0)>0);
  const valid=selected.length>0&&selected.length<=50&&selected.every(a=>Number.isSafeInteger(Number(quantities[a.id]))&&Number(quantities[a.id])<=a.maximum);
  if(submitted)return <section aria-label="Eingereichter Materialbedarf" className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4"><h2 className="font-semibold">Materialbedarf eingereicht</h2><p className="text-sm">Wartet auf Materialprüfung. Keine Bestellung, Reservierung oder Budgetfreigabe.</p>{submitted.lines.map(l=><div key={l.id} className="flex flex-wrap justify-between gap-2 border-t border-[var(--border)] pt-2"><strong>{l.title}</strong><span>{l.quantity} Stück · {l.missing} Bedarf ausser Lager bei Einreichung</span></div>)}<button type="button" disabled={pending} className="fca-button-secondary min-h-11" onClick={()=>startTransition(async()=>{try{if(await withdraw(submitted.id,submitted.revision)){setSubmitted(null);setQuantities({});router.refresh()}else setMessage("Bedarf wurde nicht zurückgezogen. Bitte neu laden.")}catch{setMessage("Bedarf wurde nicht zurückgezogen.")}})}>Bedarf zurückziehen</button>{message&&<p role="alert">{message}</p>}</section>;
  if(open)return <p role="status" className="rounded-xl border border-[var(--border)] p-4">Für diese Team-Saison liegt bereits ein offener Materialbedarf vor.</p>;
  return <section aria-label="Materialbedarf Warenkorb" className="space-y-4 min-w-0">
    <p className="text-sm">Freigegebene Katalogartikel und offene Kit-Ziele dieser Saison. Die freie Menge ist eine Momentaufnahme, keine Reservierung.</p>
    <div className="flex flex-wrap items-center gap-3"><input className={input+" sm:max-w-sm"} aria-label="Artikel suchen" type="search" maxLength={100} value={query} onChange={e=>{setQuery(e.target.value);setPage(0)}} placeholder="Artikel oder Kategorie"/><strong>{matches.length} Artikel</strong></div>
    {!matches.length&&<p className="rounded-xl border border-[var(--border)] p-4">Keine freigegebenen Artikel oder offenen Kit-Ziele für diese Auswahl.</p>}
    <div className="grid gap-3 sm:grid-cols-2">{matches.slice(page*24,page*24+24).map(a=><article className="min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 [overflow-wrap:anywhere]" key={a.id}><h3 className="font-semibold">{a.title}</h3><p className="text-sm text-[var(--text-2)]">{a.category}</p><p className="text-sm">{a.source==="kit"?"Offenes Kit-Ziel "+a.gap:"Trainerkatalog · Limit "+a.maximum} · Lager frei {a.free}</p><label className="mt-2 block">Menge<input aria-label={"Menge "+a.title} className={input+" mt-1"} type="number" min={0} step={1} max={a.maximum} value={quantities[a.id]??"0"} disabled={pending} onChange={e=>setQuantities(q=>({...q,[a.id]:e.target.value}))}/></label></article>)}</div>
    {matches.length>24&&<div className="flex items-center gap-3"><button type="button" className="fca-button-secondary min-h-11" disabled={!page} onClick={()=>setPage(p=>p-1)}>Zurück</button><span>Seite {page+1} / {Math.ceil(matches.length/24)}</span><button type="button" className="fca-button-secondary min-h-11" disabled={(page+1)*24>=matches.length} onClick={()=>setPage(p=>p+1)}>Weiter</button></div>}
    <section className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4" aria-label="Warenkorb"><h2 className="font-semibold">Warenkorb · {selected.length} Artikel</h2>{selected.map(a=><div key={a.id} className="flex flex-wrap justify-between gap-2"><span>{a.title} · {quantities[a.id]} Stück</span><button type="button" className="min-h-11 underline" disabled={pending} onClick={()=>setQuantities(q=>({...q,[a.id]:"0"}))}>Entfernen</button></div>)}
      <button type="button" className="fca-button-primary min-h-11" disabled={!valid||pending} onClick={()=>startTransition(async()=>{setMessage("");try{const result=await submit(selected.map(a=>({id:a.id,revision:a.revision,quantity:Number(quantities[a.id])})));if(result.ok){setSubmitted(result)}else setMessage(result.message)}catch{setMessage("Bedarf nicht gespeichert. Bitte erneut versuchen.")}})}>{pending?"Wird eingereicht …":"Materialbedarf einreichen"}</button>
      {message&&<p role="alert">{message}</p>}
    </section>
  </section>;
}
