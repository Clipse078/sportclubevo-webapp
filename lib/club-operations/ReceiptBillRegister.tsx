import {OperationForm} from "./OperationForm";
import {loadReceiptBillRegister,saveReceiptBillReference} from "./receipt-bill-actions";
import {canReviewReceiptBillVariance} from "./receipt-bill-variance-reader";
import type {ReceiptIdentity} from "./receipt-bill-reference";
import {receiptHandoffStates,receiptHandoffLabel,receiptHandoffQueue,parseReceiptHandoffFilter,pageReceiptRows,parseHandoffPage} from "./procurement-handoff";
const base="/vereinsleitung/material?sicht=teambedarf&belege=1";
const panel="min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-3";
const button="fca-button-secondary min-h-11";
const input="mt-1 block w-full min-w-0 min-h-11 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3";
function href(r:ReceiptIdentity){
  return base+"&"+new URLSearchParams({belegCart:r.cartId,belegArtikel:r.articleId,belegZugang:String(r.stockRevision)});
}
const statuses:Record<string,string>={APPROVED:"Freigegeben",PAID:"Bezahlt",VOID:"Storniert",PENDING:"Ausstehend",UNAVAILABLE:"Nicht verfügbar"};
export async function ReceiptBillRegister({tenant,user,selected,search,notice,queueFilter="",queueSearch="",queuePage=""}:{tenant:string;user:string;selected:ReceiptIdentity|null;search:string;notice:string;queueFilter?:string;queueSearch?:string;queuePage?:string}){
  const register=await loadReceiptBillRegister(tenant,user,selected,search);
  if(!register)return <p role="alert">Belegregister nicht verfügbar. Keine unvollständigen Angaben werden angezeigt.</p>;
  const chosen=register.selected;
  const filter=parseReceiptHandoffFilter(queueFilter);
  const query=queueSearch.trim().slice(0,100);
  const queue=receiptHandoffQueue(register.rows,query,filter);
  const paged=pageReceiptRows(queue.rows,parseHandoffPage(queuePage));
  const queueHref=(state:typeof filter)=>base+"&"+new URLSearchParams({...(state==="all"?{}:{belegSchritt:state}),...(query?{belegListeSuche:query}:{})});
  const showVariance=Boolean(chosen?.reference?.valid)&&await canReviewReceiptBillVariance(tenant,user);
  return <div className={chosen?"grid gap-4 min-w-0 lg:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)] lg:items-start":"space-y-4 min-w-0"}>
    <p className="text-sm lg:col-span-full">Einen bereits zugeordneten physischen Wareneingang mit einer unabhängig freigegebenen Lieferantenrechnung verknüpfen. Keine Buchung, Zahlung, Bestandsänderung oder Kostenverteilung.</p>
    {chosen?<section className={panel} aria-label="Ausgewählter Wareneingang">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold break-words min-w-0">{chosen.title}</h2><a className={button} href={base}>Andere Zuordnung wählen</a></div>
      <p>{chosen.team} · {chosen.season} · {chosen.quantity} Stück · Zugang #{chosen.stockRevision}</p>
      {notice==="linked"&&chosen.reference?<p role="status">Rechnungsreferenz gespeichert.</p>:["stale","invalid"].includes(notice)?<p role="alert">Referenz nicht gespeichert. Bitte neu laden und prüfen.</p>:null}
      {chosen.reference?<div className="space-y-1"><p><strong>{chosen.reference.number??"Rechnung nicht verfügbar"}</strong> · {chosen.reference.supplier??"—"}</p><p>Lieferreferenz: {chosen.reference.deliveryReference}</p><p>Aktueller Rechnungsstatus: {statuses[chosen.reference.status]??"Prüfen"}</p>{!chosen.reference.valid&&<p role="alert">Die ursprüngliche Freigabe ist nicht mehr bestätigt. Referenz bleibt als Historie erhalten.</p>}<p className="text-sm">Dokumentarische Verknüpfung, kein finanzieller Ist-Betrag.</p>{showVariance&&<a className={button} href={href(chosen)+"&vergleich=1"}>Mit Finanzverpflichtung vergleichen</a>}</div>:<>
        <form action="/vereinsleitung/material" className="flex flex-wrap gap-2 items-end">
          <input type="hidden" name="sicht" value="teambedarf"/><input type="hidden" name="belege" value="1"/><input type="hidden" name="belegCart" value={chosen.cartId}/><input type="hidden" name="belegArtikel" value={chosen.articleId}/><input type="hidden" name="belegZugang" value={chosen.stockRevision}/>
          <label className="flex-1 min-w-0">Rechnungsnummer oder Lieferant<input name="belegSuche" defaultValue={search} maxLength={100} className={input}/></label><button className={button}>Rechnungen suchen</button>
        </form>
        {register.truncated&&<p className="text-sm">Die letzten 30 Treffer werden angezeigt. Suche bei Bedarf eingrenzen.</p>}
        {register.bills.length?<OperationForm action={saveReceiptBillReference.bind(null,tenant,user,{cartId:chosen.cartId,articleId:chosen.articleId,stockRevision:chosen.stockRevision},chosen.cartRevision)} className="space-y-3">
          <label className="block">Freigegebene Lieferantenrechnung<select name="bill" className={input} required defaultValue=""><option value="" disabled>Rechnung auswählen</option>{register.bills.map(b=><option key={b.key} value={b.key}>{b.number} · {b.supplier} · {b.issuedOn} · {statuses[b.status]}</option>)}</select></label>
          <label className="block">Geprüfte Lieferscheinreferenz<input className={input} name="deliveryReference" required minLength={3} maxLength={100} placeholder="z. B. LS-2026-014"/></label>
          <p className="text-sm">Rechnung und Lieferschein im Original vergleichen. Die Referenz wird unveränderlich gespeichert; die Finanzfreigabe erfolgt im Finanzmodul.</p>
          <button className="fca-button-primary min-h-11">Rechnung als Beleg verknüpfen</button>
        </OperationForm>:<p>Keine passende freigegebene Rechnung verfügbar.</p>}
      </>}
    </section>:selected?<p role="alert">Wareneingangszuordnung nicht verfügbar.</p>:null}
    <section className={panel} aria-label="Physische Wareneingangszuordnungen">
      <h2 className="font-semibold">Wareneingangszuordnungen</h2>
      <form method="get" action="/vereinsleitung/material" className="flex flex-wrap gap-2 items-end"><input type="hidden" name="sicht" value="teambedarf"/><input type="hidden" name="belege" value="1"/>{filter!=="all"&&<input type="hidden" name="belegSchritt" value={filter}/>}<label className="flex-1 min-w-0 text-sm">Zuordnung suchen<input name="belegListeSuche" defaultValue={query} maxLength={100} className={input}/></label><button type="submit" className={button}>Suchen</button>{query&&<a className={button} href={base+(filter==="all"?"":"&belegSchritt="+filter)}>Suche löschen</a>}</form>
      <nav aria-label="Rechnungsreferenzstatus" className="flex flex-wrap gap-2">{(["all",...receiptHandoffStates] as const).map(state=><a key={state} className={state===filter?"fca-button-primary min-h-11":button} aria-current={state===filter?"page":undefined} href={queueHref(state)}>{receiptHandoffLabel[state]} ({queue.counts[state]})</a>)}</nav>
      {!register.rows.length?<p>Keine physischen Wareneingänge zugeordnet.</p>:!queue.rows.length?<p>Keine Zuordnungen für diesen Filter.</p>:paged.rows.map(r=><article key={r.cartId+":"+r.articleId+":"+r.stockRevision} className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-3 min-w-0"><div className="min-w-0 flex-1"><h3 className="font-medium break-words">{r.title}</h3><p className="text-sm break-words">{r.team} · {r.season} · {r.quantity} Stück · Zugang #{r.stockRevision}</p><p className="text-sm">{r.reference?(r.reference.valid?"Rechnung verknüpft":"Rechnungsreferenz prüfen"):"Noch keine Rechnungsreferenz"}</p></div><a className={button} href={href(r)+(filter==="all"?"":"&belegSchritt="+filter)+(query?"&belegListeSuche="+encodeURIComponent(query):"")}>{r.reference?"Beleg anzeigen":"Rechnung zuordnen"}</a></article>)}
      {paged.pages>1&&<nav aria-label="Belegregister Seiten" className="flex flex-wrap items-center justify-between gap-2">{paged.page>1?<a className={button} href={queueHref(filter)+"&belegSeite="+(paged.page-1)}>Zurück</a>:null}<span className="text-sm">Seite {paged.page} von {paged.pages} · {paged.total} Zuordnungen</span>{paged.page<paged.pages?<a className={button} href={queueHref(filter)+"&belegSeite="+(paged.page+1)}>Weiter</a>:null}</nav>}
    </section>
  </div>;
}
