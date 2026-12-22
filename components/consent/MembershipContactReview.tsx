"use client";
import Link from "next/link";
import {useEffect,useRef,useState} from "react";
import {Button} from "@/components/ui/Button";
import {contactSelection,campaignContactSummary,CONTACT_HOLD_LABELS,runContactReview,type ContactBatchRow,type ContactRunState} from "@/lib/consent/bulk-contact-review";
import {reviewConsentContactBatch,applyConsentCsvRoutingBatch,readConsentRetentionInventory} from "@/app/(admin)/dashboard/persons/consent-contact-review-actions";
import s from "./MemberPrivacy.module.css";

type Entry={id:string;name:string;group:string;review:boolean};
export function MembershipContactReview({entries,tenantId,canBulkReview=false}:{entries:Entry[];tenantId?:string;canBulkReview?:boolean}){
 const [filter,setFilter]=useState(""),[search,setSearch]=useState(""),[page,setPage]=useState(0);
 const [limit,setLimit]=useState<"25"|"100"|"250"|"all">("all");
 const [selection,setSelection]=useState<string[]>([]),[checked,setChecked]=useState<ContactBatchRow[]>([]),[reviewed,setReviewed]=useState<ContactBatchRow[]>([]);
 const [inventory,setInventory]=useState<Awaited<ReturnType<typeof readConsentRetentionInventory>>>(null),[inventoryBusy,setInventoryBusy]=useState(false),[inventoryError,setInventoryError]=useState(false);
 const [mode,setMode]=useState<"read"|"bind">("read");
 const [state,setState]=useState<ContactRunState|null>(null),[busy,setBusy]=useState(false),[stopping,setStopping]=useState(false);
 const flight=useRef(false),stop=useRef(false),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;stop.current=true}},[]);
 const entryIds=new Set(entries.map(e=>e.id));
 const latest=new Map(reviewed.filter(row=>entryIds.has(row.id)).map(row=>[row.id,row]));
 const contacts=entries.map(e=>({...e,...latest.get(e.id)}));
 const summary=campaignContactSummary([...latest.values()]);
 const runSummary=campaignContactSummary(checked);
 const held=(e:Entry)=>["ROUTE_HELD","POLICY_UNAVAILABLE"].includes(latest.get(e.id)?.eligibility??"");
 const groups=Array.from(new Set([...contacts.map(e=>e.group),...(filter&&filter!=="review"&&!filter.startsWith("route-")?[filter]:[])])).sort();
 const query=search.trim().toLocaleLowerCase("de");
 const matches=(e:Entry)=>{
  const status=latest.get(e.id)?.eligibility;
  switch(filter){
   case "":return true;
   case "review":return e.review;
   case "route-held":return held(e);
   case "route-held-contact":return held(e)&&e.review;
   case "route-held-routing":return held(e)&&!e.review;
   case "route-ready":return status==="ROUTE_READY";
   case "route-auto":return status==="CSV_ROUTE_PENDING";
   case "route-excluded":return status==="IMPORT_ONLY";
   case "route-unchecked":return !status;
   default:return filter===e.group;
  }
 };
 const visible=contacts.filter(e=>matches(e)&&e.name.toLocaleLowerCase("de").includes(query));
 const pages=Math.max(1,Math.ceil(visible.length/25)),index=Math.min(page,pages-1);
 function select(group:string){setFilter(group);setPage(0);}
 const campaignCounts=[
  {key:"",label:"Alle Kontakte",count:entries.length},
  {key:"route-ready",label:"Einladungsbereit",count:summary.ready},
  {key:"route-auto",label:"Automatisch zuordenbar",count:summary.automatic},
  {key:"route-held",label:"Klärung erforderlich",count:summary.held},
  {key:"route-excluded",label:"Nicht im Versandumfang",count:summary.excluded},
  {key:"route-unchecked",label:"Noch nicht geprüft",count:entries.length-latest.size}
 ];
 const groupCounts=new Map<string,number>();
 for(const e of contacts)groupCounts.set(e.group,(groupCounts.get(e.group)??0)+1);
 const detailCounts=[
  {key:"review",label:"Quellangaben prüfen (auch ausserhalb Versandumfang)",count:contacts.filter(e=>e.review).length},
  {key:"route-held-contact",label:"Klärung · fehlende/widersprüchliche Angaben",count:summary.contactExceptions},
  {key:"route-held-routing",label:"Klärung · Kontakt vorhanden",count:summary.routingExceptions},
  ...groups.map(g=>({key:g,label:g,count:groupCounts.get(g)??0}))
 ];
 const target=contactSelection(visible.map(e=>e.id),limit);
 async function inspect(resume=false,kind:"read"|"bind"=resume?mode:"read"){
  if(!canBulkReview||!tenantId||flight.current)return;
  const ids=resume||kind==="bind"?selection:target;
  const previous=resume?checked:[];
  if(!ids.length)return;
  flight.current=true;stop.current=false;setBusy(true);setStopping(false);setState(null);
  if(!resume){setSelection(ids);setChecked([]);setMode(kind);}
  try{
   const result=await runContactReview(ids,previous,batch=>kind==="bind"?applyConsentCsvRoutingBatch(tenantId,batch,true):reviewConsentContactBatch(tenantId,batch),rows=>{if(mounted.current){
    setChecked(rows);
    setReviewed(previousRows=>[...new Map([...previousRows,...rows].map(row=>[row.id,row])).values()]);
   }},()=>stop.current);
   if(mounted.current){setState(result);if(result==="DENIED"){setChecked([]);setReviewed([]);}}
  }finally{
   flight.current=false;
   if(mounted.current){setBusy(false);setStopping(false);}
  }
 }
 return <section id="consent-contact-review" className={s.panel} aria-label="Kontaktprüfung">
  <h2>Kontaktprüfung</h2>
  <p>Die akzeptierte SFV-Mitgliederdatei ist die Grundlage für den Versandumfang. Eindeutige Mitglieds- und Elternkontakte werden automatisch zugeordnet. Nur fehlende oder widersprüchliche Angaben werden geprüft. Ein Kontakt ist keine Medienfreigabe.</p>
  <p className="text-sm">Versandstatus: {latest.size} von {entries.length} Kontakten geprüft. Die Kategorien sind überschneidungsfrei. Eine neue Prüfung aktualisiert die Momentaufnahme.</p>
  <div className={s.stats}>{campaignCounts.map(({key,label,count})=>
    <button type="button" key={key} aria-label={`${count} ${label}`} aria-pressed={filter===key} disabled={busy} onClick={()=>select(key)} data-alert={key==="route-held"&&count>0}>
      <strong>{count}</strong>{label}
    </button>)}</div>
  <div className={s.tools}>
   <input aria-label="Mitglied suchen" placeholder="Mitglied suchen …" type="search" disabled={busy} value={search} onChange={e=>{setSearch(e.target.value);setPage(0);}}/>
   <select aria-label="Kontaktstatus" disabled={busy} value={filter} onChange={e=>select(e.target.value)}>
    <optgroup label="Versandstatus">{campaignCounts.map(({key,label,count})=><option value={key} key={key}>{label} ({count})</option>)}</optgroup>
    <optgroup label="Kontaktdetails">{detailCounts.map(({key,label,count})=><option value={key} key={key}>{label} ({count})</option>)}</optgroup>
   </select>
   <span role="status">{visible.length} Treffer</span>
   {(filter||search)&&<button type="button" disabled={busy} onClick={()=>{select("");setSearch("");}}>Filter löschen</button>}
  </div>
  {canBulkReview&&tenantId&&<div className="space-y-3 rounded-xl border border-[var(--border)] p-4">
   <h3 className="text-base font-semibold">Gesammelte Kontaktprüfung</h3>
   <p>Prüfung der aktuellen Trefferliste in Gruppen von höchstens 25. Die CSV-Zuordnung kann anschliessend übernommen werden. Es werden keine Einladungen vorbereitet oder versendet.</p>
   <div className={s.tools}>
    <label className="flex flex-wrap items-center gap-2">Umfang
     <select aria-label="Umfang der Kontaktprüfung" value={limit} disabled={busy} onChange={e=>setLimit(e.target.value as typeof limit)}>
      <option value="25">25 Kontakte</option><option value="100">100 Kontakte</option><option value="250">250 Kontakte</option><option value="all">Alle Treffer ({visible.length})</option>
     </select>
    </label>
    <Button className="whitespace-normal max-w-full" type="button" disabled={busy||!target.length||state==="DENIED"} onClick={()=>void inspect()}>{busy?(mode==="bind"?"CSV-Kontakte werden zugeordnet …":"Kontakte werden geprüft …"):(selection.length?"Neue Auswahl prüfen":"Kontakte prüfen")+" ("+target.length+")"}</Button>
    {busy&&<Button type="button" variant="secondary" disabled={stopping} onClick={()=>{stop.current=true;setStopping(true)}}>{stopping?"Wird angehalten …":"Nach dieser Gruppe stoppen"}</Button>}
    {!busy&&(state==="PAUSED"||state==="FAILED")&&<Button type="button" variant="secondary" onClick={()=>void inspect(true)}>Offene Gruppen fortsetzen ({selection.length-checked.length})</Button>}
   </div>
   {selection.length>0&&<div className="space-y-2">
    <progress className="h-2 w-full accent-[var(--sce-color-accent-primary,#a3501a)]" aria-label="Fortschritt der Kontaktprüfung" max={selection.length} value={checked.length}/>
    <p role="status">{checked.length} von {selection.length} geprüft · {state==="COMPLETE"?"Abgeschlossen":state==="PAUSED"?"Angehalten":state==="FAILED"?"Unterbrochen":state==="DENIED"?"Zugriff oder Auswahl nicht mehr gültig":stopping?"Letzte Gruppe läuft":"Prüfung läuft"}</p>
    {state==="FAILED"&&<p role="alert">Die letzte Gruppe konnte nicht geprüft werden. Bereits geprüfte Kontakte bleiben erhalten.</p>}
    {state==="DENIED"&&<p role="alert">Prüfung gestoppt. Bitte Seite neu laden und Berechtigung sowie Personenliste prüfen.</p>}
    {checked.length>0&&<>
     <p className="text-sm">Momentaufnahme der Antwortzuordnung; keine Medienfreigabe oder Versandfreigabe. Akzeptierte SFV-Mitglieder zählen auch ohne separate aktive Mitgliedschaft.</p>
     {!busy&&state==="COMPLETE"&&runSummary.automatic>0&&mode==="read"&&<Button type="button" onClick={()=>void inspect(false,"bind")}>Eindeutige CSV-Antwortkontakte übernehmen (kein Versand)</Button>}
    </>}
   </div>}
  </div>}
  {summary.held>0&&<div className="space-y-2 rounded-xl border border-[var(--border)] p-4">
   <h3 className="font-semibold">Details der Klärungsfälle</h3>
   <p>Davon {summary.contactExceptions} mit fehlenden oder widersprüchlichen Angaben und {summary.routingExceptions} mit vorhandenen Kontakten, deren Antwortzuordnung nicht freigegeben ist.</p>
   <div className={s.tools}>
    <Button type="button" variant="secondary" disabled={busy} onClick={()=>{select("route-held");setSearch("");}}>Offene Fälle anzeigen</Button>
    {summary.routingExceptions>0&&<Button type="button" variant="secondary" disabled={busy} onClick={()=>{select("route-held-routing");setSearch("");}}>Nur Antwortzuordnung prüfen ({summary.routingExceptions})</Button>}
   </div>
   {filter.startsWith("route-held")&&<ul aria-label="Klärungsgründe">{Object.entries(campaignContactSummary(visible.flatMap(e=>latest.get(e.id)?[latest.get(e.id)!]:[])).reasons).sort((a,b)=>(b[1]??0)-(a[1]??0)).map(([reason,count])=><li key={reason}>{count} · {CONTACT_HOLD_LABELS[reason as keyof typeof CONTACT_HOLD_LABELS]}</li>)}</ul>}
  </div>}
  {canBulkReview&&tenantId&&<details className="rounded-xl border border-[var(--border)] p-4">
   <summary className="font-semibold">Aufbewahrung · Bestandsprüfung</summary>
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
  <ul>{visible.slice(index*25,index*25+25).map(e=><li key={e.id}>
   <Link prefetch={false} className={s.person} href={"/dashboard/persons/"+encodeURIComponent(e.id)}>
    <strong>{e.name}</strong>
    <span data-alert={held(e)}>{e.group}{held(e)?" · "+CONTACT_HOLD_LABELS[latest.get(e.id)?.holdReason??(latest.get(e.id)?.eligibility==="POLICY_UNAVAILABLE"?"POLICY_UNAVAILABLE":"ROUTE_NOT_CONFIRMED")]:""}</span><b aria-hidden>›</b>
   </Link>
  </li>)}</ul>
  {!visible.length&&<p>{!entries.length?"Keine aktiven Personen.":filter.startsWith("route-held")&&!query?"Keine offenen Klärungsfälle.":"Keine Treffer. Ändere den Namen oder den Filter."}</p>}
  {pages>1&&<div className={s.tools}>
   <button type="button" disabled={!index} onClick={()=>setPage(index-1)}>Zurück</button>
   <span aria-live="polite">Seite {index+1} von {pages}</span>
   <button type="button" disabled={index+1>=pages} onClick={()=>setPage(index+1)}>Weiter</button>
  </div>}
 </section>;
}