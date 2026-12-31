"use client";
import {useState,useTransition} from "react";
import {useRouter} from "next/navigation";
import {SwitchToggle} from "@/components/ui/SwitchToggle";
import {formatQuoteAmount} from "./supplier-quote-policy";
import type {OrderSummary,ReceiptChoice} from "./supplier-order-view";
type Selection=Pick<ReceiptChoice,"cartId"|"article"|"stockRevision">;
export type RecordDelivery=(id:string,revision:number,reference:string,selections:Selection[],confirmed:boolean)=>Promise<{ok:true}|{ok:false;message:string}>;
const key=(r:Selection)=>[r.cartId,r.article,r.stockRevision].join(":");
function OrderCard({order,record}:{order:OrderSummary;record:RecordDelivery}){
 const router=useRouter();
 const [selected,setSelected]=useState<string[]>([]);
 const [reference,setReference]=useState("");
 const [confirmed,setConfirmed]=useState(false);
 const [message,setMessage]=useState("");
 const [pending,startTransition]=useTransition();
 const referenceError=reference.trim()!==reference?"Bitte Leerzeichen am Anfang oder Ende entfernen.":
   order.deliveryReferences.includes(reference)?"Dieser Lieferschein wurde der Bestellung bereits zugeordnet.":"";
 const valid=selected.length>0&&selected.every(id=>order.receipts.some(r=>key(r)===id))&&!referenceError&&reference.length>0&&reference.length<=160;
 function submit(){
  if(!valid||!confirmed||pending)return;
  const selections=order.receipts.filter(r=>selected.includes(key(r))).map(({cartId,article,stockRevision})=>({cartId,article,stockRevision}));
  startTransition(async()=>{try{
   const result=await record(order.id,order.revision,reference,selections,true);
   if(result.ok){setSelected([]);setReference("");setMessage("Wareneingang zugeordnet.");router.refresh();}else setMessage(result.message);
  }catch{setMessage("Zuordnung nicht gespeichert. Bitte neu laden und prüfen.");}finally{setConfirmed(false);}});
 }
 return <article aria-label={"Bestellung "+order.externalReference} className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 [overflow-wrap:anywhere]">
  <header className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="font-semibold">{order.externalReference}</h3><p className="text-sm">{formatQuoteAmount(order.amountMinor,order.currency)} · bestehende Finanzverpflichtung</p></div><span data-sce-status-tone={order.complete?"success":"waiting"}>{order.complete?"Wareneingang vollständig":"Lieferung offen"}</span></header>
  <div className="space-y-2">{order.articles.map(a=><div key={a.article} className="grid gap-2 border-t border-[var(--border)] pt-2 sm:grid-cols-[minmax(0,1fr)_repeat(3,minmax(0,5rem))]"><strong>{a.title}</strong><span>Bestellt {a.ordered}</span><span>Erhalten {a.received}</span><span>Offen {a.ordered-a.received}</span></div>)}</div>
  {order.deliveryReferences.length>0&&<p className="text-sm">Lieferscheine: {order.deliveryReferences.join(" · ")}</p>}
  {order.documentary.map(r=><div key={key(r)} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] p-3 text-sm"><span>{order.articles.find(a=>a.article===r.article)?.title} · {r.quantity} Stück · Zugang {r.stockRevision}</span><a className="fca-button-secondary min-h-11" href={r.href}>{r.bill?"Rechnung "+r.bill.number:r.invalidReference?"Rechnungsverknüpfung prüfen":"Rechnung separat prüfen"}</a></div>)}
  {order.complete?<p className="text-sm">Physische Lieferung vollständig. Finanzabgleich und Zahlung bleiben separate Vorgänge.</p>:<section aria-label="Wareneingang zur Bestellung" className="space-y-3">
   {order.receipts.length===0?<p className="text-sm">Noch kein passender, bereits gebuchter und dem Team zugeordneter Wareneingang.</p>:<>
    <p className="text-sm">Nur bereits physisch gebuchte, dem Team zugeordnete Eingänge übernehmen. Es wird kein Lagerzugang wiederholt.</p>
    {order.receipts.map(r=><SwitchToggle key={key(r)} id={"claim-"+order.id+"-"+key(r)} label={r.title+" · "+r.quantity+" Stück · Zugang "+r.stockRevision+" · Teamauftrag "+r.cartId} checked={selected.includes(key(r))} disabled={pending} onChange={on=>{setSelected(s=>on?[...s,key(r)]:s.filter(k=>k!==key(r)));setConfirmed(false);}}/>)}
    <label className="block">Lieferscheinreferenz<input className="mt-1 min-h-11 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3" aria-invalid={!!referenceError} aria-describedby={referenceError?"delivery-error-"+order.id:undefined} value={reference} maxLength={160} disabled={pending} onChange={e=>{setReference(e.target.value);setConfirmed(false);setMessage("")}}/></label>
    {referenceError&&<p id={"delivery-error-"+order.id} role="alert" className="text-sm">{referenceError}</p>}
    <SwitchToggle id={"delivery-confirm-"+order.id} checked={confirmed} disabled={!valid||pending} onChange={setConfirmed} label="Lieferschein und physische Zuordnung geprüft"/>
    <button type="button" className="fca-button-primary min-h-11" disabled={!valid||!confirmed||pending} onClick={submit}>Wareneingang zur Bestellung zuordnen</button>
   </>}
  </section>}
  {message&&<p role="status">{message}</p>}
 </article>;
}
export function SupplierOrderRegister({orders,record}:{orders:OrderSummary[];record:RecordDelivery}){
 return <section aria-label="Bestellregister" className="space-y-3"><h2 className="text-lg font-semibold">Externe Bestellungen</h2>
 {!orders.length&&<p className="text-sm">Noch keine externe Bestellung intern zugeordnet.</p>}
 {orders.map(o=><OrderCard key={o.id+":"+o.revision} order={o} record={record}/>)}</section>;
}
