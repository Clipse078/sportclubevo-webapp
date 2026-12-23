"use client";
import {useEffect,useLayoutEffect,useRef,useState,type FormEvent} from "react";
import {Card} from "@/components/ui/Card";
import {Button} from "@/components/ui/Button";
import {ConsentDeclaration} from "./ConsentDeclaration";
import {ConsentForm} from "./ConsentForm";
import type {ConsentPublicFlowTransport,PublicConsentState} from "@/lib/consent/public-flow-types";
import type {SealedConsentReceipt} from "@/lib/consent/receipt-core";
import s from "./ConsentForm.module.css";
/** Remount this component when the invitation changes; transport holds no browser-persisted identity. */
export function ConsentPublicFlow({transport}:{transport:ConsentPublicFlowTransport}){
 const [state,setState]=useState<PublicConsentState|null>(null),[code,setCode]=useState(""),[sent,setSent]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[receipt,setReceipt]=useState<SealedConsentReceipt|null>(null);
 const alive=useRef(true),flight=useRef(false),receiptHeading=useRef<HTMLHeadingElement>(null);
 const [downloadError,setDownloadError]=useState("");
 // Move focus before paint when the choice form is replaced by the receipt.
 useLayoutEffect(()=>{if(receipt)receiptHeading.current?.focus();},[receipt]);
 useEffect(()=>{alive.current=true;setState(null);setReceipt(null);setCode("");setSent(false);
 void transport.state().then(value=>{if(alive.current)setState(value);}).catch(()=>{if(alive.current)setState({stage:"UNAVAILABLE"});});
 return()=>{alive.current=false;};},[transport]);
 async function email(event:FormEvent){
  event.preventDefault();if(flight.current)return;flight.current=true;setBusy(true);setError("");
  try{if(!sent){if(await transport.sendCode()){if(alive.current)setSent(true);}else if(alive.current)setError("Der Code konnte noch nicht versendet werden.");}
   else if(await transport.verifyCode(code)){const next=await transport.state();if(alive.current){setCode("");setState(next);}}
   else if(alive.current)setError("Code ungültig oder abgelaufen.");
  }catch{if(alive.current)setError("Verbindung unterbrochen. Bitte erneut versuchen.");}
  finally{flight.current=false;if(alive.current)setBusy(false);}
 }
 async function refreshStatus(){
  if(flight.current)return;flight.current=true;setBusy(true);setError("");
  try{const next=await transport.state();if(alive.current){setState(next);setReceipt(null);if(next.stage==="EMAIL_REQUIRED"){setSent(false);setCode("");}}}
  catch{if(alive.current)setError("Der Status konnte nicht geladen werden. Bitte erneut versuchen.");}
  finally{flight.current=false;if(alive.current)setBusy(false);}
 }
 function download(){
  if(!receipt)return;setDownloadError("");
  let url:string|undefined;const anchor=document.createElement("a");
  try{
   const blob=new Blob([JSON.stringify(receipt,null,2)],{type:"application/json"});
   url=URL.createObjectURL(blob);anchor.href=url;anchor.download="consent-receipt.json";document.body.appendChild(anchor);anchor.click();
  }catch{setDownloadError("Der Download konnte nicht gestartet werden. Ihre Entscheidungen sind gespeichert. Bitte versuchen Sie es erneut.");}
  finally{anchor.remove();if(url){const resource=url;setTimeout(()=>URL.revokeObjectURL(resource),1000);}}
 }
 if(receipt)return <div className={s.root}><Card className={`${s.sheet} ${s.receipt}`}>
 <header className={s.receiptHeader}><p className={s.receiptStatus} role="status">Entscheidungen gespeichert</p><h1 ref={receiptHeading} tabIndex={-1} className={s.title}>Ihre Bestätigung</h1><p>Ihre Entscheidungen wurden gespeichert. Bewahren Sie die Bestätigung für Ihre Unterlagen auf.</p></header>
 <dl className={s.receiptMeta}><div><dt>Für</dt><dd>{receipt.payload.subjectName}</dd></div><div><dt>Abgegeben von</dt><dd>{receipt.payload.actorName}</dd></div><div><dt>Zeitpunkt</dt><dd><time dateTime={receipt.payload.submittedAt}>{new Intl.DateTimeFormat("de-CH",{dateStyle:"medium",timeStyle:"short",timeZone:"UTC",hourCycle:"h23"}).format(new Date(receipt.payload.submittedAt))} (UTC)</time></dd></div></dl>
 {receipt.payload.template.wording.choiceMode==="CLUB_MEDIA"&&<section className={s.receiptDownload}><h2>Meine Erklärung verwalten</h2><p>Sie können den persönlichen Link bis zu seinem Ablauf erneut öffnen. {receipt.payload.subjectPersonId!==receipt.payload.actorPersonId?" Für jedes Kind gilt der jeweilige Link.":""}</p><p>{receipt.payload.template.wording.withdrawalInstructions}</p><Button type="button" className={s.action} disabled={busy} onClick={refreshStatus}>Entscheidung ändern oder widerrufen</Button>{error&&<p role="alert">{error}</p>}</section>}
 <section className={s.receiptDownload} aria-label="Bestätigung herunterladen"><Button className={s.action} onClick={download}>Bestätigung herunterladen</Button><p>JSON-Datei mit Ihrer Erklärung, der genauen Fassung und Ihren Entscheidungen.</p>{downloadError&&<p role="alert">{downloadError}</p>}</section>
 <details className={s.details}><summary>Wie ist die Bestätigung geschützt?</summary><p className={s.copy}>Das Plattformsiegel macht nachträgliche Änderungen prüfbar. Es ist keine qualifizierte elektronische Unterschrift der antwortenden Person.</p></details>
 </Card></div>;
 if(!state)return <p role="status">Wird geladen…</p>;
 if(state.stage==="DECLARATION")return <ConsentDeclaration view={state.view} submit={transport.declare} onComplete={outcome=>{
  if(outcome!=="ACCEPTED"){setState({stage:outcome==="DECLINED"?"DECLINED":"REVIEW_REQUIRED"});return;}
  void transport.state().then(next=>{if(alive.current)setState(next);}).catch(()=>{if(alive.current)setState({stage:"UNAVAILABLE"});});
 }}/>;
 if(state.stage==="CHOICES")return <ConsentForm state="VERIFIED" view={state.view} submit={async answers=>{
  const result=await transport.submit(answers);if(result.ok&&alive.current)setReceipt(result.receipt);return result;
 }}/>;
 if(state.stage==="EMAIL_REQUIRED")return <div className={s.root}><Card className={s.sheet}><h1 className={s.title}>E-Mail-Adresse bestätigen</h1>
 <p>Ein Code wird an die vom Verein hinterlegte Adresse gesendet. Die E-Mail-Bestätigung allein erteilt noch keine Medienfreigabe.</p>
 <form onSubmit={email} className={s.declarationForm}>{sent&&<label className={s.formField}><span className="fca-label">Bestätigungscode</span><input className={"fca-input "+s.textInput} autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={code} onChange={e=>setCode(e.target.value.replace(/[^0-9]/g,""))} disabled={busy} required/></label>}
 {error&&<p role="alert">{error}</p>}<Button className={s.action} type="submit" disabled={busy||(sent&&code.length!==6)}>{busy?"Bitte warten…":sent?"Code prüfen":"Code anfordern"}</Button>
 {sent&&<Button className={s.action} type="button" disabled={busy} onClick={()=>{setCode("");setSent(false);}}>Neuen Code anfordern</Button>}</form></Card></div>;
 const awaitingReview=state.stage==="REVIEW_REQUIRED";
 return <div className={s.root}><Card className={s.sheet}><h1 className={s.title}>{awaitingReview?"Prüfung durch den Verein":state.stage==="DECLINED"?"Erklärung nicht bestätigt":"Link nicht verfügbar"}</h1><p>{awaitingReview?"Ihre Angaben benötigen eine Prüfung durch den Verein. Danach können Sie hier Ihre Medienfreigabe abgeben. Prüfen Sie den Status erneut oder öffnen Sie später den ursprünglichen Link aus Ihrer E-Mail.":"Bitte wenden Sie sich bei Fragen an den Verein."}</p>{awaitingReview&&<Button className={s.action} disabled={busy} onClick={refreshStatus}>{busy?"Bitte warten…":"Status prüfen"}</Button>}{error&&<p role="alert">{error}</p>}</Card></div>;
}
