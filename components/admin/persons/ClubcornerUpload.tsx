"use client";
import {useState} from "react";
import {ArrowLeft,ArrowRight,UploadCloud} from "lucide-react";
import {PersonAvatar} from "@/components/shared/PersonAvatar";
import {checkClubcorner} from "@/app/(admin)/dashboard/mitglieder/import-actions";
import {CLUBCORNER_UPLOAD_LIMIT} from "@/lib/clubcorner/upload-contract";
import type {ClubcornerUploadPreview} from "@/lib/clubcorner/upload-preview";
import s from "./MemberUpload.module.css";
import c from "./ClubcornerUpload.module.css";
const identity={new:"Neue Person",existing:"Bestehende Person vorgeschlagen",review:"Personenzuordnung prüfen"};
const reason=(code:string)=>{
 if(code.startsWith("identity:"))return "Personenzuordnung prüfen";
 if(code.startsWith("player:"))return "Spielerteam zuordnen";
 if(code.startsWith("trainer:"))return "Trainerteam zuordnen";
 if(code.startsWith("staff:"))return "Staff-Team zuordnen";
 if(code.startsWith("functionary:"))return "Vereinsfunktion zuordnen";
 return ({"missing-contact":"Keine gültige E-Mail vorhanden","invalid-email":"E-Mail prüfen","staff-role-review":"Trainer-/Staff-Funktion prüfen","referee-role-review":"Schiedsrichter-Funktion prüfen","membership-review":"Mitgliedschaft und Eintritt prüfen","guardian-review":"Erziehungsberechtigte zuordnen"} as Record<string,string>)[code]??"Zuordnung prüfen";
};
export function ClubcornerUpload({tenantId,club,onBack}:{tenantId:string;club:string;onBack:()=>void}){
 const [members,setMembers]=useState<File|null>(null),[players,setPlayers]=useState<File|null>(null);
 const [preview,setPreview]=useState<ClubcornerUploadPreview|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const total=(members?.size??0)+(players?.size??0),tooLarge=total>CLUBCORNER_UPLOAD_LIMIT;
 const change=(kind:"members"|"players",file:File|null)=>{setPreview(null);setError("");if(kind==="members")setMembers(file);else setPlayers(file);};
 async function submit(page=1){
  if(!members||!players||busy||tooLarge)return;
  const form=new FormData();form.set("members",members);form.set("players",players);
  setBusy(true);setError("");setPreview(null);
  try{const response=await checkClubcorner(tenantId,form,page);if(response.ok)setPreview(response.result);else setError(response.message);}
  catch{setError("Die Prüfung ist momentan nicht verfügbar. Bitte erneut versuchen.");}
  finally{setBusy(false);}
 }
 return <><section className={s.box} aria-busy={busy}>
  <header><div><small>{club} · Mitglieder</small><h2>Clubcorner-Dateien prüfen</h2></div><button type="button" disabled={busy} onClick={onBack}><ArrowLeft size={16} aria-hidden/>Zur CSV-Vorlage</button></header>
  <p>Mitgliederverzeichnis und Spielerexport aus Clubcorner auswählen. Personen, Funktionen und Teamzuordnungen werden gemeinsam geprüft.</p>
  <fieldset disabled={busy} className={c.files}><legend className={c.legend}>Zwei Clubcorner-Exporte</legend>
   <label>Mitgliederverzeichnis<input type="file" accept=".csv,text/csv" onChange={e=>change("members",e.target.files?.[0]??null)}/></label>
   <label>Spielerexport<input type="file" accept=".csv,text/csv" onChange={e=>change("players",e.target.files?.[0]??null)}/></label>
  </fieldset>
  <p>Original-CSV in UTF-8 oder Windows-1252. Beide Dateien zusammen maximal 750 KB. Dateien werden für diese Vorschau verarbeitet und nicht gespeichert.</p>
  {tooLarge&&<p role="alert">Die Dateien sind zusammen zu gross. Maximal 750 KB auswählen.</p>}
  <div className={s.bar}><span>{members&&players?"Beide Dateien ausgewählt":"Beide Dateien auswählen"}</span><button type="button" className={s.primary} disabled={!members||!players||busy||tooLarge} onClick={()=>void submit()}><UploadCloud size={16} aria-hidden/>{busy?"Wird geprüft …":"Dateien prüfen"}</button></div>
  {busy&&<p role="status">Dateien und aktuelle Vereinsdaten werden geprüft.</p>}
  {error&&<p role="alert">{error}</p>}
  {preview&&<>
   <div className={c.metrics} role="status"><div>Personen<b>{preview.summary.members}</b></div><div>Neu<b>{preview.summary.newPeople}</b></div><div>Bestehend vorgeschlagen<b>{preview.summary.existingPeople}</b></div><div>Zu prüfen<b>{preview.summary.reviewPeople}</b></div></div>
   <p>{preview.summary.players} Spieler/innen · {preview.summary.trainers} Trainer/innen · {preview.summary.staff} Staff · {preview.summary.functionaries} Funktionäre · {preview.summary.referees+preview.summary.miniReferees} Schiedsrichter/innen</p>
   <p>{preview.summary.playerRows} Spielerregistrierungen · {preview.summary.uniquePassNumbers} Passnummern · {preview.summary.missingContact} Personen ohne gültige E-Mail</p>
   {preview.unresolvedPlayerCount>0&&<details><summary>{preview.unresolvedPlayerCount} Spielerregistrierungen ohne eindeutige Personenzuordnung</summary><p>Diese Registrierungen müssen vor einer Übernahme geklärt werden.</p><ul>{preview.unresolvedPlayers.map(p=><li key={p.passNumber}>Passnummer {p.passNumber} · Personenzuordnung prüfen</li>)}</ul>{preview.unresolvedPlayerCount>50&&<p>Erste 50 Registrierungen</p>}</details>}
   <div className={c.people} aria-label="Personenvorschau">{preview.rows.map(row=><article key={row.personId} className={c.row}>
    <div className={c.name}><PersonAvatar name={row.firstName+" "+row.lastName} imageUrl={row.imageUrl}/><div><strong>{row.firstName} {row.lastName}</strong><small>{identity[row.identity]}</small></div></div>
    {row.teams.length>0&&<p className={c.teams}>{[...new Set(row.teams.map(t=>t.name))].join(" · ")}</p>}
    {row.reasons.length>0&&<p>{[...new Set(row.reasons.map(reason))].join(" · ")}</p>}
    {row.unresolvedAssignments.length>0&&<p>{row.unresolvedAssignments.map(a=>a.source).filter(Boolean).join(" · ")}</p>}
   </article>)}</div>
   <nav className={s.bar} aria-label="Seiten der Personenvorschau"><button type="button" disabled={busy||preview.page<=1} onClick={()=>void submit(preview.page-1)}><ArrowLeft size={16} aria-hidden/>Zurück</button><span>Seite {preview.page} von {preview.pages}</span><button type="button" disabled={busy||preview.page>=preview.pages} onClick={()=>void submit(preview.page+1)}>Weiter<ArrowRight size={16} aria-hidden/></button></nav>
   <p className={s.notice}>Vorschau: Es wurden keine Daten übernommen. Bestehende Personen werden anhand von Name und Geburtsdatum vorgeschlagen. Personen, Mitgliedschaften und Funktionen müssen vor einer Übernahme eindeutig zugeordnet sein.</p>
  </>}
 </section><div className="sce-chalk-play" aria-hidden="true"/></>;
}
