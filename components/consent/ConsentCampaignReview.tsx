"use client";
import {DispatchCenter,type Recipient} from "./DispatchCenter";
import type {MailState} from "@/lib/consent/initial-invitation-status";
import {ConsentCampaignDelivery} from "./ConsentCampaignDelivery";
import {ConsentSelfContactReview} from "./ConsentSelfContactReview";
import {useEffect,useRef,useState} from "react";
import {readConsentReviewDirectory} from "@/app/(admin)/dashboard/persons/consent-review-directory-actions";
import type {CampaignDirectoryPage} from "@/lib/consent/campaign-review-directory";
import {Button} from "@/components/ui/Button";
import {Card} from "@/components/ui/Card";
import {SwitchToggle} from "@/components/ui/SwitchToggle";
import {PersonAvatar} from "@/components/shared/PersonAvatar";
import {reviewConsentCampaignRecipients} from "@/app/(admin)/dashboard/persons/consent-campaign-actions";
import type {CampaignReviewPerson} from "@/lib/consent/campaign-recipient-review";
import s from "./ConsentForm.module.css";
type Result=Extract<Awaited<ReturnType<typeof reviewConsentCampaignRecipients>>,{ok:true}>;
const reasons:Record<string,string>={NO_RESPONDER:"Antwortende Person fehlt. Bitte die Importzuordnung prüfen.",INACTIVE:"Kontakt ist nicht aktiv.",AUTHORITY_REVIEW:"Vertretungsberechtigung oder Einwand zuerst klären.",EMAIL_MISSING:"E-Mail-Adresse fehlt.",EMAIL_INVALID:"E-Mail-Adresse prüfen.",EMAIL_CONFLICT:"E-Mail-Adresse und antwortende Person klären."};
const labels:Record<MailState,string>={NEW:"Noch nicht versendet",PENDING:"Vorbereitet / läuft",CHECK:"Versand prüfen",SENT:"Versendet",ANSWERED:"Antwort vorhanden"};
export function ConsentCampaignReview({persons,showHistory=false,remoteDirectory=false}:{persons:Recipient[];showHistory?:boolean;remoteDirectory?:boolean}){
 if(showHistory)return <DispatchCenter people={persons} renderBatch={rows=><Batch persons={rows} showHistory/>}/>;
 return <Batch persons={persons} remoteDirectory={remoteDirectory}/>;
}
function Batch({persons,showHistory=false,remoteDirectory=false}:{persons:(CampaignReviewPerson&{mail?:MailState})[];showHistory?:boolean;remoteDirectory?:boolean}){
 const [scope,setScope]=useState<MailState|"ALL">(showHistory?"NEW":"ALL");
 const fresh=persons.filter(p=>p.mail==="NEW");
 const [open,setOpen]=useState(false),[query,setQuery]=useState(""),[page,setPage]=useState(0),[selected,setSelected]=useState<string[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(""),[result,setResult]=useState<Result|null>(null);
 const flight=useRef(false);
 // A different query/page never renders the old response. Ignore responses
 // after close, filter change or unmount; keep explicitly selected IDs across
 // pages and let the existing review action re-authorize them before any work.
 const [retry,setRetry]=useState(0);
 const [directory,setDirectory]=useState<{key:string;data:CampaignDirectoryPage|null}|null>(null);
 const directoryQuery=query.trim();
 const directoryKey=JSON.stringify([directoryQuery,page,retry]);
 useEffect(()=>{
  if(!remoteDirectory||!open)return;
  let current=true;
  const timer=setTimeout(async()=>{
   try{
    const response=await readConsentReviewDirectory({query:directoryQuery,page});
    if(!current)return;
    setDirectory({key:directoryKey,data:response.ok?response:null});
    if(!response.ok){setSelected([]);setResult(null);}
   }catch{
    if(current){setDirectory({key:directoryKey,data:null});setSelected([]);setResult(null);}
   }
  },directoryQuery?180:0);
  return()=>{current=false;clearTimeout(timer);};
 },[remoteDirectory,open,directoryQuery,page,directoryKey]);
 const resolved=remoteDirectory&&directory?.key===directoryKey?directory:null;
 const directoryLoading=remoteDirectory&&!resolved;
 const directoryFailed=remoteDirectory&&resolved!==null&&!resolved.data;
 const filtered=remoteDirectory?[]:persons.filter(p=>(scope==="ALL"||p.mail===scope)&&p.name.toLocaleLowerCase("de").includes(query.trim().toLocaleLowerCase("de")));
 const pages=remoteDirectory?resolved?.data?.pages??1:Math.max(1,Math.ceil(filtered.length/25));
 const currentPage=remoteDirectory?resolved?.data?.page??page:Math.min(page,pages-1);
 const visible:(CampaignReviewPerson&{mail?:MailState})[]=remoteDirectory?resolved?.data?.rows??[]:filtered.slice(currentPage*25,(currentPage+1)*25);
 const selectionUnavailable=directoryLoading||directoryFailed;
 function choose(id:string,checked:boolean){if(busy)return;setResult(null);setError("");setSelected(previous=>checked?[...previous,id]:previous.filter(p=>p!==id));}
 async function review(){if(flight.current||!selected.length)return;flight.current=true;setBusy(true);setResult(null);setError("");try{const r=await reviewConsentCampaignRecipients(selected);if(r.ok)setResult(r);else setError("Die Prüfung ist nicht möglich. Bitte die Kontaktberechtigung, aktive Personen und eine eindeutig freigegebene Medienvorlage prüfen.");}catch{setError("Verbindung unterbrochen. Bitte erneut prüfen.");}finally{flight.current=false;setBusy(false);}}
 return <section className={s.root} aria-label="Einladungskontakte für Medienfreigaben"><Card className={s.sheet}>
 <h2>Medienfreigaben · Einladungen</h2><p>Prüfen Sie die Einladungskontakte für Bilder und Videos. Importierte Adressen sind erst mit einer geprüften Antwortzuordnung für Einladungen geeignet. Diese Prüfung versendet keine E-Mails.</p>
 {showHistory&&<a className="inline-block underline font-semibold" href="#consent-contact-review">Gesamte Kontaktliste gesammelt prüfen</a>}
 {showHistory&&<div className="my-4 space-y-3 rounded-xl border border-[var(--border)] p-4">
  <h3 className="text-lg font-semibold">Ersteinladungen · {fresh.length} noch nicht versendet</h3>
  <p className="text-sm">Pro Mitglied zählt der bisherige Versand im Verein, auch an Eltern. Versand ist kein Zustellnachweis. Kontakte werden vor der Vorbereitung geprüft.</p>
  <div className={s.actions}>
   <Button disabled={busy||!fresh.length} onClick={()=>{setScope("NEW");setQuery("");setPage(0);setOpen(true);setSelected(fresh.slice(0,25).map(p=>p.id));setResult(null);setError("");}}>Erste {Math.min(25,fresh.length)} zur Einzelprüfung auswählen</Button>
   <Button variant="secondary" disabled={busy} onClick={()=>window.location.reload()}>Versandstand aktualisieren</Button>
  </div>
 </div>}
 <Button variant="secondary" className={s.action} onClick={()=>{setOpen(!open);if(remoteDirectory){setDirectory(null);setPage(0);}setResult(null);setSelected([]);setError("");}} disabled={busy} aria-expanded={open} aria-controls="consent-campaign-review">{open?"Kontaktprüfung schliessen":"Einladungskontakte prüfen"}</Button>
 {open&&<div id="consent-campaign-review" className={s.declarationForm}>
 {showHistory&&<>
  <label className={s.formField}>Versandstatus
   <select className="w-full rounded-xl border p-3" value={scope} disabled={busy} onChange={e=>{setScope(e.target.value as typeof scope);setSelected([]);setPage(0);setResult(null);setError("");}}>
    <option value="ALL">Alle Personen ({persons.length})</option>
    {(Object.keys(labels) as MailState[]).map(key=><option key={key} value={key}>{labels[key]} ({persons.filter(p=>p.mail===key).length})</option>)}
   </select>
  </label>
  {scope!=="NEW"&&<p>Nur Kontaktprüfung. Für neue Einladungen «Noch nicht versendet» wählen. Für offene Antworten die Erinnerung der ursprünglichen Vorbereitung verwenden.</p>}
 </>}
 <label className={s.formField}>Aktive Personen suchen<input className={"fca-input "+s.textInput} type="search" maxLength={180} value={query} disabled={busy} onChange={e=>{setQuery(e.target.value);setPage(0);}}/></label>
 {showHistory&&scope==="NEW"&&visible.length>0&&<Button variant="secondary" disabled={busy} onClick={()=>{setSelected(visible.map(p=>p.id));setResult(null);setError("");}}>Diese Seite auswählen ({visible.length})</Button>}
 <p>Einzelgruppe: maximal 25 Personen für die Versandvorbereitung auswählen. {selected.length} ausgewählt.</p>
 {directoryLoading&&<p role="status">Personen werden geladen …</p>}
 {directoryFailed&&<div role="alert"><p>Die Personen konnten nicht geladen werden. Bitte Berechtigung und Verbindung prüfen.</p><Button variant="secondary" onClick={()=>setRetry(r=>r+1)}>Erneut versuchen</Button></div>}
 {!selectionUnavailable&&visible.length===0&&<p role="status">Keine passenden aktiven Personen.</p>}
 {visible.map(p=><div key={p.id} className={s.purpose}><div className="flex min-w-0 items-center gap-2"><PersonAvatar name={p.name} imageUrl={p.imageUrl} size={24}/><span className="break-words">{p.name}{showHistory&&p.mail&&<small className="block text-sm font-normal">{labels[p.mail]}</small>}</span></div><SwitchToggle id={"campaign-select-"+p.id} label={p.name+" prüfen"} checked={selected.includes(p.id)} disabled={busy||(!selected.includes(p.id)&&selected.length>=25)} onChange={value=>choose(p.id,value)}/></div>)}
 <div className={s.actions}><Button variant="secondary" disabled={busy||selectionUnavailable||currentPage===0} onClick={()=>setPage(currentPage-1)}>Zurück</Button><span>{!selectionUnavailable?`Seite ${currentPage+1} von ${pages}`:"Seite wird geladen"}</span><Button variant="secondary" disabled={busy||selectionUnavailable||currentPage+1>=pages} onClick={()=>setPage(currentPage+1)}>Weiter</Button></div>
 <div className={s.actions}><Button className={s.action} disabled={busy||selectionUnavailable||selected.length===0} onClick={review}>{busy?"Kontakte werden geprüft …":"Ausgewählte Kontakte prüfen"}</Button><Button variant="secondary" className={s.action} disabled={busy||selected.length===0} onClick={()=>{setSelected([]);setResult(null);setError("");}}>Auswahl leeren</Button></div>
 {error&&<p role="alert">{error}</p>}
 {result&&!selectionUnavailable&&<div aria-live="polite"><h3>Ergebnis der Kontaktprüfung</h3><p>{result.review.subjectCount} Personen · {result.review.ready} geeignete Kontakte · {result.review.held} Zuordnungen benötigen Klärung.</p><p>Es wurde nichts versendet. Diese Momentaufnahme bestätigt keine Vertretungsberechtigung und keine Medienfreigabe.</p>
 {result.contactCoverage?.state==="REVIEWED"&&<p>Letzter abgeschlossener Kontaktdatenimport: {result.contactCoverage.known} bekannte Person-E-Mail-Paare · {result.contactCoverage.covered} mit geeigneter Antwortzuordnung · {result.contactCoverage.unverified} ohne geeignete Antwortzuordnung · {result.contactCoverage.notInReview} ausgewählte Personen nicht in dieser Prüfung enthalten.</p>}
 {result.contactCoverage?.state==="UNAVAILABLE"&&<p>Die Abdeckung der bekannten Importadressen ist nicht prüfbar. Eine aktuelle, abgeschlossene Kontaktdatenprüfung ist erforderlich.</p>}
 {result.review.rows.map((row,index)=><article key={JSON.stringify([row.subject.id,row.responder?.id??""])} className={s.purpose}><div className="flex min-w-0 items-center gap-2"><PersonAvatar name={row.subject.name} imageUrl={row.subject.imageUrl} size={24}/><strong className="break-words">{row.subject.name}</strong></div>
 {row.responder&&<div className="flex min-w-0 items-center gap-2"><PersonAvatar name={row.responder.name} imageUrl={row.responder.imageUrl} size={24}/><span className="break-words">Antwortende Person: {row.responder.name}</span></div>}
 {row.state==="READY"?<p className="break-all">Einladungskontakt: {row.email}</p>:<p>Zurückgestellt: {reasons[row.reason??""]??"Kontaktzuordnung prüfen."}</p>}
 {result.canReviewSelf&&result.review.rows.findIndex(r=>r.subject.id===row.subject.id)===index&&<ConsentSelfContactReview personId={row.subject.id} name={row.subject.name} templateVersionId={result.review.templateVersionId} wordingHash={result.review.wordingHash} isSelf={row.subject.id===row.responder?.id} onReviewed={()=>void review()}/>}</article>)}
 </div>}
 <div hidden={selectionUnavailable}><ConsentCampaignDelivery key={result?.review.fingerprint??"empty"} review={showHistory&&scope!=="NEW"?null:result?.review??null} selection={selected} firstOnly={showHistory}/></div>
 </div>}
 </Card></section>;
}
