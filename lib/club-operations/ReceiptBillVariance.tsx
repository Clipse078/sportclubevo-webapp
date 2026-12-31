import {readReceiptBillVariance} from "./receipt-bill-variance-reader";
import type {ReceiptIdentity} from "./receipt-bill-reference";
import {validNominalAmount,type NominalAmount} from "./receipt-bill-variance";
import {formatQuoteAmount} from "./supplier-quote-policy";
const path="/vereinsleitung/material";
const base=path+"?sicht=teambedarf&belege=1";
const panel="min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-3";
const button="fca-button-secondary min-h-11";
const amount=(a:NominalAmount)=>validNominalAmount(a)?formatQuoteAmount(a.amountMinor,a.currency):"Betrag oder Währung prüfen";
function query(receipt:ReceiptIdentity){
  return new URLSearchParams({belegCart:receipt.cartId,belegArtikel:receipt.articleId,belegZugang:String(receipt.stockRevision)});
}
export async function ReceiptBillVariance({tenant,user,receipt,search,commitmentId}:{tenant:string;user:string;receipt:ReceiptIdentity;search:string;commitmentId:string|null}){
  const result=await readReceiptBillVariance(tenant,user,receipt,search,commitmentId);
  const back=base+"&"+query(receipt);
  if(!result)return <section className={panel}><p role="alert">Freigegebener Rechnungsbeleg oder Wareneingangszuordnung nicht verfügbar.</p><a href={back} className={button}>Zur Rechnungsreferenz</a></section>;
  const {bill,chosen,comparison}=result;
  const labels={MATCH:"Nominalbeträge stimmen überein",ABOVE:"Rechnung liegt über der Verpflichtung",BELOW:"Rechnung liegt unter der Verpflichtung"};
  return <div className="space-y-4 min-w-0">
    <p className="text-sm">Vergleiche den gesamten Rechnungsbetrag mit einer bewusst ausgewählten bestehenden Finanzverpflichtung. Keine Zuordnung zur Verpflichtung, Reservierung, Kostenverteilung, Steuerzerlegung oder Buchung.</p>
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:items-start">
      <section aria-label="Rechnungsbetrag" className={panel}>
        <h2 className="font-semibold">Freigegebener Rechnungsbeleg</h2><p>{result.title} · {result.team} · {result.season}</p>
        <p><strong>{bill.number}</strong> · {bill.supplier} · {bill.issuedOn}</p>
        <p className="text-2xl font-semibold tabular-nums break-words">{amount(bill)}</p>
        <p className="text-sm">{bill.status==="PAID"?"Bezahlt":"Freigegeben"} · Gesamtbetrag der Rechnung</p>
      </section>
      <section aria-label="Nominalbetragsvergleich" className={panel}>
        <h2 className="font-semibold">Nominalbetragsvergleich</h2>
        {!chosen||!comparison?<p role={commitmentId?"alert":undefined}>{commitmentId?"Aktive oder erfüllte Verpflichtung nicht verfügbar.":"Bestehende Verpflichtung auswählen."}</p>:<>
          <p><strong>{chosen.title}</strong> · {chosen.financeYear.name}</p>
          <p className="text-sm">{chosen.partyName??"Kein Lieferant hinterlegt"} · {chosen.lifecycleStatus==="ACTIVE"?"Aktiv":"Erfüllt"}</p>
          <p className="text-2xl font-semibold tabular-nums break-words">{amount(chosen)}</p>
          {comparison.kind==="CURRENCY_MISMATCH"?<p role="alert">Währungsabweichung: {comparison.billCurrency} / {comparison.commitmentCurrency}. Keine Umrechnung oder Differenzberechnung.</p>:comparison.kind==="INVALID"?<p role="alert">Beträge oder Währungen prüfen.</p>:<div role="status" className="space-y-1 border-t border-[var(--border)] pt-3" data-sce-status-tone={comparison.kind==="ABOVE"?"waiting":undefined}><p>{labels[comparison.kind]}</p><p className="text-xl font-semibold tabular-nums">{formatQuoteAmount(comparison.deltaMinor,comparison.currency)}</p><p className="text-sm">Rechnungsbetrag minus Verpflichtungsbetrag. Keine Ist-Kosten dieses Teams.</p></div>}
          <p className="text-sm">Lieferant, Leistungsumfang, Teilrechnungen, Währung, Preis- und Steuerbasis im Original prüfen. Die Auswahl bestätigt keine Übereinstimmung.</p>
          <a className={button} href={base+"&vergleich=1&"+query(receipt)}>Auswahl entfernen</a>
        </>}
      </section>
    </div>
    <section className={panel} aria-label="Bestehende Finanzverpflichtungen">
      <h2 className="font-semibold">Bestehende Verpflichtung auswählen</h2>
      <form action={path} className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="sicht" value="teambedarf"/><input type="hidden" name="belege" value="1"/><input type="hidden" name="vergleich" value="1"/>
        <input type="hidden" name="belegCart" value={receipt.cartId}/><input type="hidden" name="belegArtikel" value={receipt.articleId}/><input type="hidden" name="belegZugang" value={receipt.stockRevision}/>
        <label className="flex-1 min-w-0">Titel, Lieferant oder Referenz<input name="vergleichSuche" defaultValue={search} maxLength={100} className="mt-1 block w-full min-w-0 min-h-11 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3"/></label><button className={button}>Verpflichtungen suchen</button>
      </form>
      {result.truncated&&<p className="text-sm">Die letzten 30 Treffer werden angezeigt. Suche bei Bedarf eingrenzen.</p>}
      {result.commitments.length?result.commitments.map(c=><article key={c.id} className="flex flex-wrap justify-between items-center gap-3 border-t border-[var(--border)] pt-3"><div className="min-w-0 flex-1"><h3 className="font-medium break-words">{c.title}</h3><p className="text-sm break-words">{c.financeYear.name} · {c.partyName??"Kein Lieferant"} · {c.lifecycleStatus==="ACTIVE"?"Aktiv":"Erfüllt"}</p><p className="text-sm tabular-nums">{amount(c)}</p></div><a className={button} aria-current={chosen?.id===c.id?"true":undefined} href={base+"&vergleich=1&"+query(receipt)+"&"+new URLSearchParams({verpflichtung:c.id,...(search?{vergleichSuche:search}:{})})}>Vergleichen</a></article>):<p>Keine passenden aktiven oder erfüllten Verpflichtungen verfügbar.</p>}
    </section>
  </div>;
}
