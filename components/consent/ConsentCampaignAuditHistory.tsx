"use client";
import {useRef,useState} from "react";
import {Button} from "@/components/ui/Button";
import {PersonAvatar} from "@/components/shared/PersonAvatar";
import {readConsentCampaignAudit} from "@/app/(admin)/dashboard/persons/consent-campaign-actions";
import s from "./ConsentForm.module.css";
type Item=Extract<Awaited<ReturnType<typeof readConsentCampaignAudit>>,{ok:true}>["items"][number];
const date=(value:string)=>new Intl.DateTimeFormat("de-CH",{dateStyle:"short",timeStyle:"short",timeZone:"UTC",hourCycle:"h23"}).format(new Date(value))+" UTC";
export function ConsentCampaignAuditHistory({campaignKey}:{campaignKey:string}){
 return <CampaignAudit key={campaignKey} campaignKey={campaignKey}/>;
}
function CampaignAudit({campaignKey}:{campaignKey:string}){
 const [items,setItems]=useState<Item[]|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),flight=useRef(false);
 async function load(){
  if(flight.current)return;flight.current=true;setBusy(true);setError("");setItems(null);
  try{const result=await readConsentCampaignAudit(campaignKey);if(result.ok)setItems(result.items);else setError("Der Verlauf konnte nicht geladen werden.");}catch{setError("Der Verlauf konnte nicht geladen werden.");}finally{flight.current=false;setBusy(false);}
 }
 return <details className={s.details}><summary>Freigaben und Abbrüche</summary><p>Die letzten 50 Freigaben und Abbrüche dieser Vorbereitung. Eine Versandfreigabe ist keine Medienzustimmung.</p>
 <Button variant="secondary" className={s.action} disabled={busy} onClick={load}>Verlauf aktualisieren</Button>
 {busy&&<p role="status">Verlauf wird geladen.</p>}{error&&<p role="alert">{error}</p>}
 {items?.length===0&&<p>Für diese Vorbereitung ist noch keine Freigabe oder kein Abbruch protokolliert.</p>}
 {items?.map(item=><article key={item.id} className={s.purpose}><strong>{item.kind==="APPROVED"?"Versand freigegeben":"Unversendete Einladungen abgebrochen"}</strong><div className="flex items-center gap-2"><PersonAvatar name={item.actor.name} imageUrl={item.actor.imageUrl} size={24}/><span className="break-words">{item.actor.name}</span></div><p>{date(item.createdAt)} · {item.deliveryCount} Einladungen</p>{item.validUntil&&<p>Freigabe gültig bis {date(item.validUntil)}</p>}</article>)}
 </details>;
}
