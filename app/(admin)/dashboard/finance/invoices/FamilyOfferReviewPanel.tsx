"use client";

import { useEffect, useId, useRef, useState } from "react";
import { PersonAvatar } from "@/components/shared/PersonAvatar";
import { SwitchThumb } from "@/components/ui/SwitchToggle";
import { partitionFamilyOfferPreview } from "@/lib/finance/invoicing/family-offer-groups";
import { money } from "@/lib/finance/invoicing/model";
import {
  initialFamilyOfferControls, familyOfferLabel, parseFamilyOfferDraft,
  type FamilyOfferControls, type FamilyOfferDraftInput,
} from "@/lib/finance/invoicing/family-offer-policy-draft";
import { familyOfferReviewContext, previewCombinedFamilyOffers } from "./family-offer-actions";
import styles from "./invoices.module.css";

type Member=FamilyOfferDraftInput["members"][number];
type Context=Awaited<ReturnType<typeof familyOfferReviewContext>>;
type Response=Awaited<ReturnType<typeof previewCombinedFamilyOffers>>;

export function FamilyOfferReviewPanel({tenantId,seasonLabel,members}:{tenantId:string;seasonLabel:string;members:readonly Member[]}){
  // Discard the entire quote, including pending responses and manual grouping,
  // even when a restored page has the same tenant, selection and tariff stamp.
  const [connection,setConnection]=useState({online:true,revision:0});
  useEffect(()=>{
    const reset=(online:boolean)=>setConnection(previous=>({online,revision:previous.revision+1}));
    const disconnect=()=>reset(false);
    const reconnect=()=>reset(navigator.onLine);
    const restore=(event:PageTransitionEvent)=>{if(event.persisted)reconnect();};
    window.addEventListener("offline",disconnect);
    window.addEventListener("online",reconnect);
    window.addEventListener("pageshow",restore);
    if(!navigator.onLine)disconnect();
    return ()=>{
      window.removeEventListener("offline",disconnect);
      window.removeEventListener("online",reconnect);
      window.removeEventListener("pageshow",restore);
    };
  },[]);
  if(!connection.online)return <section aria-label="Kombinierte Familienangebote" className="min-w-0 rounded-xl border border-[var(--border)] p-3 sm:p-4">
    <p role="status">Keine Verbindung. Bitte prüfen Sie die Rabatte erneut, sobald Sie wieder online sind.</p>
  </section>;
  return <ScopedReview key={JSON.stringify([connection.revision,tenantId,seasonLabel,members])} tenantId={tenantId} seasonLabel={seasonLabel} members={members}/>;
}

function ScopedReview({tenantId,seasonLabel,members}:{tenantId:string;seasonLabel:string;members:readonly Member[]}){
  const id=useId();
  const [controls,setControls]=useState(initialFamilyOfferControls);
  const [loaded,setLoaded]=useState<{key:string;value:Context}|null>(null);
  const [retry,setRetry]=useState(0);
  const scopeKey=JSON.stringify([tenantId,seasonLabel,retry]);
  const context=loaded?.key===scopeKey?loaded.value:null;
  const [pending,setPending]=useState<"quote"|null>(null);
  const [result,setResult]=useState<{key:string;response:Response}|null>(null);
  const inFlight=useRef(false);
  const [comparison,setComparison]=useState(0);
  useEffect(()=>{
    if(!navigator.onLine)return;
    let current=true;
    void familyOfferReviewContext(tenantId,seasonLabel).then(value=>{
      if(current){setLoaded({key:scopeKey,value});if(value.ok)setControls(initialFamilyOfferControls);}
    },()=>{if(current)setLoaded({key:scopeKey,value:{ok:false,error:"Tarifstand nicht verfügbar."}});});
    return ()=>{current=false;};
  },[tenantId,seasonLabel,scopeKey]);

  const input:FamilyOfferDraftInput|null=context?.ok?{
    season:context.season,expectedTariffUpdatedAt:context.tariffUpdatedAt,members,controls,
  }:null;
  const requestKey=JSON.stringify([scopeKey,input]);
  let valid=false;
  if(input)try{parseFamilyOfferDraft(input);valid=true;}catch{/* invalid controls stay editable */}
  const current=result?.key===requestKey?result.response:null;
  const quote=current?.ok&&current.value.kind==="STAFF_REHEARSAL_ONLY"&&current.value.canIssue===false&&
    current.value.season===input?.season&&current.value.tariffUpdatedAt===input?.expectedTariffUpdatedAt&&
    matchesSelection(current.value,members)?current.value:null;

  function update<K extends keyof FamilyOfferControls>(key:K,value:FamilyOfferControls[K]){
    setControls(previous=>({...previous,[key]:value}));
    setResult(null);
  }
  function reload(){
    setLoaded(null);setResult(null);setRetry(attempt=>attempt+1);
  }
  async function calculate(){
    if(!navigator.onLine||!input||!valid||inFlight.current)return;
    inFlight.current=true;setPending("quote");setResult(null);
    setComparison(previous=>previous+1);
    const key=requestKey;
    try{const response=await previewCombinedFamilyOffers(tenantId,input);setResult({key,response});}
    catch{setResult({key,response:{ok:false,error:"Berechnung fehlgeschlagen. Bitte erneut prüfen."}});}
    finally{inFlight.current=false;setPending(null);}
  }
  function toggle(key:"percentEnabled"|"fixedEnabled"|"capEnabled",label:string){
    const toggleId=id+"-"+key;
    return <div className="flex items-center justify-between gap-2">
      <label htmlFor={toggleId}>{label}</label>
      <SwitchThumb id={toggleId} aria-label={label} checked={controls[key]} onChange={value=>update(key,value)}/>
    </div>;
  }
  function number(key:"secondPercent"|"laterPercent"|"fixedChf"|"capChf",label:string,kind:"percent"|"money"){
    return <label>{label}<input inputMode={kind==="money"?"decimal":"numeric"} value={controls[key]} maxLength={12}
      onChange={event=>update(key,event.target.value)} aria-label={label}/></label>;
  }
  return <section aria-label="Kombinierte Familienangebote" className="grid min-w-0 gap-4 rounded-xl border border-[var(--border)] p-3 sm:p-4">
    <div className={styles.bar}><h3 className="font-semibold">Rabattangebote vergleichen</h3><span>Nur Vorschau</span></div>
    <p>Vergleichen Sie die Angebote für die ausgewählten Mitglieder. Die Vorschau speichert keine Einstellungen und erstellt keine Rechnungen.</p>
    {!context?<p role="status">Tarifstand wird geprüft …</p>:!context.ok?<div role="alert" className="grid gap-2"><p>{context.error}</p><button type="button" onClick={reload}>Erneut prüfen</button></div>
      :<div className={styles.bar}><span>Saison {context.season} · {members.length} Mitglieder</span><button type="button" onClick={reload} disabled={pending!==null}>Tarifstand neu laden</button></div>}
    <fieldset disabled={!context?.ok||pending!==null} className="grid min-w-0 gap-3">
      <legend className="sr-only">Rabatt-Einstellungen</legend>
      <div className="grid gap-2 rounded-lg border border-[var(--border)] p-3">
        {toggle("percentEnabled","Prozentualer Geschwisterrabatt")}
        {controls.percentEnabled&&<div className={styles.grid}>{number("secondPercent","2. Platz (%)","percent")}{number("laterPercent","Ab 3. Platz (%)","percent")}</div>}
      </div>
      <div className="grid gap-2 rounded-lg border border-[var(--border)] p-3">
        {toggle("fixedEnabled","Fester Geschwisterrabatt")}
        {controls.fixedEnabled&&<div className={styles.grid}>{number("fixedChf","Ab 2. Platz (CHF)","money")}
          {controls.percentEnabled&&<label>Mit Prozenten kombinieren<select value={controls.fixedMode} onChange={event=>update("fixedMode",event.target.value as FamilyOfferControls["fixedMode"])}>
            <option value="alternative">Besseres Angebot wählen</option><option value="additional">Zusätzlich nach Prozenten</option>
          </select></label>}</div>}
      </div>
      <div className="grid gap-2 rounded-lg border border-[var(--border)] p-3">
        {toggle("capEnabled","Familienobergrenze")}
        {controls.capEnabled&&<div className={styles.grid}>{number("capChf","Maximaler Beitrag (CHF)","money")}
          <label>Reihenfolge<select value={controls.capOrder} onChange={event=>update("capOrder",event.target.value as FamilyOfferControls["capOrder"])}>
            <option value="after">Nach Geschwisterrabatten</option><option value="before">Vor Geschwisterrabatten</option>
          </select></label></div>}
      </div>
    <label>Vorschau aufteilen<select value={controls.grouping} onChange={event=>update("grouping",event.target.value as FamilyOfferControls["grouping"])}>
      <option value="combined">Eine gemeinsame Rechnung</option><option value="separate">Eine Rechnung je Mitglied</option>
    </select></label>
    </fieldset>
    <p>Für die Rangfolge zählt der höchste berücksichtigte Beitrag zuerst. Für Zusatzpositionen gibt es keinen Rabatt. Die Aufteilung ändert die Gesamtersparnis nicht.</p>
    {input&&!valid&&<p role="status">Mitglieder, Beitragsklassen und Rabattwerte vollständig prüfen.</p>}
    <div className={styles.actions}><button type="button" className={styles.primary} disabled={!valid||pending!==null} onClick={calculate}>{pending==="quote"?"Berechnung läuft …":"Angebote berechnen"}</button></div>
    {current&&!current.ok&&<p role="alert">{current.error}</p>}
    {current?.ok&&!quote&&<p role="alert">Die Vorschau passt nicht zur Auswahl. Bitte neu berechnen.</p>}
    {quote&&<div className="grid min-w-0 gap-4" aria-live="polite">
      {quote.priorContributionFound&&<p role="alert" className="rounded-lg border border-[var(--border)] p-3">
        Für mindestens ein ausgewähltes Mitglied liegt bereits eine Beitragsrechnung für diese Saison vor. Bitte die bestehende Rechnung prüfen.
      </p>}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {[
          ["Brutto",quote.quote.grossMinor],["Ersparnis",quote.quote.savingsMinor],["Gesamtbetrag",quote.quote.totalMinor],
        ].map(([label,amount])=><div key={label} className="rounded-lg bg-[var(--surface-2)] p-3"><small>{label}</small><strong className="block text-lg tabular-nums">{money(Number(amount))}</strong></div>)}
      </div>
      <div className="grid gap-2"><h4 className="font-semibold">Berechnete Angebote</h4>
        {!quote.quote.applied.length&&<p>Keine Rabattangebote aktiviert.</p>}
        {quote.quote.applied.map(step=><div key={step.stepId} className="rounded-lg border border-[var(--border)] p-3">
          {step.alternatives.map(offer=><div key={offer.offerId} className={styles.bar}><span>{familyOfferLabel[offer.offerId]??"Angebot"}{step.selectedOfferId===offer.offerId?" · Gewählt":""}</span><strong>{money(offer.amountMinor)}</strong></div>)}
          {step.selectedOfferId?<div className={styles.bar}><span>Angerechnet</span><strong>{money(step.amountMinor)}</strong></div>
            :<small>Keine weitere Ersparnis.</small>}
          {step.amountMinor>0&&step.alternatives.filter(offer=>offer.amountMinor===step.amountMinor).length>1&&
            <p className="mt-2 text-sm">Gleiche Ersparnis bei mehreren Angeboten. Die Vorschau wählt nach Angebots-ID. Der Verein muss die Regel vor der Abrechnung bestätigen.</p>}
        </div>)}
      </div>
      <div className="grid gap-2"><h4 className="font-semibold">Beiträge pro Mitglied</h4>
        {quote.quote.rows.map(row=><div key={row.key} className="grid gap-2 rounded-lg border border-[var(--border)] p-3 sm:grid-cols-[minmax(0,1fr)_auto]">
          <div className="flex min-w-0 items-center gap-2"><PersonAvatar name={row.name} size={32}/><div className="min-w-0"><strong className="block break-words">{row.name}</strong>
            <small className="block break-words">{row.tariff}{row.rank===null?"":" · Platz "+row.rank}</small>
            {row.role==="count"&&<small className="block">Zählt für Rangfolge und Obergrenze, erhält aber keinen Geschwisterrabatt.</small>}
            {row.role==="normal"&&<small className="block">Ausserhalb der Rangfolge und der Familienobergrenze.</small>}
          </div></div>
          <strong className="tabular-nums">{money(row.totalMinor)}</strong>
          <dl className="grid gap-1 sm:col-span-2">
            <div className={styles.bar}><dt>Beitrag</dt><dd>{money(row.duesMinor)}</dd></div>
            {row.reductions.map(reduction=><div key={reduction.stepId} className={styles.bar}><dt>{familyOfferLabel[reduction.offerId]??"Rabatt"}</dt><dd>−{money(reduction.amountMinor)}</dd></div>)}
            {row.excluded.map(extra=><div key={extra.tariff} className={styles.bar}><dt>{extra.tariff} · Zusatz</dt><dd>{money(extra.amountMinor)}</dd></div>)}
          </dl>
        </div>)}
      </div>
      <div className="grid gap-2"><h4 className="font-semibold">Vorgeschlagene Rechnungen</h4>
        <InvoiceGroups key={comparison} review={quote}/>
        <p>Empfängerberechtigung und Freigabe sind separat erforderlich. Diese Vorschau kann nicht fakturiert werden.</p>
      </div>
    </div>}
  </section>;
}

type StaffQuote = Extract<Response,{ok:true}>["value"];

// Server pricing may reorder members by rank. Check the full selection before
// rendering any names or amounts, including on a stale client after an update.
function matchesSelection(review:StaffQuote,members:readonly Member[]){
  const expected=new Map(members.map(member=>[member.key,member]));
  return typeof review.priorContributionFound==="boolean"&&expected.size===members.length&&
    review.quote.rows.length===members.length&&review.quote.rows.every(row=>{
      const member=expected.get(row.key);
      return member!==undefined&&member.tariff===row.tariff&&member.role===row.role&&expected.delete(row.key);
    });
}

/** Local display only. Use the exact server-priced lines. Removing the
 * comparison unmounts this state, including on tariff or member changes. */
function InvoiceGroups({review}:{review:StaffQuote}) {
  const id=useId();
  const {rows}=review.quote;
  // Local acknowledgement only. Never submit this as approval or payer authority.
  const [reviewed,setReviewed]=useState(false);
  const [numbers,setNumbers]=useState(()=>new Map(review.groups.flatMap((group,i)=>
    group.items.map(item=>[item.key,i+1] as const))));
  const choices=rows.map((_,i)=>i+1);
  const groups=choices.map(number=>({
    key:String(number),
    memberKeys:rows.filter(row=>numbers.get(row.key)===number).map(row=>row.key),
  })).filter(group=>group.memberKeys.length);
  let bills:ReturnType<typeof partitionFamilyOfferPreview>;
  try {
    bills=partitionFamilyOfferPreview(review.quote,groups);
  } catch {
    return <p role="alert">Aufteilung nicht verfügbar. Bitte neu berechnen.</p>;
  }
  const hold=review.priorContributionFound
    ? "Bitte zuerst die bestehende Beitragsrechnung prüfen."
    : bills.some(bill=>bill.blocked) ? "Bitte die Aufteilung an die Rechnungsgrenzen anpassen." : null;
  return <>
    {rows.length>1&&<fieldset className="grid min-w-0 gap-2">
      <legend className="font-medium">Mitglieder auf Rechnungen verteilen</legend>
      <p>Der Familienrabatt bleibt gleich. Leere Rechnungen werden ausgeblendet.</p>
      {rows.map((row,i)=><div key={row.key} className="grid min-w-0 items-center gap-1 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-3">
        <label className="min-w-0 break-words" htmlFor={id+i}>{row.name} · {money(row.totalMinor)}</label>
        <select id={id+i} className="min-h-11 min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3"
          value={numbers.get(row.key)} onChange={event=>{
            const next=Number(event.currentTarget.value);
            setReviewed(false);
            setNumbers(previous=>new Map(previous).set(row.key,next));
          }}>
          {choices.map(number=><option key={number} value={number}>Rechnung {number}</option>)}
        </select>
      </div>)}
    </fieldset>}
    <div aria-live="polite" aria-atomic="true" className="grid gap-2">
      {bills.map(group=><div key={group.key} className="min-w-0 rounded-lg border border-[var(--border)] p-3">
        <div className={styles.bar}><span>Rechnung {group.key} · {group.items.length} {group.items.length===1?"Mitglied":"Mitglieder"}</span><strong>{money(group.amountMinor)}</strong></div>
        {group.blocked&&<p role="alert">Rechnungsgrenze überschritten. Aufteilung prüfen.</p>}
        {group.amountMinor===0&&<p>Kein offener Betrag. Keine Rechnung erforderlich.</p>}
        <p className="break-words">{group.items.map(item=>item.name).join(", ")}</p>
      </div>)}
    </div>
    <div className="flex min-w-0 items-center justify-between gap-3 rounded-lg bg-[var(--surface-2)] p-3">
      <div className="min-w-0">
        <label className="block font-medium" htmlFor={id+"-review"}>Beträge und Aufteilung geprüft</label>
        <p id={id+"-note"} className="text-sm">{hold??"Nur für diese Vorschau. Die Markierung wird bei Änderungen zurückgesetzt."}</p>
      </div>
      <SwitchThumb id={id+"-review"} aria-describedby={id+"-note"}
        checked={reviewed&&!hold} disabled={!!hold} onChange={setReviewed}/>
    </div>
  </>;
}
