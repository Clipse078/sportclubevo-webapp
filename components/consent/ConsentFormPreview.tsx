"use client";
import {useRef,useState} from "react";
import {ConsentForm} from "./ConsentForm";
import {Button} from "@/components/ui/Button";
import {CONSENT_CATEGORIES,CONSENT_CATEGORY_LABELS} from "@/lib/consent/categories";
import type {VerifiedConsentFormView} from "@/lib/consent/form-view";
import s from "./ConsentForm.module.css";
type Mode="normal"|"withdrawal"|"verification"|"expired"|"retry";
const modes:ReadonlyArray<{key:Mode;label:string}>=[
 {key:"normal",label:"Auswahl und Prüfung"},{key:"withdrawal",label:"Widerruf"},
 {key:"verification",label:"Berechtigung offen"},{key:"expired",label:"Abgelaufen"},{key:"retry",label:"Verbindungsfehler"},
];
const wording={
 locale:"de",title:"Foto- und Medienfreigaben",
 introduction:"Synthetische Vorschau: Prüfen Sie jeden Verwendungsbereich einzeln. Die folgenden Beispieltexte sind keine freigegebene Einverständniserklärung.",
 controller:"Demonstration: SportClubEvo Demo-Verein. Es werden keine echten Personen- oder Vereinsdaten verwendet.",
 privacyNotice:"Diese Vorschau speichert keine Antworten und versendet keine E-Mails. Alle Personen sind frei erfunden.",
 withdrawalInstructions:"Demonstration: Ein Widerruf wäre im echten Ablauf für jeden Verwendungsbereich gesondert möglich.",
 purposes:CONSENT_CATEGORIES.map(category=>({category,label:CONSENT_CATEGORY_LABELS[category],description:"Demonstration – "+CONSENT_CATEGORY_LABELS[category]+". Hier steht später der genaue, vom Verein freigegebene Text zu Umfang und Zweck dieser Verwendung."})),
};
export function ConsentFormPreview(){
 const [mode,setMode]=useState<Mode>("normal"),[revision,setRevision]=useState(0);
 const attempts=useRef(0);
 const view:VerifiedConsentFormView={sessionKey:"synthetic-preview-"+revision,wordingHash:"a".repeat(64),tenantName:"SportClubEvo Demo-Verein",
  expiresAt:mode==="expired"?"2000-01-01T00:00:00Z":"2099-01-01T00:00:00Z",
  subject:{name:"Sam Beispiel"},responder:{name:"Alex Beispiel"},wording,withdrawalOnly:mode==="withdrawal"};
 return <>
  <div className={s.previewTools}><p><strong>Synthetische Vorschau</strong> · Keine Speicherung und kein E-Mail-Versand.</p>
   <div role="group" aria-label="Vorschauzustände" className={s.previewModes}>{modes.map(item=><Button key={item.key} className={s.action} variant={mode===item.key?"primary":"secondary"} aria-pressed={mode===item.key} onClick={()=>{attempts.current=0;setMode(item.key);setRevision(value=>value+1);}}>{item.label}</Button>)}</div>
  </div>
  {mode==="verification"?<ConsentForm state="VERIFICATION_REQUIRED"/>:<ConsentForm state="VERIFIED" view={view} submit={async()=>{
   if(mode==="retry"&&attempts.current++===0)return {ok:false,reason:"retry"};
   return {ok:true};
  }}/>}
 </>;
}
