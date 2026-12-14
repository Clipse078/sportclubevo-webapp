"use client";
import {useEffect,useId,useRef,useState,type FormEvent} from "react";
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
 const [name,setName]=useState(""),[basis,setBasis]=useState<ConsentAuthorityAnswer["basis"]|null>(null),[objection,setObjection]=useState<ConsentAuthorityAnswer["knownObjection"]|null>(null);
 const [authority,setAuthority]=useState(false),[intent,setIntent]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[review,setReview]=useState(false),[expired,setExpired]=useState(false);
 const deadline=Date.parse(view.expiresAt);
 useEffect(()=>{alive.current=true;const delay=deadline-Date.now();if(!Number.isFinite(delay)||delay<=0)setExpired(true);
 const timer=setTimeout(()=>setExpired(true),Math.min(Math.max(0,delay||0),2147483647));return()=>{alive.current=false;clearTimeout(timer);};},[deadline]);
 function changed(){requestKey.current=null;setReview(false);setError("");}
 async function save(event:FormEvent){
  event.preventDefault();if(inFlight.current||expired||Date.now()>=deadline||!name.trim()||!basis||!objection||!intent)return;
  if(!review){setReview(true);return;}
  inFlight.current=true;setBusy(true);setError("");requestKey.current??=crypto.randomUUID();
  try{const result=await submit({requestKey:requestKey.current,answer:{signedName:name,basis,knownObjection:objection,authorityConfirmed:authority,intentConfirmed:intent}});
   if(!alive.current||Date.now()>=deadline)return;
   if(result.ok)onComplete(result.outcome);else setError("Die Erklärung konnte noch nicht gespeichert werden. Bitte erneut versuchen.");
  }catch{if(alive.current)setError("Verbindung unterbrochen. Ihre Eingaben bleiben erhalten.");}
  finally{inFlight.current=false;if(alive.current)setBusy(false);}
 }
 if(expired)return <Card><h1>Sitzung abgelaufen</h1><p>Bitte bestätigen Sie Ihre E-Mail-Adresse erneut.</p></Card>;
 return <div className={s.root}><Card className={s.sheet}><h1 className={s.title}>{view.wording.title}</h1>
 <p>Für: <strong>{view.subjectName}</strong> · Antwortende Person: <strong>{view.responderName}</strong></p>
 <p className={s.copy}>{view.wording.emailNotice}</p><form onSubmit={save} className={s.declarationForm}>
 <fieldset disabled={busy} className={s.declarationGroup}><legend>In welcher Eigenschaft antworten Sie?</legend>
 {([["SELF","Für mich selbst"],["GUARDIAN","Als gesetzliche Vertretung"],["UNSURE","Ich bin unsicher"]] as const).map(([value,label])=><label key={value} className={s.choice}><input type="radio" name={id+"-basis"} checked={basis===value} onChange={()=>{setBasis(value);setAuthority(false);changed();}}/>{label}</label>)}
 </fieldset>
 {basis&&basis!=="UNSURE"&&<SwitchToggle id={id+"-authority"} disabled={busy} checked={authority} onChange={value=>{setAuthority(value);changed();}} label={basis==="SELF"?view.wording.selfDeclaration:view.wording.guardianDeclaration}/>}
 <fieldset disabled={busy} className={s.declarationGroup}><legend>Besteht ein bekannter Einwand gegen Ihre Berechtigung oder diese Erklärung?</legend>
 {([["NO","Nein"],["YES","Ja"],["UNSURE","Ich bin unsicher"]] as const).map(([value,label])=><label key={value} className={s.choice}><input type="radio" name={id+"-objection"} checked={objection===value} onChange={()=>{setObjection(value);changed();}}/>{label}</label>)}
 </fieldset><p className={s.copy}>{view.wording.reviewNotice}</p>
 <div className={s.formField}><label className="fca-label" htmlFor={id+"-name"}>Vollständiger Name</label><input className={"fca-input "+s.textInput} id={id+"-name"} autoComplete="name" maxLength={180} required value={name} disabled={busy} onChange={e=>{setName(e.target.value);changed();}}/></div>
 <SwitchToggle id={id+"-intent"} checked={intent} disabled={busy} onChange={value=>{setIntent(value);changed();}} label={view.wording.intentDeclaration}/>
 {review&&<p role="status">Bitte prüfen Sie Ihre Angaben. Die Erklärung Ihrer Berechtigung erteilt noch keine Medienfreigabe.</p>}
 {error&&<p role="alert">{error}</p>}<Button type="submit" disabled={busy||!name.trim()||!basis||!objection||!intent}>{busy?"Wird gespeichert…":review?"Erklärung verbindlich abgeben":"Angaben prüfen"}</Button>
 </form></Card></div>;
}
