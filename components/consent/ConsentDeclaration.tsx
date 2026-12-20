"use client";
import {useEffect,useId,useRef,useState,type FormEvent} from "react";
import {ConsentSubject} from "./ConsentSubject";
import {Card} from "@/components/ui/Card";
import {Button} from "@/components/ui/Button";
import {SwitchToggle} from "@/components/ui/SwitchToggle";
import type {ConsentAuthorityAnswer,ConsentAuthorityPolicyWording} from "@/lib/consent/authority-policy";
import s from "./ConsentForm.module.css";
export type ConsentDeclarationView={sessionKey:string;expiresAt:string;subjectName:string;responderName:string;policyVersionId:string;policyWordingHash:string;wording:ConsentAuthorityPolicyWording};
export type ConsentDeclarationResult={ok:true;outcome:"ACCEPTED"|"REVIEW_REQUIRED"|"WAITING_REVIEW"|"DECLINED"}|{ok:false};
export function ConsentDeclaration({view,submit,onComplete}:{view:ConsentDeclarationView;submit:(input:{requestKey:string;answer:ConsentAuthorityAnswer})=>Promise<ConsentDeclarationResult>;onComplete:(outcome:Extract<ConsentDeclarationResult,{ok:true}>["outcome"])=>void}){
 return <DeclarationSession key={view.sessionKey+":"+view.policyWordingHash} view={view} submit={submit} onComplete={onComplete}/>;
}
function DeclarationSession({view,submit,onComplete}:{view:ConsentDeclarationView;submit:(input:{requestKey:string;answer:ConsentAuthorityAnswer})=>Promise<ConsentDeclarationResult>;onComplete:(outcome:Extract<ConsentDeclarationResult,{ok:true}>["outcome"])=>void}){
 const id=useId(),inFlight=useRef(false),requestKey=useRef<string|null>(null),alive=useRef(true);
 const [name,setName]=useState(""),[basis,setBasis]=useState<"SELF"|"GUARDIAN"|null>(null),[objection,setObjection]=useState<"NO"|"YES"|null>(null);
 const [authority,setAuthority]=useState(false),[intent,setIntent]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[review,setReview]=useState(false),[expired,setExpired]=useState(false);
 const [privacyRead,setPrivacyRead]=useState(false);
 const deadline=Date.parse(view.expiresAt);
 useEffect(()=>{alive.current=true;const delay=deadline-Date.now();if(!Number.isFinite(delay)||delay<=0)setExpired(true);
 const timer=setTimeout(()=>setExpired(true),Math.min(Math.max(0,delay||0),2147483647));return()=>{alive.current=false;clearTimeout(timer);};},[deadline]);
 function changed(){requestKey.current=null;setReview(false);setError("");}
 async function save(event:FormEvent){
  event.preventDefault();if(inFlight.current||expired||Date.now()>=deadline||!name.trim()||!basis||!objection||!intent||(Boolean(view.wording.privacyNotice)&&!privacyRead))return;
  if(!review){setReview(true);return;}
  inFlight.current=true;setBusy(true);setError("");requestKey.current??=crypto.randomUUID();
  try{const result=await submit({requestKey:requestKey.current,answer:{...(view.wording.privacyNotice?{privacyNoticeAcknowledged:privacyRead}:{}),signedName:name,basis,knownObjection:objection,authorityConfirmed:authority,intentConfirmed:intent}});
   if(!alive.current||Date.now()>=deadline)return;
   if(result.ok)onComplete(result.outcome);else setError("Die Erklärung konnte noch nicht gespeichert werden. Bitte erneut versuchen.");
  }catch{if(alive.current)setError("Verbindung unterbrochen. Ihre Eingaben bleiben erhalten.");}
  finally{inFlight.current=false;if(alive.current)setBusy(false);}
 }
 if(expired)return <Card><h1>Sitzung abgelaufen</h1><p>Bitte bestätigen Sie Ihre E-Mail-Adresse erneut.</p></Card>;
 return <div className={s.root}><Card className={s.sheet}><h1 className={s.title}>{view.wording.title}</h1>
 <ConsentSubject subject={{name:view.subjectName}} responder={{name:view.responderName}}/>
 <p className={s.copy}>{view.wording.emailNotice}</p><form onSubmit={save} className={s.declarationForm}>
 <fieldset disabled={busy} className={s.declarationGroup}><legend>In welcher Eigenschaft antworten Sie?</legend>
 {([["SELF","Für mich selbst"],["GUARDIAN","Als gesetzliche Vertretung"]] as const).map(([value,label])=><label key={value} className={s.choice}><input type="radio" name={id+"-basis"} checked={basis===value} onChange={()=>{setBasis(value);setAuthority(false);changed();}}/>{label}</label>)}
 </fieldset>
 {basis&&<SwitchToggle id={id+"-authority"} disabled={busy} checked={authority} onChange={value=>{setAuthority(value);changed();}} label={basis==="SELF"?view.wording.selfDeclaration:view.wording.guardianDeclaration}/>}
 <fieldset disabled={busy} className={s.declarationGroup}><legend>Besteht ein bekannter Einwand gegen Ihre Berechtigung oder diese Erklärung?</legend>
 {([["NO","Nein"],["YES","Ja"]] as const).map(([value,label])=><label key={value} className={s.choice}><input type="radio" name={id+"-objection"} checked={objection===value} onChange={()=>{setObjection(value);changed();}}/>{label}</label>)}
 </fieldset><p className={s.copy}>{view.wording.reviewNotice}</p>
 <div className={s.formField}><label className="fca-label" htmlFor={id+"-name"}>Vollständiger Name</label>{basis==="GUARDIAN"&&<p id={id+"-signer-help"}>Bitte geben Sie Ihren eigenen Vor- und Nachnamen ein, nicht den Namen des Kindes.</p>}<input aria-describedby={basis==="GUARDIAN"?id+"-signer-help":undefined} className={"fca-input "+s.textInput} id={id+"-name"} autoComplete="name" maxLength={180} required value={name} disabled={busy} onChange={e=>{setName(e.target.value);changed();}}/></div>
 {view.wording.privacyNotice&&<section aria-label="Datenschutzhinweise"><h2>Datenschutzhinweise</h2><p className={s.copy}>{view.wording.privacyNotice}</p><SwitchToggle id={id+"-privacy"} checked={privacyRead} disabled={busy} onChange={value=>{setPrivacyRead(value);changed();}} label="Die Datenschutzhinweise wurden mir bereitgestellt."/><p>Diese Kenntnisnahme ist keine Zustimmung zur Verwendung von Bildern und Videos. Darüber entscheiden Sie im nächsten Schritt.</p></section>}
 <SwitchToggle id={id+"-intent"} checked={intent} disabled={busy} onChange={value=>{setIntent(value);changed();}} label={view.wording.intentDeclaration}/>
 {review&&<p role="status">Bitte prüfen Sie Ihre Angaben. Die Erklärung Ihrer Berechtigung erteilt noch keine Medienfreigabe.</p>}
 {error&&<p role="alert">{error}</p>}<Button className={s.action} type="submit" disabled={busy||!name.trim()||!basis||!objection||!intent||(Boolean(view.wording.privacyNotice)&&!privacyRead)}>{busy?"Wird gespeichert…":review?"Erklärung verbindlich abgeben":"Angaben prüfen"}</Button>
 </form></Card></div>;
}
