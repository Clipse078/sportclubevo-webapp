"use client";
import {useState} from "react";
import {Button} from "@/components/ui/Button";
import {SwitchToggle} from "@/components/ui/SwitchToggle";
import {reviewConsentCampaignSelfContact} from "@/app/(admin)/dashboard/persons/consent-campaign-actions";
import s from "./ConsentForm.module.css";
export function ConsentSelfContactReview({personId,name,templateVersionId,wordingHash,isSelf,onReviewed}:{personId:string;name:string;templateVersionId:string;wordingHash:string;isSelf:boolean;onReviewed:()=>void}){
 const [reason,setReason]=useState(""),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 async function save(){
  if(busy||!reason.trim()||!confirmed)return;setBusy(true);setError("");
  try{const r=await reviewConsentCampaignSelfContact({personId,templateVersionId,wordingHash,reason,confirmed,revoke:isSelf});if(!r.ok)setError("Selbstkontakt konnte nicht aktualisiert werden. Berechtigung, Person und freigegebene Richtlinie prüfen.");else{setConfirmed(false);setReason("");onReviewed();}}catch{setError("Verbindung unterbrochen. Bitte erneut prüfen.");}finally{setBusy(false);}
 }
 return <details className={s.notice}><summary>{isSelf?"Selbstkontakt zurücknehmen":"Selbstkontakt für eigenständig antwortende Person prüfen"}</summary>
  <p>Nur nach Prüfung, dass {name} für sich selbst antworten kann. Die eigene, zu dieser Person gehörende E-Mail wird verwendet. Diese Zuordnung gilt sieben Tage und bestätigt keine Medienfreigabe. Mailboxprüfung, Erklärung und gegebenenfalls Vereinsprüfung bleiben erforderlich.</p>
  <label className={s.formField}>Prüfgrund für {name}<textarea className={s.textInput} maxLength={2000} value={reason} disabled={busy} onChange={e=>{setReason(e.target.value);setConfirmed(false);}}/></label>
  <SwitchToggle id={"self-contact-review-"+personId} label={isSelf?"Ich bestätige die Rücknahme dieses Selbstkontakts.":"Ich habe die eigenständige Antwortberechtigung und den persönlichen Kontakt geprüft."} checked={confirmed} disabled={busy} onChange={setConfirmed}/>
  <Button variant="secondary" disabled={busy||!confirmed||!reason.trim()} onClick={()=>void save()}>{busy?"Wird geprüft …":isSelf?"Selbstkontakt zurücknehmen":"Geprüften Selbstkontakt zuordnen"}</Button>
  {error&&<p role="alert">{error}</p>}
 </details>;
}
