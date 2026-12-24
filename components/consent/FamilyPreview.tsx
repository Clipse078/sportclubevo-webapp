"use client";
import Image from "next/image";
import {buildClubIdentity} from "@/lib/sporting-activity-design/club-identity";
import {useEffect,useState} from "react";
import {ConsentPublicFlow} from "./ConsentPublicFlow";
import {ConsentDeclaration} from "./ConsentDeclaration";
import {ConsentForm} from "./ConsentForm";
import {CONSENT_CATEGORIES,CONSENT_CATEGORY_LABELS} from "@/lib/consent/categories";
import type {ConsentPublicFlowTransport} from "@/lib/consent/public-flow-types";
import type {MemberTemplateFields} from "@/lib/consent/member-template";
import {audienceIntro} from "@/lib/consent/dispatch-mail";
import {consentPreviewAudience,consentPreviewExample,consentPreviewAuthorityOutcome,type ConsentPreviewAudience} from "@/lib/consent/preview-audience";
import s from "./MemberPrivacy.module.css";

const expiresAt="2099-01-01T00:00:00Z";
const stages=["E-Mail","Code","Berechtigung","Medienfreigabe"];
export function FamilyPreview({values,club,logoUrl}:{logoUrl?:string|null;values:MemberTemplateFields;club:string}){
 const [audience,setAudience]=useState<ConsentPreviewAudience>("Eltern");
 const self=audience==="Mitglied",example=consentPreviewExample(audience);
 const identity=buildClubIdentity({displayName:club,logoUrl});
 const [failed,setFailed]=useState<string|null>(null);
 const crest=identity.logoUrl;
 const [step,go]=useState(0),[reset,setReset]=useState(0);
 useEffect(()=>{
  let frame:number|undefined;
  function openPreview(){
   if(frame!==undefined)window.cancelAnimationFrame(frame);
   const selected=consentPreviewAudience(window.location.hash);
   if(!selected)return;
   frame=window.requestAnimationFrame(()=>{
    setAudience(selected);
    setReset(n=>n+1);
    go(1);
    document.getElementById("elternvorschau")?.scrollIntoView({block:"start"});
   });
  }
  openPreview();
  window.addEventListener("hashchange",openPreview);
  return ()=>{
   window.removeEventListener("hashchange",openPreview);
   if(frame!==undefined)window.cancelAnimationFrame(frame);
  };
 },[]);
 const [demo]=useState<ConsentPublicFlowTransport>(()=>({
   state:async()=>({stage:"EMAIL_REQUIRED"}),sendCode:async()=>true,
   verifyCode:async code=>{if(code!=="123456")return false;go(2);return true;},
   declare:async()=>({ok:false}),submit:async()=>({ok:false,reason:"unavailable"})
 }));
 return <aside id="elternvorschau" aria-label="Vorschau" className={s.preview}>
  <div className={s.tools}><h2>Vorschau</h2><button type="button" onClick={()=>{go(0);setReset(n=>n+1);}}>Neu starten</button></div>
  <p>Fiktive Beispieldaten · Kein Versand, keine Speicherung von Antworten.</p>
  <div className={s.tabs} role="group" aria-label="Vorschau-Zielgruppe">{(["Mitglied","Eltern"] as const).map(v=><button type="button" key={v} aria-pressed={audience===v} onClick={()=>{if(audience!==v){setAudience(v);setReset(n=>n+1);go(0);}}}>{v==="Mitglied"?"Mitglied · Für mich selbst":"Eltern · Für mein Kind"}</button>)}</div>
  <div className={s.tabs}>{stages.map((label,i)=><button type="button" key={label} aria-pressed={step===i} onClick={()=>go(i)}>{i===2&&self?"Eigene Erklärung":label}</button>)}</div>
  <div className={s.screen} style={{overflowWrap:"anywhere"}} tabIndex={0} role="region" aria-label={"Beispiel · "+audience} key={step+"-"+reset}>
   <header className={s.brand}>
    <span aria-hidden="true">{crest&&failed!==crest
      ? <Image src={crest} width={72} height={72} alt="" unoptimized onError={()=>setFailed(crest)}/>
      : identity.fallbackIdentity.label}</span>
    <strong>{identity.displayName}</strong>
   </header>
   {!step&&<article className={s.mail}><small>An · alex@example.org</small><h3>E-Mail · {values.subject}</h3>
    <strong>Einverständniserklärung für Foto- und Videoaufnahmen</strong>
    <p style={{background:"#eef5ff",color:"#142e47",borderLeft:"4px solid #105399",padding:14}}>Diese Anfrage betrifft<br/><strong>{example.subjectName}</strong></p>
    <div>{audienceIntro(values.body,"Alex",self)}</div>
    <p>Persönlicher Link zur Datenschutzerklärung</p>
    <button type="button" style={{background:"#104e91",color:"white",padding:"14px 16px",borderRadius:10,textDecoration:"none",margin:"18px 0 8px"}} onClick={()=>go(1)}>Einverständniserklärung öffnen →</button>
    <p>Ca. 2 Minuten · Persönlicher Zugang</p>
    <small>Die Entscheidung ist freiwillig. Bitte leiten Sie den Link nicht weiter. Bis zum Ablauf können Sie Ihre Entscheidung ändern oder widerrufen.</small>
    <p><Image src="/images/branding/sportclubevo_logo.png" width={116} height={22} alt="Bereitgestellt von SportClubEvo" unoptimized style={{width:116,height:"auto"}}/></p>
   </article>}
   {step===1&&<><p>Zum Testen «Code anfordern» wählen und <strong>123456</strong> eingeben.</p><ConsentPublicFlow transport={demo}/></>}
   {step===2&&<ConsentDeclaration view={{sessionKey:"demo",expiresAt,subjectName:example.subjectName,responderName:example.responderName,basis:example.basis,policyVersionId:"demo",policyWordingHash:"b".repeat(64),wording:{
     locale:"de-CH",title:"Berechtigung zur Medienfreigabe",emailNotice:"Der Bestätigungscode prüft den Zugriff auf Ihre E-Mail-Adresse. Bitte geben Sie ihn nicht weiter.",
     intentDeclaration:"Ich bestätige, dass meine Angaben richtig sind. Über die Veröffentlichung entscheide ich im nächsten Schritt.",
     reviewNotice:"Bei einem Einwand oder ungeklärter Vertretung prüft der Verein den Fall. Bis zur Klärung gilt keine Freigabe.",
     allowSelfDeclarations:true,allowGuardianDeclarations:true,privacyNotice:values.privacyNotice,selfDeclaration:values.selfDeclaration,guardianDeclaration:values.guardianDeclaration
   }}} submit={async({answer})=>({ok:true,outcome:consentPreviewAuthorityOutcome(audience,answer)})} onComplete={outcome=>go(outcome==="ACCEPTED"?3:4)}/>}
   {step===3&&<ConsentForm state="VERIFIED" preview view={{sessionKey:"demo",wordingHash:"a".repeat(64),tenantName:club,expiresAt,subject:{name:example.subjectName},responder:{name:example.responderName},basis:example.basis,withdrawalOnly:false,
     wording:{locale:"de-CH",choiceMode:"CLUB_MEDIA",title:values.title,introduction:values.introduction,controller:values.controller,privacyNotice:values.privacyNotice,withdrawalInstructions:values.withdrawalInstructions,
     purposes:CONSENT_CATEGORIES.map(category=>({category,label:CONSENT_CATEGORY_LABELS[category],description:values.introduction}))}}} submit={async()=>({ok:true})}/>}
   {step===4&&<p role="status">Prüfung durch den Verein · In der Vorschau wird keine Prüfung ausgelöst.</p>}
  </div>
 </aside>;
}