"use client";
import {ConsentCampaignDelivery} from "./ConsentCampaignDelivery";
import {ConsentSelfContactReview} from "./ConsentSelfContactReview";
import {useRef,useState} from "react";
import {Button} from "@/components/ui/Button";
import {Card} from "@/components/ui/Card";
import {SwitchToggle} from "@/components/ui/SwitchToggle";
import {PersonAvatar} from "@/components/shared/PersonAvatar";
import {reviewConsentCampaignRecipients} from "@/app/(admin)/dashboard/persons/consent-campaign-actions";
import type {CampaignReviewPerson} from "@/lib/consent/campaign-recipient-review";
import s from "./ConsentForm.module.css";
type Result=Extract<Awaited<ReturnType<typeof reviewConsentCampaignRecipients>>,{ok:true}>;
const reasons:Record<string,string>={NO_RESPONDER:"Antwortende Person fehlt. Bitte die Importzuordnung prüfen.",INACTIVE:"Kontakt ist nicht aktiv.",AUTHORITY_REVIEW:"Vertretungsberechtigung oder Einwand zuerst klären.",EMAIL_MISSING:"E-Mail-Adresse fehlt.",EMAIL_INVALID:"E-Mail-Adresse prüfen.",EMAIL_CONFLICT:"E-Mail-Adresse und antwortende Person klären."};
export function ConsentCampaignReview({persons}:{persons:CampaignReviewPerson[]}){
 const [open,setOpen]=useState(false),[query,setQuery]=useState(""),[page,setPage]=useState(0),[selected,setSelected]=useState<string[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(""),[result,setResult]=useState<Result|null>(null);
 const flight=useRef(false);
 const filtered=persons.filter(p=>p.name.toLocaleLowerCase("de").includes(query.trim().toLocaleLowerCase("de"))),pages=Math.max(1,Math.ceil(filtered.length/25)),currentPage=Math.min(page,pages-1),visible=filtered.slice(currentPage*25,(currentPage+1)*25);
 function choose(id:string,checked:boolean){if(busy)return;setResult(null);setError("");setSelected(previous=>checked?[...previous,id]:previous.filter(p=>p!==id));}
 async function review(){if(flight.current||!selected.length)return;flight.current=true;setBusy(true);setResult(null);setError("");try{const r=await reviewConsentCampaignRecipients(selected,true);if(r.ok)setResult(r);else setError("Die Prüfung ist nicht möglich. Bitte die Kontaktberechtigung, aktive Personen und eine eindeutig freigegebene Medienvorlage prüfen.");}catch{setError("Verbindung unterbrochen. Bitte erneut prüfen.");}finally{flight.current=false;setBusy(false);}}
 return <section className={s.root} aria-label="Einladungskontakte für Medienfreigaben"><Card className={s.sheet}>
 <h2>Medienfreigaben · Einladungen</h2><p>Prüfen Sie die Einladungskontakte für Bilder und Videos. Importierte Adressen sind erst mit einer geprüften Antwortzuordnung für Einladungen geeignet. Diese Prüfung versendet keine E-Mails.</p>
 <Button variant="secondary" className={s.action} onClick={()=>{setOpen(!open);setResult(null);setSelected([]);setError("");}} disabled={busy} aria-expanded={open} aria-controls="consent-campaign-review">{open?"Kontaktprüfung schliessen":"Einladungskontakte prüfen"}</Button>
 {open&&<div id="consent-campaign-review" className={s.declarationForm}>
 <label className={s.formField}>Aktive Personen suchen<input className={"fca-input "+s.textInput} type="search" maxLength={180} value={query} disabled={busy} onChange={e=>{setQuery(e.target.value);setPage(0);}}/></label>
 <p>Bis zu 25 Personen pro Prüfung auswählen. {selected.length} ausgewählt.</p>
 {visible.length===0&&<p role="status">Keine passenden aktiven Personen.</p>}
 {visible.map(p=><div key={p.id} className={s.purpose}><div className="flex min-w-0 items-center gap-2"><PersonAvatar name={p.name} imageUrl={p.imageUrl} size={24}/><span className="break-words">{p.name}</span></div><SwitchToggle id={"campaign-select-"+p.id} label={p.name+" prüfen"} checked={selected.includes(p.id)} disabled={busy||(!selected.includes(p.id)&&selected.length>=25)} onChange={value=>choose(p.id,value)}/></div>)}
 <div className={s.actions}><Button variant="secondary" disabled={busy||currentPage===0} onClick={()=>setPage(currentPage-1)}>Zurück</Button><span>Seite {currentPage+1} von {pages}</span><Button variant="secondary" disabled={busy||currentPage+1>=pages} onClick={()=>setPage(currentPage+1)}>Weiter</Button></div>
 <div className={s.actions}><Button className={s.action} disabled={busy||selected.length===0} onClick={review}>{busy?"Kontakte werden geprüft …":"Ausgewählte Kontakte prüfen"}</Button><Button variant="secondary" className={s.action} disabled={busy||selected.length===0} onClick={()=>{setSelected([]);setResult(null);setError("");}}>Auswahl leeren</Button></div>
 {error&&<p role="alert">{error}</p>}
 {result&&<div aria-live="polite"><h3>Ergebnis der Kontaktprüfung</h3><p>{result.review.subjectCount} Personen · {result.review.ready} geeignete Kontakte · {result.review.held} Zuordnungen benötigen Klärung.</p><p>Es wurde nichts versendet. Diese Momentaufnahme bestätigt keine Vertretungsberechtigung und keine Medienfreigabe.</p>
 {result.contactCoverage?.state==="REVIEWED"&&<p>Letzter abgeschlossener Kontaktdatenimport: {result.contactCoverage.known} bekannte Person-E-Mail-Paare · {result.contactCoverage.covered} mit geeigneter Antwortzuordnung · {result.contactCoverage.unverified} ohne geeignete Antwortzuordnung · {result.contactCoverage.notInReview} ausgewählte Personen nicht in dieser Prüfung enthalten.</p>}
 {result.contactCoverage?.state==="UNAVAILABLE"&&<p>Die Abdeckung der bekannten Importadressen ist nicht prüfbar. Eine aktuelle, abgeschlossene Kontaktdatenprüfung ist erforderlich.</p>}
 {result.review.rows.map((row,index)=><article key={JSON.stringify([row.subject.id,row.responder?.id??""])} className={s.purpose}><div className="flex min-w-0 items-center gap-2"><PersonAvatar name={row.subject.name} imageUrl={row.subject.imageUrl} size={24}/><strong className="break-words">{row.subject.name}</strong></div>
 {row.responder&&<div className="flex min-w-0 items-center gap-2"><PersonAvatar name={row.responder.name} imageUrl={row.responder.imageUrl} size={24}/><span className="break-words">Antwortende Person: {row.responder.name}</span></div>}
 {row.state==="READY"?<p className="break-all">Einladungskontakt: {row.email}</p>:<p>Zurückgestellt: {reasons[row.reason??""]??"Kontaktzuordnung prüfen."}</p>}
 {result.canReviewSelf&&result.review.rows.findIndex(r=>r.subject.id===row.subject.id)===index&&<ConsentSelfContactReview personId={row.subject.id} name={row.subject.name} templateVersionId={result.review.templateVersionId} wordingHash={result.review.wordingHash} isSelf={row.subject.id===row.responder?.id} onReviewed={()=>void review()}/>}</article>)}
 </div>}
 <ConsentCampaignDelivery key={result?.review.fingerprint??"empty"} review={result?.review??null} selection={selected}/>
 </div>}
 </Card></section>;
}
