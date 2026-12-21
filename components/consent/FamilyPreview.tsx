"use client";
import Image from "next/image";
import {buildClubIdentity} from "@/lib/sporting-activity-design/club-identity";
import {useState} from "react";
import {ConsentPublicFlow} from "./ConsentPublicFlow";
import {ConsentDeclaration} from "./ConsentDeclaration";
import {ConsentForm} from "./ConsentForm";
import {CONSENT_CATEGORIES,CONSENT_CATEGORY_LABELS} from "@/lib/consent/categories";
import type {ConsentPublicFlowTransport} from "@/lib/consent/public-flow-types";
import type {MemberTemplateFields} from "@/lib/consent/member-template";
import {invitationCopy} from "@/lib/consent/invitation-copy";
import s from "./MemberPrivacy.module.css";

const expiresAt="2099-01-01T00:00:00Z";
const stages=["E-Mail","Code","Berechtigung","Medienfreigabe"];
export function FamilyPreview({values,club,logoUrl}:{logoUrl?:string|null;values:MemberTemplateFields;club:string}){
 const identity=buildClubIdentity({displayName:club,logoUrl});
 const [failed,setFailed]=useState<string|null>(null);
 const crest=identity.logoUrl;
 const [step,go]=useState(0),[reset,setReset]=useState(0);
 const mail=invitationCopy(values,"[Persönlicher Link]","[Ablaufdatum]",false);
 const [demo]=useState<ConsentPublicFlowTransport>(()=>({
   state:async()=>({stage:"EMAIL_REQUIRED"}),sendCode:async()=>true,
   verifyCode:async code=>{if(code!=="123456")return false;go(2);return true;},
   declare:async()=>({ok:false}),submit:async()=>({ok:false,reason:"unavailable"})
 }));
 return <aside aria-label="Vorschau" className={s.preview}>
  <div className={s.tools}><h2>Vorschau</h2><button type="button" onClick={()=>{go(0);setReset(n=>n+1);}}>Neu starten</button></div>
  <p>Elternansicht mit Beispieldaten und Standardhinweisen · Kein Versand, keine Speicherung von Antworten.</p>
  <div className={s.tabs}>{stages.map((label,i)=><button type="button" key={label} aria-pressed={step===i} onClick={()=>go(i)}>{label}</button>)}</div>
  <div className={s.screen} tabIndex={0} role="region" aria-label="Beispiel für Eltern" key={step+"-"+reset}>
   <header className={s.brand}>
    <span aria-hidden="true">{crest&&failed!==crest
      ? <Image src={crest} width={72} height={72} alt="" unoptimized onError={()=>setFailed(crest)}/>
      : identity.fallbackIdentity.label}</span>
    <strong>{identity.displayName}</strong>
   </header>
   {!step&&<article className={s.mail}><small>An · alex@example.org</small><h3>E-Mail · {mail.subject}</h3>
    <div>{mail.text.slice(0,mail.text.lastIndexOf("[Persönlicher Link]"))}<button type="button" onClick={()=>go(1)}>Persönlicher Link · Vorschau öffnen →</button>{mail.text.slice(mail.text.lastIndexOf("[Persönlicher Link]")+"[Persönlicher Link]".length)}</div>
   </article>}
   {step===1&&<><p>Zum Testen «Code anfordern» wählen und <strong>123456</strong> eingeben.</p><ConsentPublicFlow transport={demo}/></>}
   {step===2&&<ConsentDeclaration view={{sessionKey:"demo",expiresAt,subjectName:"Sam Beispiel",responderName:"Alex Beispiel",policyVersionId:"demo",policyWordingHash:"b".repeat(64),wording:{
     locale:"de-CH",title:"Berechtigung zur Medienfreigabe",emailNotice:"Der Bestätigungscode prüft den Zugriff auf Ihre E-Mail-Adresse. Bitte geben Sie ihn nicht weiter.",
     intentDeclaration:"Ich bestätige, dass meine Angaben richtig sind. Über die Veröffentlichung entscheide ich im nächsten Schritt.",
     reviewNotice:"Bei einem Einwand oder ungeklärter Vertretung prüft der Verein den Fall. Bis zur Klärung gilt keine Freigabe.",
     allowSelfDeclarations:true,allowGuardianDeclarations:true,privacyNotice:values.privacyNotice,selfDeclaration:values.selfDeclaration,guardianDeclaration:values.guardianDeclaration
   }}} submit={async({answer})=>({ok:true,outcome:answer.basis==="GUARDIAN"&&answer.authorityConfirmed&&answer.knownObjection==="NO"?"ACCEPTED":"REVIEW_REQUIRED"})} onComplete={outcome=>go(outcome==="ACCEPTED"?3:4)}/>}
   {step===3&&<ConsentForm state="VERIFIED" preview view={{sessionKey:"demo",wordingHash:"a".repeat(64),tenantName:club,expiresAt,subject:{name:"Sam Beispiel"},responder:{name:"Alex Beispiel"},withdrawalOnly:false,
     wording:{locale:"de-CH",choiceMode:"CLUB_MEDIA",title:values.title,introduction:values.introduction,controller:values.controller,privacyNotice:values.privacyNotice,withdrawalInstructions:values.withdrawalInstructions,
     purposes:CONSENT_CATEGORIES.map(category=>({category,label:CONSENT_CATEGORY_LABELS[category],description:values.introduction}))}}} submit={async()=>({ok:true})}/>}
   {step===4&&<p role="status">Prüfung durch den Verein · In der Vorschau wird keine Prüfung ausgelöst.</p>}
  </div>
 </aside>;
}