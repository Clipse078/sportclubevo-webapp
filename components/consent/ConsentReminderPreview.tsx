"use client";
import {useRef,useState} from "react";
import {Button} from "@/components/ui/Button";
import {PersonAvatar} from "@/components/shared/PersonAvatar";
import {previewConsentCampaignReminders} from "@/app/(admin)/dashboard/persons/consent-campaign-actions";
import s from "./ConsentForm.module.css";
type Preview=Extract<Awaited<ReturnType<typeof previewConsentCampaignReminders>>,{ok:true}>;
const reasons:Record<string,string>={PARTIAL_RESPONSE:"Vorhandene Antworten zuerst prüfen.",INVITATION_REVOKED:"Einladung oder Medienvorlage ist nicht mehr aktiv.",ORIGINAL_NOT_CONFIRMED_SENT:"Die ursprüngliche Einladung wurde noch nicht erfolgreich zum Versand übergeben.",INACTIVE:"Person oder Kontakt ist nicht aktiv.",RELATIONSHIP_REVIEW:"Kontaktzuordnung zuerst klären.",AUTHORITY_REVIEW:"Berechtigung oder Einwand zuerst klären.",CONTACT_REVIEW:"E-Mail-Adresse zuerst prüfen."};
export function ConsentReminderPreview({campaignKey}:{campaignKey:string}){
 const [result,setResult]=useState<Preview|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");const flight=useRef(false);
 async function load(){if(flight.current)return;flight.current=true;setBusy(true);setError("");setResult(null);try{const r=await previewConsentCampaignReminders(campaignKey);if(r.ok)setResult(r);else setError("Antwortstatus konnte nicht geprüft werden. Bitte Berechtigung, Einladungen und Medienvorlage prüfen.");}catch{setError("Verbindung unterbrochen. Bitte erneut prüfen.");}finally{flight.current=false;setBusy(false);}}
 return <section className={s.declarationForm} aria-label="Antwortstatus für Erinnerungen"><h3>Antwortstatus für Erinnerungen</h3><p>Prüfen Sie, welche Kontakte noch nicht geantwortet haben. Eine Zustimmung und eine Ablehnung gelten beide als Antwort. Diese Prüfung versendet keine Erinnerungen.</p><Button variant="secondary" className={s.action} disabled={busy} onClick={load}>{busy?"Antwortstatus wird geprüft …":"Antwortstatus prüfen"}</Button>
 {error&&<p role="alert">{error}</p>}{result&&<div aria-live="polite"><p>{result.preview.counts.candidates} Kontakte ohne Antwort · {result.preview.counts.answered} beantwortet · {result.preview.counts.held} zu klären.</p>
 {result.preview.rows.map(row=><article key={row.deliveryId} className={s.purpose}><div className="flex min-w-0 items-center gap-2"><PersonAvatar name={row.subject.name} imageUrl={row.subject.imageUrl} size={24}/><strong className="break-words">{row.subject.name}</strong></div><div className="flex min-w-0 items-center gap-2"><PersonAvatar name={row.responder.name} imageUrl={row.responder.imageUrl} size={24}/><span className="break-words">{row.responder.name}</span></div>
 {row.status==="CANDIDATE"?<><p className="break-all">Noch keine Antwort · {row.email}</p>{row.renewalRequired&&<p>Der Link muss vor einer Erinnerung erneuert werden.</p>}</>:row.status==="ANSWERED"?<p>Antwort liegt vor · keine Erinnerung.</p>:<p>Zurückgestellt: {reasons[row.reason]??"Einladung zuerst prüfen."}</p>}
 </article>)}</div>}
 </section>;
}
