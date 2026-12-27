"use client";
import type { SceStatusTone } from "@/lib/design-system/status-tone";
import {SwitchToggle} from "@/components/ui/SwitchToggle";
import {useRef,useState} from "react";
import {useRouter} from "next/navigation";
import {Button} from "@/components/ui/Button";
import {PersonAvatar} from "@/components/shared/PersonAvatar";
import {decidePersonConsentReview,readPersonConsentReviews,readPersonConsentRecipientPlan} from "@/app/(admin)/dashboard/persons/consent-review-actions";
import s from "./ConsentForm.module.css";
type Data=Extract<Awaited<ReturnType<typeof readPersonConsentReviews>>,{ok:true}>;
const reasons:Record<string,string>={NAME_REVIEW:"Name prüfen",AUTHORITY_UNCERTAIN:"Vertretungsberechtigung klären",OBJECTION_REVIEW:"Bekannten Einwand klären",RESPONDER_REVIEW:"Antwortende Person prüfen",SUBJECT_RIGHTS_REVIEW:"Rechte der betroffenen Person prüfen",OPEN_REVIEW:"Weiterer Prüfbedarf"};
export function ConsentAuthorityReviewList(props:{personId:string;initial:Data}){
 return <PersonReviewList key={props.personId+":"+props.initial.items.map(item=>item.id+":"+item.expectedSequence+":"+item.selfReview).join("|")} {...props}/>;
}
function PersonReviewList({personId,initial}:{personId:string;initial:Data}){
 const router=useRouter();
 const [recipientStatus,setRecipientStatus]=useState<{text:string;tone:SceStatusTone}|null>(null);
 const [data,setData]=useState<Data|null>(initial),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const flight=useRef(false);
 async function reload(message=""){
  if(flight.current)return;
  flight.current=true;setBusy(true);setError(message);setRecipientStatus(null);setData(null);
  try{const r=await readPersonConsentReviews(personId);if(r.ok){setData(r);router.refresh();}else setError("Die Prüfungen konnten nicht geladen werden. Bitte Berechtigungen prüfen.");}catch{setError("Die Prüfungen konnten nicht geladen werden. Bitte erneut versuchen.");}finally{flight.current=false;setBusy(false);}
 }
 async function checkRecipients(){
  if(flight.current)return;
  flight.current=true;setBusy(true);setRecipientStatus(null);
  try{
   const result=await readPersonConsentRecipientPlan(personId);
   if(result.ok)setRecipientStatus(result.noResponder?{text:"Noch keine zugeordnete antwortende Person. Importzuordnung prüfen.",tone:"waiting"}:{text:result.ready+" Kontaktzuordnungen sind für die Einladungsvorbereitung geeignet; "+result.held+" benötigen Klärung. Es wurde nichts versendet.",tone:result.held||!result.ready?"waiting":"success"});
   else setRecipientStatus({text:"Keine Prüfung möglich. Bitte Berechtigungen und freigegebene Medienvorlage prüfen.",tone:"waiting"});
  }catch{setRecipientStatus({text:"Die Kontaktzuordnung konnte nicht geprüft werden.",tone:"danger"});}finally{flight.current=false;setBusy(false);}
 }
 return <section aria-label="Medienfreigaben prüfen" className="min-w-0 space-y-3">
 {data&&data.items.length>0 && <p>Bitte die Vertretungsberechtigung prüfen. Die Bestätigung erteilt noch keine Medienfreigabe.</p>}
 <div className="flex flex-wrap gap-2">
 <Button variant="secondary" className={s.action} disabled={busy} onClick={()=>void reload()}>Aktualisieren</Button>
 <Button variant="secondary" className={s.action} disabled={busy||!data} onClick={checkRecipients}>Einladungskontakte prüfen</Button>
 </div>
 {recipientStatus&&<p role="status"><span data-sce-status-tone={recipientStatus.tone}>{recipientStatus.text}</span></p>}
 {error&&<p role="alert">{error}</p>}
 {busy&&!data&&<p role="status">Prüfungen werden geladen …</p>}
 {data&&(data.items.length===0?<p role="status">Keine offenen Berechtigungsprüfungen.</p>:data.items.map(item=><Review key={item.id+":"+item.expectedSequence} item={item} personId={personId} onSaved={reload}/>))}
 {data?.more&&<p>Weitere Prüfungen sind vorhanden. Nach der Bearbeitung aktualisieren.</p>}
 </section>;
}
function Review({item,personId,onSaved}:{item:Data["items"][number];personId:string;onSaved:(message?:string)=>Promise<void>}){
 const [reason,setReason]=useState(""),[authority,setAuthority]=useState(false),[objection,setObjection]=useState(false),[rights,setRights]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const flight=useRef(false),request=useRef<string|null>(null);
 async function decide(decision:"APPROVED"|"REJECTED"){
 if(flight.current||!reason.trim()||item.selfReview)return;flight.current=true;setBusy(true);setError("");request.current??=crypto.randomUUID();
 try{const r=await decidePersonConsentReview({personId,declarationId:item.id,decision,reason,requestKey:request.current,expectedSequence:item.expectedSequence,resolution:{authorityConfirmed:authority,objectionResolved:objection,subjectRightsSatisfied:rights}});if(r.ok)await onSaved();else await onSaved("Nicht bestätigt. Berechtigung oder Prüfstand hat sich geändert. Bitte die aktualisierte Prüfung ansehen.");}catch{setError("Verbindung unterbrochen. Bitte erneut versuchen.");}finally{flight.current=false;setBusy(false);}}
 function changed(){request.current=null;}
 return <fieldset className={s.purpose} disabled={busy}><legend><PersonAvatar name={item.name} size={24}/> {item.name}</legend>
 <p>Eingegangen: <time dateTime={item.createdAt}>{new Intl.DateTimeFormat("de-CH",{dateStyle:"medium",timeStyle:"short",timeZone:"UTC",hourCycle:"h23"}).format(new Date(item.createdAt))} UTC</time></p>
 <ul>{item.reasons.map(code=><li key={code}>{reasons[code]??"Angaben klären"}</li>)}</ul>
 <details className={s.details}><summary>Abgegebene Erklärung ansehen</summary><dl className={s.review}><div><dt>Unterzeichneter Name</dt><dd>{item.answer.signedName}</dd></div><div><dt>Antwortet</dt><dd>{item.answer.basis==="SELF"?"Für sich selbst":item.answer.basis==="GUARDIAN"?"Als gesetzliche Vertretung":"Berechtigung ungeklärt"}</dd></div><div><dt>Berechtigung bestätigt</dt><dd>{item.answer.authorityConfirmed?"Ja":"Nein"}</dd></div><div><dt>Bekannter Einwand</dt><dd>{item.answer.knownObjection==="NO"?"Nein":item.answer.knownObjection==="YES"?"Ja":"Ungeklärt"}</dd></div><div><dt>Erklärung bewusst abgegeben</dt><dd>{item.answer.intentConfirmed?"Ja":"Nein"}</dd></div></dl></details>
 <div className={s.declarationForm}>
 <SwitchToggle id={item.id+"-authority"} label="Vertretungsberechtigung geprüft und bestätigt" checked={authority} disabled={busy} onChange={value=>{setAuthority(value);changed();}}/>
 <SwitchToggle id={item.id+"-objection"} label="Bekannte Einwände sind geklärt" checked={objection} disabled={busy} onChange={value=>{setObjection(value);changed();}}/>
 <SwitchToggle id={item.id+"-rights"} label="Rechte und Wille der betroffenen Person sind berücksichtigt" checked={rights} disabled={busy} onChange={value=>{setRights(value);changed();}}/>
 <label className={s.formField}>Begründung<textarea className={"fca-input "+s.textInput} maxLength={2000} value={reason} onChange={e=>{setReason(e.target.value);changed();}}/></label></div>
 {item.selfReview&&<p className={s.notice}>Eine andere berechtigte Person muss Ihre eigene Erklärung prüfen.</p>}
 {error&&<p role="alert" className={s.notice}>{error}</p>}
 <div className={s.actions}><Button className={s.action} variant="secondary" disabled={busy||!reason.trim()||item.selfReview} onClick={()=>decide("REJECTED")}>Berechtigung ablehnen</Button>
 <Button className={s.action} disabled={busy||!reason.trim()||!authority||!objection||!rights||item.selfReview} onClick={()=>decide("APPROVED")}>Berechtigung bestätigen</Button></div>
 </fieldset>;
}
