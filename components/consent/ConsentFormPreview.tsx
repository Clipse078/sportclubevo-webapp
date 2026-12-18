"use client";
import {useRef,useState} from "react";
import {ConsentDeclaration} from "./ConsentDeclaration";
import {ConsentForm} from "./ConsentForm";
import {Button} from "@/components/ui/Button";
import {CONSENT_CATEGORIES,CONSENT_CATEGORY_LABELS} from "@/lib/consent/categories";
import type {VerifiedConsentFormView} from "@/lib/consent/form-view";
import s from "./ConsentForm.module.css";
type Mode="declaration"|"normal"|"withdrawal"|"verification"|"expired"|"retry";
const modes:ReadonlyArray<{key:Mode;label:string}>=[
 {key:"declaration",label:"Erklärung der Berechtigung"},{key:"normal",label:"Auswahl und Prüfung"},{key:"withdrawal",label:"Widerruf"},
 {key:"verification",label:"Berechtigung offen"},{key:"expired",label:"Abgelaufen"},{key:"retry",label:"Verbindungsfehler"},
];
const wording={
 choiceMode:"CLUB_MEDIA" as const,
 locale:"de",title:"Medienfreigabe",
 introduction:"Synthetische Vorschau: Der Demo-Verein darf Bilder und Videos von mir beziehungsweise meinem Kind für seine eigene Vereinskommunikation auf der offiziellen Website, den offiziellen Social-Media-Konten und in gedruckten Vereinspublikationen verwenden. Werbung Dritter und die Weitergabe an Sponsoren sind ausgeschlossen. Die Entscheidung ist freiwillig und widerrufbar; sie beeinflusst Mitgliedschaft, Training und Spiele nicht. Bei Einzelbildern können Bild und Kontext vor Veröffentlichung eingesehen werden. Keine echten Personen oder Einwilligungen.",
 controller:"Demonstration: SportClubEvo Demo-Verein. Es werden keine echten Personen- oder Vereinsdaten verwendet.",
 privacyNotice:"Diese Vorschau speichert keine Antworten und versendet keine E-Mails. Alle Personen sind frei erfunden.",
 withdrawalInstructions:"In dieser Vorschau können Sie den Widerruf für Bilder und Videos der Vereinskommunikation durchspielen.",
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
  {mode==="declaration"?<ConsentDeclaration key={revision} view={{sessionKey:"synthetic-declaration-"+revision,expiresAt:"2099-01-01T00:00:00.000Z",subjectName:"Sam Beispiel",responderName:"Alex Beispiel",policyVersionId:"synthetic-policy",policyWordingHash:"b".repeat(64),wording:{locale:"de",title:"Berechtigung erklären",emailNotice:"Synthetische Vorschau: Die E-Mail-Bestätigung allein beweist keine Vertretungsberechtigung.",selfDeclaration:"Beispiel: Ich antworte für mich selbst und bin dazu berechtigt.",guardianDeclaration:"Beispiel: Ich bin gesetzliche Vertretung der genannten Person und darf diese Erklärung abgeben.",intentDeclaration:"Beispiel: Ich gebe diese Erklärung bewusst unter meinem vollständigen Namen ab.",reviewNotice:"Beispiel: Unklare Angaben und bekannte Einwände werden vom Verein geprüft.",allowSelfDeclarations:true,allowGuardianDeclarations:true}}} submit={async({answer})=>({ok:true,outcome:answer.basis==="UNSURE"||answer.knownObjection!=="NO"||!answer.authorityConfirmed?"REVIEW_REQUIRED":"ACCEPTED"})} onComplete={outcome=>setMode(outcome==="ACCEPTED"?"normal":"verification")}/>:mode==="verification"?<ConsentForm state="VERIFICATION_REQUIRED"/>:<ConsentForm state="VERIFIED" preview view={view} submit={async()=>{
   if(mode==="retry"&&attempts.current++===0)return {ok:false,reason:"retry"};
   return {ok:true};
  }}/>}
 </>;
}
