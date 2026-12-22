"use client";
import {useEffect,useId,useRef,useState,type FormEvent} from "react";
import {ConsentSubject} from "./ConsentSubject";
import {Card} from "@/components/ui/Card";
import {Button} from "@/components/ui/Button";
import {SwitchToggle} from "@/components/ui/SwitchToggle";
import type {ConsentAuthorityAnswer} from "@/lib/consent/authority-policy";
import type {PublicConsentDeclarationView} from "@/lib/consent/public-flow-types";
import {consentAudienceLabel} from "@/lib/consent/audience";
import s from "./ConsentForm.module.css";
export type ConsentDeclarationView=PublicConsentDeclarationView;
export type ConsentDeclarationResult={ok:true;outcome:"ACCEPTED"|"REVIEW_REQUIRED"|"WAITING_REVIEW"|"DECLINED"}|{ok:false};
export function ConsentDeclaration({view,submit,onComplete}:{view:ConsentDeclarationView;submit:(input:{requestKey:string;answer:ConsentAuthorityAnswer})=>Promise<ConsentDeclarationResult>;onComplete:(outcome:Extract<ConsentDeclarationResult,{ok:true}>["outcome"])=>void}){
 if(view.basis!=="SELF"&&view.basis!=="GUARDIAN")return <Card><h1>Link nicht verfügbar</h1><p>Bitte wenden Sie sich an den Verein.</p></Card>;
 return <DeclarationSession key={view.sessionKey+":"+view.policyWordingHash+":"+view.basis} view={view} submit={submit} onComplete={onComplete}/>;
}
function DeclarationSession({view,submit,onComplete}:{view:ConsentDeclarationView;submit:(input:{requestKey:string;answer:ConsentAuthorityAnswer})=>Promise<ConsentDeclarationResult>;onComplete:(outcome:Extract<ConsentDeclarationResult,{ok:true}>["outcome"])=>void}){
 const id=useId(),inFlight=useRef(false),requestKey=useRef<string|null>(null),alive=useRef(true);
 const basis=view.basis, self=basis==="SELF", allowed=self?view.wording.allowSelfDeclarations:view.wording.allowGuardianDeclarations;
 const [name,setName]=useState(""),[objection,setObjection]=useState<"NO"|"YES"|null>(null);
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
  try{const result=await submit({requestKey:requestKey.current,answer:{...(view.wording.privacyNotice?{privacyNoticeAcknowledged:privacyRead}:{}),signedName:name,basis,knownObjection:objection,authorityConfirmed:allowed&&authority,intentConfirmed:intent}});
   if(!alive.current||Date.now()>=deadline)return;
   if(result.ok)onComplete(result.outcome);else setError("Die Erklärung konnte noch nicht gespeichert werden. Bitte erneut versuchen.");
  }catch{if(alive.current)setError("Verbindung unterbrochen. Ihre Eingaben bleiben erhalten.");}
  finally{inFlight.current=false;if(alive.current)setBusy(false);}
 }
 if(expired)return <Card><h1>Sitzung abgelaufen</h1><p>Bitte bestätigen Sie Ihre E-Mail-Adresse erneut.</p></Card>;
 return <div className={s.root}><Card className={s.sheet}><h1 className={s.title}>{view.wording.title}</h1>
 <p className={s.audienceLabel}>{consentAudienceLabel(basis)}</p>
 <ConsentSubject subject={{name:view.subjectName}} responder={{name:view.responderName}}/>
 <p className={s.copy}>{view.wording.emailNotice}</p><form onSubmit={save} className={s.declarationForm}>
 <p className={s.copy}>{self?"Dieser persönliche Link ist für Ihre eigene Erklärung bestimmt.":"Dieser persönliche Link ist für die Erklärung zur oben genannten Person als gesetzliche Vertretung bestimmt."} Wenn der Link nicht zu Ihnen passt, wenden Sie sich bitte an den Verein.</p>
 {allowed?<SwitchToggle id={id+"-authority"} disabled={busy} checked={authority} onChange={value=>{setAuthority(value);changed();}} label={self?view.wording.selfDeclaration:view.wording.guardianDeclaration}/>:<p className={s.notice}>Ihre Berechtigung muss vom Verein geprüft werden.</p>}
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
