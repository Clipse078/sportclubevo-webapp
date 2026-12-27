"use client";
import { consentDeliveryTone } from "@/lib/design-system/club-workflow-status";
import {ConsentReminderPreview} from "./ConsentReminderPreview";
import {ConsentCampaignAuditHistory} from "./ConsentCampaignAuditHistory";
import {useRef,useState} from "react";
import {Button} from "@/components/ui/Button";
import {SwitchToggle} from "@/components/ui/SwitchToggle";
import {PersonAvatar} from "@/components/shared/PersonAvatar";
import {prepareConsentCampaign,readConsentCampaignQueue,approveConsentCampaign,sendConsentCampaignBatch,listConsentCampaigns,cancelConsentCampaign} from "@/app/(admin)/dashboard/persons/consent-campaign-actions";
import type {buildCampaignRecipientReview} from "@/lib/consent/campaign-recipient-review";
import {selectCampaignApprovalItems,selectCampaignPendingItems,selectReviewedCampaignDeliveryItems} from "@/lib/consent/campaign-queue-selection";
import s from "./ConsentForm.module.css";
type Queue=Extract<Awaited<ReturnType<typeof readConsentCampaignQueue>>,{ok:true}>;
const statuses:Record<string,string>={PREPARED:"Vorbereitet",SENDING:"Versand läuft",UNCERTAIN:"Zustellung ungeklärt",SENT:"Versendet",HELD:"Zurückgestellt",ANSWERED:"Antwort erfasst · kein weiterer Versand",EXPIRED:"Abgelaufen",CANCELLED:"Abgebrochen"};
export function ConsentCampaignDelivery({review,selection,firstOnly=false}:{firstOnly?:boolean;review:ReturnType<typeof buildCampaignRecipientReview>|null;selection:string[]}){
 const [data,setData]=useState<Queue|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[confirmed,setConfirmed]=useState(false),[cancelConfirmed,setCancelConfirmed]=useState(false),[notice,setNotice]=useState(""),[recent,setRecent]=useState<{campaignKey:string;createdAt:string}[]>([]);
 const [resumeKey,setResumeKey]=useState<string|null>(null);
 const generation=useRef(0);
 const request=useRef<string|null>(null),flight=useRef(false),approvalRequest=useRef<{campaignKey:string;fingerprint:string;requestKey:string}|null>(null);
 function hideQueue(key:string|null){generation.current++;setData(null);setRecent([]);setConfirmed(false);setCancelConfirmed(false);setResumeKey(key);}
 async function work(action:()=>Promise<Awaited<ReturnType<typeof readConsentCampaignQueue>>>,key:string){
  if(flight.current)return;generation.current++;flight.current=true;setBusy(true);setError("");setNotice("");setConfirmed(false);setCancelConfirmed(false);
  try{const r=await action();if(r.ok){setData(r);setResumeKey(null);}else{hideQueue(key);setError("Nicht bestätigt. Bitte den Prüfstand erneut laden. Falls die Vorbereitung nicht verfügbar ist, wenden Sie sich an die Vereinsadministration.");}}catch{hideQueue(key);setError("Verbindung unterbrochen. Bitte den Prüfstand erneut laden oder dieselbe Vorbereitung erneut versuchen.");}finally{flight.current=false;setBusy(false);}
 }
 async function prepare(){if(!review)return;request.current??=crypto.randomUUID();const campaignKey=request.current;await work(()=>prepareConsentCampaign({campaignKey,selection,firstOnly,expectedFingerprint:review.fingerprint}),campaignKey);}
 async function approve(){
  if(!data||!confirmed||data.recoveryOnly)return;
  const current=approvalRequest.current;
  if(!current||current.campaignKey!==data.campaignKey||current.fingerprint!==data.queue.fingerprint)approvalRequest.current={campaignKey:data.campaignKey,fingerprint:data.queue.fingerprint,requestKey:crypto.randomUUID()};
  const requestKey=approvalRequest.current!.requestKey;
  await work(async()=>{const result=await approveConsentCampaign({campaignKey:data.campaignKey,expectedFingerprint:data.queue.fingerprint,confirmed:true,requestKey});if(result.ok)approvalRequest.current=null;return result;},data.campaignKey);
 }
 async function loadRecent(){if(flight.current)return;generation.current++;flight.current=true;setBusy(true);setError("");try{const r=await listConsentCampaigns();if(r.ok)setRecent(r.items);else{hideQueue(data?.campaignKey??resumeKey);setError("Vorbereitete Einladungen konnten nicht geladen werden.");}}catch{hideQueue(data?.campaignKey??resumeKey);setError("Vorbereitete Einladungen konnten nicht geladen werden.");}finally{flight.current=false;setBusy(false);}}
 async function cancel(){
  if(!data||!cancelConfirmed||flight.current)return;generation.current++;flight.current=true;setBusy(true);setError("");setNotice("");
  try{const result=await cancelConsentCampaign({campaignKey:data.campaignKey,expectedFingerprint:data.queue.fingerprint,confirmed:true});if(result.ok){request.current=null;setData(null);setResumeKey(null);approvalRequest.current=null;setCancelConfirmed(false);setNotice(result.cancelled+" unversendete Einladungen wurden abgebrochen. Bereits versendete Einladungen bleiben erhalten.");}else{hideQueue(data.campaignKey);setError("Abbruch nicht bestätigt. Einladungen wurden verändert oder eine Zustellung muss zuerst geklärt werden. Bitte den Prüfstand erneut laden.");}}catch{hideQueue(data.campaignKey);setError("Verbindung unterbrochen. Bitte den Prüfstand erneut laden und den Abbruchstatus prüfen.");}finally{flight.current=false;setBusy(false);}
 }
 const renderedGeneration=generation.current;
 const cancellable=!!data&&data.queue.items.some(item=>["PREPARED","HELD","ANSWERED","EXPIRED"].includes(item.state)&&item.attempts===0)&&!data.queue.items.some(item=>["SENDING","UNCERTAIN"].includes(item.state)||item.attempts>0&&!["SENT","CANCELLED"].includes(item.state));
 const pending=data?selectCampaignPendingItems(data.queue.items):[],approved=!!data&&!data.recoveryOnly&&(selectReviewedCampaignDeliveryItems(data.queue.items)?.length??0)>0,canApprove=!!data&&!data.recoveryOnly&&!!selectCampaignApprovalItems(data.queue.items);
 return <section className={s.declarationForm} aria-label="Einladungen vorbereiten und versenden">
 <h3>Einladungen vorbereiten</h3><p>Die Vorbereitung speichert persönliche Einladungen ohne Versand. Zurückgestellte Kontakte bleiben ausgenommen. Prüfen Sie anschliessend die tatsächlichen Empfänger und geben Sie den Versand separat frei.</p>
 <div className={s.actions}>{review&&<Button className={s.action} disabled={busy||(firstOnly&&!!data)||review.ready<1||review.ready>25} onClick={prepare}>Einladungen vorbereiten ({review.ready})</Button>}<Button variant="secondary" className={s.action} disabled={busy} onClick={loadRecent}>Letzte Vorbereitungen laden</Button></div>
 {review&&review.ready>25&&<p>Bitte weniger Personen auswählen: Pro Vorbereitung sind höchstens 25 Einladungskontakte möglich.</p>}
 {recent.length>0&&<div className={s.actions}>{recent.map(item=><Button key={item.campaignKey} variant="secondary" className={s.action} disabled={busy} onClick={()=>work(()=>readConsentCampaignQueue(item.campaignKey),item.campaignKey)}>Vorbereitung {new Intl.DateTimeFormat("de-CH",{dateStyle:"short",timeStyle:"short",timeZone:"UTC",hourCycle:"h23"}).format(new Date(item.createdAt))} UTC · {item.campaignKey.slice(0,8)}</Button>)}</div>}
 {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}{busy&&<p role="status">Einladungen werden bearbeitet …</p>}
 {resumeKey&&!data&&<Button variant="secondary" className={s.action} disabled={busy} onClick={()=>work(()=>readConsentCampaignQueue(resumeKey),resumeKey)}>Prüfstand erneut laden</Button>}
 {data&&<div aria-live="polite"><h3>Empfänger vor dem Versand prüfen</h3>{data.campaignKey.endsWith("-manual")&&<p role="status">Manuelle Erinnerung ohne Wartefrist. Bitte prüfen Sie die Auswahl vor der Freigabe.</p>}<p>Vorbereitung {data.campaignKey.slice(0,8)} · {data.queue.items.filter(item=>item.state==="SENT").length} von {data.queue.items.length} versendet.</p>
 {data.queue.items.map(item=><article key={item.id} className={s.purpose}><div className="flex items-center gap-2"><PersonAvatar name={item.subject.name} imageUrl={item.subject.imageUrl} size={24}/><strong className="break-words">{item.subject.name}</strong></div><div className="flex items-center gap-2"><PersonAvatar name={item.responder.name} imageUrl={item.responder.imageUrl} size={24}/><span className="break-words">{item.responder.name}</span></div>{item.email&&<p className="break-all">{item.email}</p>}<p><span data-sce-status-tone={consentDeliveryTone(item.state)}>{statuses[item.state]??"Status prüfen"}</span></p>{item.providerCheckState==="BLOCKED"&&<p>Der Kontakt wird wegen einer Zustellsperre oder fehlgeschlagenen Zustellung nicht erneut angeschrieben.</p>}{item.providerCheckState==="UNKNOWN"&&<p>Die Zustellung konnte nicht sicher geprüft werden. Es wurde keine weitere E-Mail gesendet. Bitte später erneut versuchen.</p>}</article>)}
 {data.recoveryOnly&&<p role="status">Diese Vorbereitung kann derzeit nur geprüft oder abgebrochen werden. Eine Versandfreigabe ist nicht möglich.</p>}
 {!data.recoveryOnly&&<ConsentReminderPreview key={data.campaignKey} campaignKey={data.campaignKey} parentBusy={busy} onPrepared={queue=>{if(flight.current||generation.current!==renderedGeneration)return;generation.current++;setData(queue);setResumeKey(null);setConfirmed(false);setCancelConfirmed(false);setError("");}} onUnavailable={()=>{if(flight.current||generation.current!==renderedGeneration)return;hideQueue(data.campaignKey);setError("Erinnerung nicht bestätigt. Bitte den Prüfstand erneut laden.");}}/>}
 <Button variant="secondary" className={s.action} disabled={busy} onClick={()=>work(()=>readConsentCampaignQueue(data.campaignKey),data.campaignKey)}>Prüfstand aktualisieren</Button>
 {canApprove&&<><SwitchToggle id="consent-campaign-send-review" label="Ich habe die aufgeführten Empfänger geprüft und möchte diese Einladungen freigeben." checked={confirmed} disabled={busy} onChange={setConfirmed}/><Button variant="secondary" className={s.action} disabled={busy||!confirmed} onClick={approve}>Versand freigeben</Button></>}
 {approved&&<p>Diese Empfängerliste ist für 30 Minuten freigegeben. Die Freigabe erteilt keine Medienzustimmung.</p>}
 {!data.sendingEnabled&&<p>Der Versand ist noch nicht aktiviert.</p>}
 <Button className={s.action} disabled={busy||!approved||!data.sendingEnabled} onClick={()=>work(()=>sendConsentCampaignBatch({campaignKey:data.campaignKey,expectedFingerprint:data.queue.fingerprint}),data.campaignKey)}>Jetzt bis zu {Math.min(5,pending.length)} Einladungen senden</Button>
 {cancellable&&<details className={s.details}><summary>Unversendete Einladungen abbrechen</summary><p>Die noch unversendeten Links werden ungültig. Es werden keine E-Mails versendet. Bereits versendete Einladungen bleiben erhalten.</p><SwitchToggle id="consent-campaign-cancel-review" label="Ich möchte die noch unversendeten Einladungen dieser Vorbereitung verwerfen." checked={cancelConfirmed} disabled={busy} onChange={setCancelConfirmed}/><Button variant="secondary" className={s.action} disabled={busy||!cancelConfirmed} onClick={cancel}>Unversendete Einladungen jetzt abbrechen</Button></details>}
 {data.canReadAudit&&<ConsentCampaignAuditHistory key={data.campaignKey+data.queue.items.map(item=>item.reviewed).join("")} campaignKey={data.campaignKey}/>}
 </div>}
 </section>;
}
