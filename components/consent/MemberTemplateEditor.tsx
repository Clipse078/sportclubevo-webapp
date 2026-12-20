"use client";
import {SwitchToggle} from "@/components/ui/SwitchToggle";
import {useState} from "react";
import {saveMemberTemplate,approveInitialMemberTemplate} from "@/app/(admin)/dashboard/mitglieder/template-actions";
import {invitationCopy} from "@/lib/consent/invitation-copy";
import type {MemberTemplateFields} from "@/lib/consent/member-template";

const fields:[keyof MemberTemplateFields,string,number,number][]=[
 ["subject","Betreff",1,180],["body","Nachricht",7,3500],
 ["title","Titel der Erklärung",1,300],["introduction","Verwendung von Bildern und Videos",9,12000],
 ["selfDeclaration","Erklärung für Erwachsene",2,6000],["guardianDeclaration","Erklärung für Eltern und Erziehungsberechtigte",3,6000],
 ["controller","Verantwortliche Stelle und Kontakt",2,2000],["privacyNotice","Datenschutz",5,12000],
 ["withdrawalInstructions","Änderung und Widerruf",4,6000]
];
export function MemberTemplateEditor({initial}:{initial:{fields:MemberTemplateFields;revision:string;saved:boolean;club:string;canApprove?:boolean}}){
 const [values,setValues]=useState(initial.fields),[revision,setRevision]=useState(initial.revision);
 const [preview,setPreview]=useState(false),[busy,setBusy]=useState(false);
 const [message,setMessage]=useState(initial.saved?"Gespeicherter Entwurf":"");
 const [saved,setSaved]=useState(initial.saved),[confirm,setConfirm]=useState(false);
 async function approve(){
  if(!confirm||!saved||busy)return;
  setBusy(true);
  try{
   if(await approveInitialMemberTemplate(revision,true)){
    setSaved(false);setMessage("Vorlage freigegeben. Es wurden keine E-Mails versendet.");
   }else setMessage("Keine Freigabe möglich. Bitte prüfen Sie die aktuelle Version, bestehende Freigaben und Ihre Berechtigung.");
  }catch{setMessage("Status unklar. Bitte laden Sie die Seite neu.");}
  finally{setConfirm(false);setBusy(false);}
 }
 const mail=invitationCopy(values,"[Persönlicher Link]","[Ablaufdatum]",false);
 async function save(){
  if(!preview||busy)return;
  setBusy(true);
  try{
   const r=await saveMemberTemplate(revision,values);
   if(r.ok){setSaved(true);setRevision(r.revision);setMessage("Entwurf gespeichert. Freigabe und Versand erfolgen separat.");}
   else setMessage("stale" in r?"Die Vorlage hat sich geändert. Bitte laden Sie die Seite neu.":"Speichern fehlgeschlagen. Bitte prüfen Sie Pflichtfelder, Berechtigung und E-Mail-Text.");
  }catch{setMessage("Entwurf konnte nicht gespeichert werden. Bitte prüfen Sie die Verbindung.");}
  finally{setBusy(false);}
 }
 return <div className="max-w-4xl space-y-5 pb-8">
  <p className="text-sm">{initial.club} · Die Vorlage gilt nur für diesen Verein. Bereits vorbereitete Einladungen und frühere Antworten bleiben unverändert.</p>
  {message&&<p role="status" className="rounded-xl border p-3">{message}</p>}
  {!preview?<form className="space-y-4" onSubmit={e=>{e.preventDefault();setMessage("");setPreview(true);}}>
   {fields.map(([key,label,rows,maxLength])=><div key={key}>
    {key==="subject"&&<><h2 className="text-lg font-semibold">Einladungs-E-Mail</h2><p className="mb-3 text-sm">Nur Text ohne Links oder HTML. SCE ergänzt den persönlichen Link, die Gültigkeit und Hinweise automatisch.</p></>}
    {key==="title"&&<><h2 className="mt-6 text-lg font-semibold">Datenschutzerklärung</h2><p className="mb-3 text-sm">Eine gemeinsame Entscheidung für Website, soziale Medien und Druck. Keine Sponsorwerbung oder separate Namensfreigabe.</p></>}
    <label className="block text-sm font-semibold">{label}
     <textarea rows={rows} required maxLength={maxLength} value={values[key]} className="mt-1 block w-full rounded-xl border border-[var(--border)] bg-white p-3 text-base font-normal text-slate-900" onChange={e=>{setSaved(false);setConfirm(false);setMessage("");setValues({...values,[key]:e.target.value});}}/>
    </label>
   </div>)}
   <button className="rounded-xl bg-slate-900 px-5 py-3 font-semibold text-white" type="submit">Vorschau anzeigen</button>
  </form>:<>
   <article className="space-y-3 rounded-xl border p-5"><h2 className="font-semibold">E-Mail · {mail.subject}</h2><p className="whitespace-pre-wrap break-words">{mail.text}</p></article>
   <article className="space-y-3 rounded-xl border p-5"><h2 className="text-xl font-semibold">{values.title}</h2>
    {fields.slice(3).map(([key,label])=><div key={key}><h3 className="font-semibold">{label}</h3><p className="whitespace-pre-wrap break-words">{values[key]}</p></div>)}
    <fieldset disabled className="space-y-2">
     <legend className="font-semibold">Ihre Entscheidung</legend>
     <p className="text-sm">Vorschau · Nur Mitglieder oder Erziehungsberechtigte können im persönlichen Formular eine Antwort auswählen.</p>
     {["Ja, ich stimme zu.", "Nein, ich stimme nicht zu."].map(label=>
      <label key={label} className="flex items-center gap-3 rounded-xl border p-3">
       <input type="radio" disabled className="h-5 w-5" />{label}
      </label>)}
    </fieldset>
   </article>
   <div className="flex flex-wrap gap-3">
    <button type="button" disabled={busy} className="rounded-xl border px-4 py-3" onClick={()=>{setConfirm(false);setPreview(false);}}>Bearbeiten</button>
    <button type="button" disabled={busy} className="rounded-xl bg-slate-900 px-4 py-3 font-semibold text-white" onClick={()=>void save()}>Entwurf speichern</button>
   </div>
   {initial.canApprove&&saved&&<div className="space-y-3 rounded-xl border p-4"><SwitchToggle id="approve-member-template" checked={confirm} disabled={busy} onChange={setConfirm} label="Ich habe die E-Mail, die Erklärung und die Angaben zur Vertretung geprüft und möchte diese Erstfassung für den Verein freigeben."/><button type="button" disabled={!confirm||busy} className="rounded-xl border px-4 py-3 disabled:opacity-50" onClick={()=>void approve()}>Vorlage freigeben · kein Versand</button></div>}
  </>}
 </div>;
}
