"use client";
import Link from "next/link";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {Button} from "@/components/ui/Button";
import {campaignContactSummary,CONTACT_HOLD_LABELS,runContactReview,reviewAndSynchronizeContacts,type ContactBatchRow,type ContactRunState} from "@/lib/consent/bulk-contact-review";
import {reviewConsentContactBatch,applyConsentCsvRoutingBatch,readConsentRetentionInventory} from "@/app/(admin)/dashboard/persons/consent-contact-review-actions";
import s from "./MemberPrivacy.module.css";

type Entry={id:string;name:string;inScope:boolean};
function reason(row:ContactBatchRow){
 if(row.eligibility==="CSV_ROUTE_PENDING")return "Versand noch nicht eingerichtet";
 if(row.holdReason==="CONTACT_MISSING"||row.holdReason==="EMAIL_MISSING")return row.group.includes("Eltern")?"Eltern-E-Mail fehlt":"E-Mail fehlt";
 if(row.holdReason==="SOURCE_CONFLICT"||row.holdReason==="CONTACT_CONFLICT")return "Kontakt nicht eindeutig";
 if(row.holdReason==="AGE_UNKNOWN")return "Geburtsdatum fehlt oder ist ungültig";
 return CONTACT_HOLD_LABELS[row.holdReason??(row.eligibility==="POLICY_UNAVAILABLE"?"POLICY_UNAVAILABLE":"ROUTE_NOT_CONFIRMED")];
}

export function MembershipContactReview({entries,tenantId,canBulkReview=false,canSyncCsvRoutes=false,canAudit=false}:{entries:Entry[];tenantId?:string;canBulkReview?:boolean;canSyncCsvRoutes?:boolean;canAudit?:boolean}){
 const ids=useMemo(()=>entries.map(e=>e.id),[entries]);
 const [checked,setChecked]=useState<ContactBatchRow[]>([]),[state,setState]=useState<ContactRunState|null>(null),[busy,setBusy]=useState(false);
 const [showExceptions,setShowExceptions]=useState(false),[search,setSearch]=useState(""),[page,setPage]=useState(0);
 const [inventory,setInventory]=useState<Awaited<ReturnType<typeof readConsentRetentionInventory>>>(null),[inventoryBusy,setInventoryBusy]=useState(false),[inventoryError,setInventoryError]=useState(false);
 const generation=useRef(0);
 const refresh=useCallback(async (previous:ContactBatchRow[]=[])=>{
  if(!canBulkReview||!tenantId)return;
  const run=++generation.current,stopped=()=>run!==generation.current;
  setBusy(true);setState(null);setChecked(previous);
  const result=await runContactReview(ids,previous,async batch=>reviewAndSynchronizeContacts(batch,
   selection=>reviewConsentContactBatch(tenantId,selection),
   canSyncCsvRoutes?selection=>stopped()?Promise.resolve({ok:false,reason:"RETRY"}):applyConsentCsvRoutingBatch(tenantId,selection,true):undefined),
   rows=>{if(!stopped())setChecked(rows)},stopped);
  if(stopped())return;
  if(result==="DENIED")setChecked([]);
  setState(result);setBusy(false);
 },[ids,tenantId,canBulkReview,canSyncCsvRoutes]);
 const invalidateReview=useCallback(()=>{generation.current++},[]);
 useEffect(()=>{
  let canceled=false;
  // StrictMode replay and navigation must not start duplicate or stale requests.
  queueMicrotask(()=>{if(!canceled)void refresh()});
  return()=>{canceled=true;invalidateReview()};
 },[refresh,invalidateReview]);
 const summary=campaignContactSummary(checked);
 const complete=state==="COMPLETE"&&checked.length===ids.length;
 const scope=complete?summary.ready+summary.automatic+summary.held:entries.filter(e=>e.inScope).length;
 const unavailable=summary.automatic+summary.held;
 const byId=new Map(checked.map(row=>[row.id,row]));
 const exceptions=entries.flatMap(e=>{
  const row=byId.get(e.id);
  return row&&["ROUTE_HELD","POLICY_UNAVAILABLE","CSV_ROUTE_PENDING"].includes(row.eligibility)?[{...e,row}]:[];
 }).filter(e=>e.name.toLocaleLowerCase("de").includes(search.trim().toLocaleLowerCase("de")));
 const pages=Math.ceil(exceptions.length/25),index=Math.min(page,Math.max(0,pages-1));
 return <section className={s.panel} id="consent-contact-review">
  <div className={s.tools}><h2>Versandbereitschaft</h2>{canBulkReview&&complete&&<Button type="button" variant="secondary" onClick={()=>void refresh()}>Aktualisieren</Button>}</div>
  <p>Die importierte Mitgliederliste bestimmt den Versandumfang. Mitgliedern und Eltern werden ihre passenden Kontakte automatisch zugeordnet.</p>
  <div className={s.readinessStats}>
   <div className={s.readinessMetric} role="group" aria-label={scope+" Mitglieder im Versandumfang"}><strong>{scope}</strong><span>Mitglieder im Versandumfang</span></div>
   <div className={s.readinessMetric} role="group" aria-label={complete?summary.ready+" Versandbereit":"Versandbereit · wird ermittelt"}><strong>{complete?summary.ready:"–"}</strong><span>Versandbereit</span></div>
   <div className={s.readinessMetric} data-alert={complete&&unavailable>0} role="group" aria-label={complete?unavailable+" Nicht versandbereit":"Nicht versandbereit · wird ermittelt"}><strong>{complete?unavailable:"–"}</strong><span>Nicht versandbereit</span></div>
  </div>
  {canBulkReview&&tenantId?<div aria-live="polite">
   {busy||!state?<p role="status">Versandbereitschaft wird aktualisiert · {checked.length}/{ids.length}</p>:state==="DENIED"?<p role="alert">Versandbereitschaft nicht verfügbar. Berechtigung fehlt.</p>:!complete?<div className={s.tools}><p role="alert">Versandbereitschaft konnte nicht vollständig geladen werden.</p><Button type="button" variant="secondary" onClick={()=>void refresh(checked)}>Erneut laden</Button></div>:<>
    {summary.excluded>0&&<p className="text-sm text-[var(--muted)]">{summary.excluded} weitere Personen nicht im Versandumfang.</p>}
    {unavailable>0&&<Button type="button" variant="secondary" onClick={()=>{setShowExceptions(!showExceptions);setSearch("");setPage(0)}}>{showExceptions?"Kontakte ausblenden":"Nicht versandbereite Kontakte anzeigen ("+unavailable+")"}</Button>}
   </>}
  </div>:<p>Für die Versandbereitschaft ist eine Versandberechtigung erforderlich.</p>}
  {complete&&showExceptions&&unavailable>0&&<>
   <div className={s.tools}><input type="search" aria-label="Mitglied suchen" placeholder="Mitglied suchen …" value={search} onChange={e=>{setSearch(e.target.value);setPage(0)}}/><span>{exceptions.length} Treffer</span></div>
   <ul>{exceptions.slice(index*25,index*25+25).map(e=><li key={e.id}><Link prefetch={false} className={s.person} href={"/dashboard/persons/"+encodeURIComponent(e.id)}><strong>{e.name}</strong><span data-alert="true">{reason(e.row)}</span><b aria-hidden>›</b></Link></li>)}</ul>
   {!exceptions.length&&<p>Keine Treffer.</p>}
   {pages>1&&<div className={s.tools}><button type="button" disabled={!index} onClick={()=>setPage(index-1)}>Zurück</button><span>Seite {index+1} von {pages}</span><button type="button" disabled={index+1>=pages} onClick={()=>setPage(index+1)}>Weiter</button></div>}
  </>}
  {canAudit&&tenantId&&<details className="rounded-xl border border-[var(--border)] p-4">
   <summary className="font-semibold">Aufbewahrung (IT-Administration)</summary>
   <p className="mt-3">Reine Anzahlprüfung. Es werden keine personenbezogenen Inhalte angezeigt und keine Daten gelöscht.</p>
   <Button type="button" variant="secondary" disabled={inventoryBusy||busy} onClick={async()=>{setInventoryBusy(true);setInventoryError(false);try{const result=await readConsentRetentionInventory(tenantId);setInventory(result);setInventoryError(!result);}catch{setInventoryError(true)}finally{setInventoryBusy(false)}}}>{inventoryBusy?"Bestand wird geprüft …":"Bestand zählen"}</Button>
   {inventoryError&&<p role="alert">Bestand nicht verfügbar. Bitte Berechtigung und Verbindung prüfen.</p>}
   {inventory&&!inventoryError&&<div className="grid gap-3 sm:grid-cols-2">
    <div><h3 className="font-semibold">Mögliche Prüfkandidaten</h3><dl>
     <dt>Abgelaufene, unbestätigte Codes</dt><dd>{inventory.expiredUnverifiedChallenges}</dd>
     <dt>Abgelaufene Rate-Limit-Fenster</dt><dd>{inventory.expiredRateBuckets}</dd>
     <dt>Abgelaufene synthetische Zustellungen</dt><dd>{inventory.expiredSyntheticDeliveries}</dd>
    </dl><p className="text-sm">Keine Löschfreigabe; Abhängigkeiten und Aufbewahrungspflichten zuerst klären.</p></div>
    <div><h3 className="font-semibold">Geschützter Bestand</h3><dl>
     <dt>Einwilligungsbelege</dt><dd>{inventory.receipts}</dd>
     <dt>Entscheidungen</dt><dd>{inventory.decisions}</dd>
     <dt>Zustelldatensätze</dt><dd>{inventory.deliveryRecords}</dd>
     <dt>Davon nicht abgeschlossen</dt><dd>{inventory.unresolvedDeliveries}</dd>
     <dt>Berechtigungserklärungen und Prüfungen</dt><dd>{inventory.authorityDeclarations} / {inventory.authorityReviews}</dd>
     <dt>Versand-Auditereignisse</dt><dd>{inventory.auditEvents}</dd>
    </dl></div>
   </div>}
  </details>}
 </section>;
}
