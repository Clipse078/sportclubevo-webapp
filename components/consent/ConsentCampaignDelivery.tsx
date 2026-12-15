"use client";
import {useRef,useState} from "react";
import {Button} from "@/components/ui/Button";
import {SwitchToggle} from "@/components/ui/SwitchToggle";
import {PersonAvatar} from "@/components/shared/PersonAvatar";
import {prepareConsentCampaign,readConsentCampaignQueue,approveConsentCampaign,sendConsentCampaignBatch,listConsentCampaigns} from "@/app/(admin)/dashboard/persons/consent-campaign-actions";
import type {buildCampaignRecipientReview} from "@/lib/consent/campaign-recipient-review";
import s from "./ConsentForm.module.css";
type Queue=Extract<Awaited<ReturnType<typeof readConsentCampaignQueue>>,{ok:true}>;
const statuses:Record<string,string>={PREPARED:"Vorbereitet",SENDING:"Versand läuft",UNCERTAIN:"Zustellung ungeklärt",SENT:"Versendet",HELD:"Zurückgestellt",EXPIRED:"Abgelaufen",CANCELLED:"Abgebrochen"};
export function ConsentCampaignDelivery({review,selection}:{review:ReturnType<typeof buildCampaignRecipientReview>|null;selection:string[]}){
 const [data,setData]=useState<Queue|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[confirmed,setConfirmed]=useState(false),[recent,setRecent]=useState<{campaignKey:string;createdAt:string}[]>([]);
 const request=useRef<string|null>(null),flight=useRef(false);
 async function work(action:()=>Promise<Awaited<ReturnType<typeof readConsentCampaignQueue>>>){
  if(flight.current)return;flight.current=true;setBusy(true);setError("");setConfirmed(false);
  try{const r=await action();if(r.ok)setData(r);else setError("Nicht ausgeführt. Bitte den Prüfstand aktualisieren. Falls die Vorbereitung noch nicht verfügbar ist, wenden Sie sich an die Vereinsadministration.");}catch{setError("Verbindung unterbrochen. Bitte aktualisieren oder denselben Schritt erneut versuchen.");}finally{flight.current=false;setBusy(false);}
 }
 async function prepare(){if(!review)return;request.current??=crypto.randomUUID();const campaignKey=request.current;await work(()=>prepareConsentCampaign({campaignKey,selection,expectedFingerprint:review.fingerprint}));}
 async function loadRecent(){if(flight.current)return;flight.current=true;setBusy(true);setError("");try{const r=await listConsentCampaigns();if(r.ok)setRecent(r.items);else setError("Vorbereitete Einladungen konnten nicht geladen werden.");}catch{setError("Vorbereitete Einladungen konnten nicht geladen werden.");}finally{flight.current=false;setBusy(false);}}
 const pending=data?.queue.items.filter(item=>["PREPARED","UNCERTAIN","SENDING"].includes(item.state))??[],approved=!!data&&pending.length>0&&pending.every(item=>item.reviewed),canApprove=!!data&&data.queue.items.some(item=>item.state!=="SENT")&&data.queue.items.every(item=>["PREPARED","UNCERTAIN","SENT"].includes(item.state));
 return <section className={s.declarationForm} aria-label="Einladungen vorbereiten und versenden">
 <h3>Einladungen vorbereiten</h3><p>Die Vorbereitung speichert persönliche Einladungen ohne Versand. Zurückgestellte Kontakte bleiben ausgenommen. Prüfen Sie anschliessend die tatsächlichen Empfänger und geben Sie den Versand separat frei.</p>
 <div className={s.actions}>{review&&<Button className={s.action} disabled={busy||review.ready<1||review.ready>25} onClick={prepare}>Einladungen vorbereiten ({review.ready})</Button>}<Button variant="secondary" className={s.action} disabled={busy} onClick={loadRecent}>Letzte Vorbereitungen laden</Button></div>
 {review&&review.ready>25&&<p>Bitte weniger Personen auswählen: Pro Vorbereitung sind höchstens 25 Einladungskontakte möglich.</p>}
 {recent.length>0&&<div className={s.actions}>{recent.map(item=><Button key={item.campaignKey} variant="secondary" className={s.action} disabled={busy} onClick={()=>work(()=>readConsentCampaignQueue(item.campaignKey))}>Vorbereitung {new Intl.DateTimeFormat("de-CH",{dateStyle:"short",timeStyle:"short",timeZone:"UTC",hourCycle:"h23"}).format(new Date(item.createdAt))} UTC · {item.campaignKey.slice(0,8)}</Button>)}</div>}
 {error&&<p role="alert">{error}</p>}{busy&&<p role="status">Einladungen werden bearbeitet …</p>}
 {data&&<div aria-live="polite"><h3>Empfänger vor dem Versand prüfen</h3><p>Vorbereitung {data.campaignKey.slice(0,8)} · {data.queue.items.filter(item=>item.state==="SENT").length} von {data.queue.items.length} versendet.</p>
 {data.queue.items.map(item=><article key={item.id} className={s.purpose}><div className="flex items-center gap-2"><PersonAvatar name={item.subject.name} imageUrl={item.subject.imageUrl} size={24}/><strong className="break-words">{item.subject.name}</strong></div><div className="flex items-center gap-2"><PersonAvatar name={item.responder.name} imageUrl={item.responder.imageUrl} size={24}/><span className="break-words">{item.responder.name}</span></div>{item.email&&<p className="break-all">{item.email}</p>}<p>{statuses[item.state]??"Status prüfen"}</p></article>)}
 <Button variant="secondary" className={s.action} disabled={busy} onClick={()=>work(()=>readConsentCampaignQueue(data.campaignKey))}>Prüfstand aktualisieren</Button>
 {canApprove&&<><SwitchToggle id="consent-campaign-send-review" label="Ich habe die aufgeführten Empfänger geprüft und möchte diese Einladungen freigeben." checked={confirmed} disabled={busy} onChange={setConfirmed}/><Button variant="secondary" className={s.action} disabled={busy||!confirmed} onClick={()=>work(()=>approveConsentCampaign({campaignKey:data.campaignKey,expectedFingerprint:data.queue.fingerprint,confirmed:true}))}>Versand freigeben</Button></>}
 {approved&&<p>Diese Empfängerliste ist für 30 Minuten freigegeben. Die Freigabe erteilt keine Medienzustimmung.</p>}
 {!data.sendingEnabled&&<p>Der Versand ist noch nicht aktiviert.</p>}
 <Button className={s.action} disabled={busy||!approved||!data.sendingEnabled} onClick={()=>work(()=>sendConsentCampaignBatch({campaignKey:data.campaignKey,expectedFingerprint:data.queue.fingerprint}))}>Jetzt bis zu {Math.min(5,pending.length)} Einladungen senden</Button>
 </div>}
 </section>;
}
