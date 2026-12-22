"use client";
import {useEffect,useId,useRef,useState,type FormEvent} from "react";
import {Card} from "@/components/ui/Card";
import {Button} from "@/components/ui/Button";
import {ConsentSubject} from "./ConsentSubject";
import {consentAudienceLabel} from "@/lib/consent/audience";
import {CONSENT_CATEGORIES} from "@/lib/consent/categories";
import {consentFormSelections,type ConsentFormAnswer,type ConsentFormDraft} from "@/lib/consent/form-answers";
import type {ConsentInvitationAnswers} from "@/lib/consent/invitation-submission";
import s from "./ConsentForm.module.css";
import type {VerifiedConsentFormView} from "@/lib/consent/form-view";
export type {VerifiedConsentFormView} from "@/lib/consent/form-view";
export type ConsentFormSubmitResult={ok:true}|{ok:false;reason:"expired"|"unavailable"|"retry"};
export type ConsentFormProps=
 | {state:"VERIFICATION_REQUIRED"|"UNAVAILABLE"}
 | {state:"VERIFIED";view:VerifiedConsentFormView;submit:(answers:ConsentInvitationAnswers)=>Promise<ConsentFormSubmitResult>;preview?:true};
function AccessMessage({verification=false}:{verification?:boolean}){
 return <Card className={s.sheet}><h1 className={s.title}>{verification?"Berechtigung bestätigen":"Freigabelink nicht verfügbar"}</h1>
  <p>{verification?"Bitte bestätigen Sie zuerst Ihre Identität und Ihre Berechtigung für die betreffende Person. Danach können Sie die Freigaben einzeln prüfen.":"Dieser Link ist abgelaufen oder nicht mehr verfügbar. Bitte wenden Sie sich an den Verein, um den Zugang erneut prüfen zu lassen."}</p></Card>;
}
const answerLabel:Record<ConsentFormAnswer,string>={GRANTED:"Zustimmen",DENIED:"Nicht zustimmen",WITHDRAWN:"Widerrufen",UNCHANGED:"Unverändert lassen"};
export function ConsentForm(props:ConsentFormProps){
 if(props.state!=="VERIFIED")return <div className={s.root}><AccessMessage verification={props.state==="VERIFICATION_REQUIRED"}/></div>;
 // Retirement can change the allowed answers without changing the verification session.
 return <ConsentFormSession key={props.view.sessionKey+":"+props.view.wordingHash+":"+props.view.expiresAt+":"+props.view.withdrawalOnly} view={props.view} submit={props.submit} preview={props.preview}/>;
}
function ConsentFormSession({view,submit,preview}:Pick<Extract<ConsentFormProps,{state:"VERIFIED"}>,"view"|"submit"|"preview">){
 const instance=useId();
 const [draft,setDraft]=useState<ConsentFormDraft>({}),[step,setStep]=useState<"choose"|"review"|"saved">("choose");
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[unavailable,setUnavailable]=useState(false);
 const inFlight=useRef(false),request=useRef<string|null>(null),heading=useRef<HTMLHeadingElement>(null);
 const deadline=Date.parse(view.expiresAt);
 const [expired,setExpired]=useState(()=>!Number.isFinite(deadline)||deadline<=Date.now());
 useEffect(()=>{
  if(!Number.isFinite(deadline))return;
  const delay=Math.max(0,deadline-Date.now());
  const timer=setTimeout(()=>setExpired(true),Math.min(delay,2147483647));
  return ()=>clearTimeout(timer);
 },[deadline]);
 useEffect(()=>{heading.current?.focus();},[step]);
 const selections=consentFormSelections(draft,view.withdrawalOnly,view.wording.choiceMode,view.currentAnswer==="GRANTED");
 const single=view.wording.choiceMode==="CLUB_MEDIA";
 const purposes=single?[{category:"WEBSITE_GROUP_PHOTOS" as const,label:"Bilder und Videos für die Vereinskommunikation",description:"Website, offizielle Social-Media-Konten und gedruckte Vereinspublikationen. Keine Sponsorwerbung oder separate Namensfreigabe."}]:view.wording.purposes;
 const answered=CONSENT_CATEGORIES.filter(category=>draft[category]).length;
 const validWording=view.wording.purposes.length===CONSENT_CATEGORIES.length&&new Set(view.wording.purposes.map(p=>p.category)).size===CONSENT_CATEGORIES.length&&CONSENT_CATEGORIES.every(category=>view.wording.purposes.some(p=>p.category===category));
 if(step==="saved"){
  const title=preview?(view.withdrawalOnly?"Widerruf simuliert":"Abgabe simuliert"):"Entscheidungen gespeichert";
  return <div className={s.root}><Card className={s.sheet}>
   <h1 ref={heading} tabIndex={-1} className={s.title}>{title}</h1>
   <p role="status">{preview?"In dieser Vorschau wurden keine Daten gespeichert.":"Ihre Antworten wurden gespeichert."}</p>
   {!preview&&<p className={s.copy}>{view.wording.withdrawalInstructions}</p>}
  </Card></div>;
 }
 if(expired||unavailable||!validWording)return <div className={s.root}><AccessMessage/></div>;
 const options:ConsentFormAnswer[]=view.withdrawalOnly?["WITHDRAWN","UNCHANGED"]:single&&view.currentAnswer==="GRANTED"?["GRANTED","DENIED","WITHDRAWN"]:["GRANTED","DENIED"];
 const save=async(event:FormEvent)=>{
  event.preventDefault();
  if(inFlight.current||!selections||expired)return;
  if(Date.now()>=deadline){setExpired(true);return;}
  inFlight.current=true;setBusy(true);setError("");
  try{
   request.current??=crypto.randomUUID();
   const result=await submit({requestKey:request.current,selections});
   if(result.ok)setStep("saved");
   else if(result.reason==="expired"||result.reason==="unavailable")setUnavailable(true);
   else setError("Die Antworten konnten noch nicht gespeichert werden. Ihre Auswahl bleibt erhalten. Bitte versuchen Sie es erneut.");
  }catch{setError("Die Verbindung wurde unterbrochen. Ihre Auswahl bleibt erhalten. Bitte versuchen Sie es erneut.");}
  finally{inFlight.current=false;setBusy(false);}
 };
 return <div className={s.root}><Card noPadding className={s.sheet}><div className={s.pad}>
  <p className={s.tenant}>{view.tenantName}</p>
  <h1 ref={heading} tabIndex={-1} className={s.title}>{step==="review"?"Auswahl prüfen":view.wording.title}</h1>
  {view.basis&&<p className={s.audienceLabel}>{consentAudienceLabel(view.basis)}</p>}
  <ConsentSubject subject={view.subject} responder={view.responder}/>
  {view.basis&&<p className={s.copy}>{view.basis==="SELF"?"Sie entscheiden über Ihre eigene Medienfreigabe.":"Sie entscheiden als gesetzliche Vertretung über die Medienfreigabe der oben genannten Person."}</p>}
  <>
   {view.withdrawalOnly&&<p className={s.notice}>Diese Fassung ist nicht mehr für neue Zustimmungen gültig. Sie können bestehende Freigaben widerrufen.</p>}
   {step==="choose"?<>
    {single&&view.currentAnswer&&<aside className={s.notice}><strong>Ihre bisherige Entscheidung für {view.subject.name}</strong><p>{view.currentAnswer==="GRANTED"?"Zugestimmt":view.currentAnswer==="DENIED"?"Nicht zugestimmt":"Widerrufen"}</p><p>Erst nach Ihrer Bestätigung wird eine neue Entscheidung gespeichert.</p></aside>}
    <p className={s.copy}>{view.wording.introduction}</p>
    <p className={s.progress} role="status">{single?(draft.WEBSITE_GROUP_PHOTOS?"Auswahl getroffen":"Noch keine Auswahl"):answered+" von "+CONSENT_CATEGORIES.length+" Bereichen beantwortet"}</p>
    <p>{view.withdrawalOnly?"Wählen Sie, welche Freigaben Sie widerrufen möchten. Alle anderen bleiben unverändert. Es ist nichts vorausgewählt.":single&&view.currentAnswer==="GRANTED"?"Sie können Ihre Entscheidung ändern oder Ihre Freigabe widerrufen.":single?"Bitte wählen Sie Ja oder Nein. Es ist nichts vorausgewählt.":"Bitte wählen Sie für jeden Bereich eine Antwort. Es ist nichts vorausgewählt."}</p>
    <div className={s.purposes}>{purposes.map(purpose=><fieldset key={purpose.category} className={s.purpose}>
     <legend>{purpose.label}</legend><p id={instance+"-"+purpose.category+"-description"} className={s.copy}>{purpose.description}</p>
     <div className={s.choices}>{options.map(answer=><label key={answer} className={s.choice}>
      <input type="radio" name={instance+"-"+purpose.category} value={answer} checked={draft[purpose.category]===answer} aria-describedby={instance+"-"+purpose.category+"-description"} onChange={()=>{
       setDraft(previous=>({...previous,[purpose.category]:answer}));request.current=null;setError("");
      }}/><span>{single&&!view.withdrawalOnly&&answer!=="WITHDRAWN"?(answer==="GRANTED"?"Ja, ich stimme zu.":"Nein, ich stimme nicht zu."):answerLabel[answer]}</span>
     </label>)}</div>
    </fieldset>)}</div>
    <details className={s.details}><summary>Verantwortliche Stelle, Datenschutz und Widerruf</summary>
     <h2>Verantwortliche Stelle</h2><p className={s.copy}>{view.wording.controller}</p>
     <h2>Datenschutz</h2><p className={s.copy}>{view.wording.privacyNotice}</p>
     <h2>Widerruf</h2><p className={s.copy}>{view.wording.withdrawalInstructions}</p>
    </details>
    {view.withdrawalOnly&&(single?Boolean(draft.WEBSITE_GROUP_PHOTOS):answered===CONSENT_CATEGORIES.length)&&!selections&&<p className={s.notice}>Wählen Sie mindestens eine Freigabe zum Widerrufen aus.</p>}
    <div className={s.actions}><Button className={s.action} type="button" disabled={!selections} onClick={()=>setStep("review")}>Auswahl prüfen</Button></div>
   </>:<form onSubmit={save} aria-busy={busy}>
    <p>Prüfen Sie Ihre Antworten vor dem Speichern.</p>
    <dl className={s.review}>{purposes.map(purpose=><div key={purpose.category}><dt>{purpose.label}</dt><dd>{answerLabel[draft[purpose.category]!]}</dd></div>)}</dl>
    {error&&<p role="alert" className={s.notice}>{error}</p>}
    <div className={s.actions}><Button className={s.action} type="button" variant="secondary" disabled={busy} onClick={()=>{setStep("choose");setError("");}}>Auswahl ändern</Button>
     <Button className={s.action} type="submit" loading={busy} disabled={busy||!selections}>{busy?"Wird gespeichert …":single&&!view.withdrawalOnly&&draft.WEBSITE_GROUP_PHOTOS==="WITHDRAWN"?"Freigabe widerrufen":view.withdrawalOnly?"Ausgewählte Freigaben widerrufen":"Entscheidungen speichern"}</Button></div>
   </form>}
  </>
 </div></Card></div>;
}
