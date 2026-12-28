"use client";
import { DocumentUploadField } from "@/components/admin/shared/DocumentUploadField";
import {useState} from "react";
import {ArrowLeft,ArrowRight,UploadCloud} from "lucide-react";
import {PersonRolePills} from "./PersonRolePills";
import {PersonAvatar} from "@/components/shared/PersonAvatar";
import {SwitchToggle} from "@/components/ui/SwitchToggle";
import {checkClubcorner,confirmClubcorner} from "@/app/(admin)/dashboard/mitglieder/import-actions";
import {CLUBCORNER_UPLOAD_LIMIT,CLUBCORNER_LIMIT_REASONS,CLUBCORNER_SELECTION_REASONS,type ClubcornerSelection} from "@/lib/clubcorner/upload-contract";
import type {ClubcornerTeamChoice} from "@/lib/clubcorner/review-team-choices";
import type {ClubcornerUploadPreview} from "@/lib/clubcorner/upload-preview";
import {emptyDetailChoices,type ClubcornerDetailChoices} from "@/lib/clubcorner/review-detail-choices";
import {ClubcornerMembershipReview,ClubcornerPersonDetailReview,ClubcornerNewGuardianReview} from "./ClubcornerDetailReview";
import {ClubcornerRoleReview,IndividualCoachReview} from "./ClubcornerRoleReview";
import {guardianDraftId} from "@/lib/clubcorner/plan-new-guardians";
import type {ClubcornerRoleChoice} from "@/lib/clubcorner/review-role-choices";
import {ClubcornerImportConfirmation} from "./ClubcornerImportConfirmation";
import type {ClubcornerConfirmationReview} from "@/lib/clubcorner/review-execution";
import {ClubcornerImportHistory} from "./ClubcornerImportHistory";
import s from "./MemberUpload.module.css";
import c from "./ClubcornerUpload.module.css";
const identity={new:"Neue Person",existing:"Bestehende Person vorgeschlagen",review:"Personenzuordnung prüfen"};
const reason=(code:string)=>{
 if(code==="contact-data-review")return "Kontakt- und Adressdaten prüfen";
 if(Object.hasOwn(CLUBCORNER_SELECTION_REASONS,code))return CLUBCORNER_SELECTION_REASONS[code as keyof typeof CLUBCORNER_SELECTION_REASONS];
 if(code.startsWith("identity:"))return "Personenzuordnung prüfen";
 if(code.startsWith("player:"))return "Spielerteam zuordnen";
 if(code.startsWith("trainer:"))return "Trainerteam zuordnen";
 if(code.startsWith("staff:"))return "Staff-Team zuordnen";
 if(code.startsWith("functionary:"))return "Vereinsfunktion zuordnen";
 return ({...CLUBCORNER_LIMIT_REASONS,"missing-contact":"Keine gültige E-Mail vorhanden","invalid-email":"E-Mail prüfen","staff-role-review":"Trainer-/Staff-Funktion prüfen","referee-role-review":"Schiedsrichter-Funktion prüfen","membership-review":"Mitgliedschaft und Eintritt prüfen","guardian-review":"Erziehungsberechtigte zuordnen"} as Record<string,string>)[code]??"Zuordnung prüfen";
};
export function ClubcornerUpload({tenantId,club,onBack}:{tenantId:string;club:string;onBack:()=>void}){
 const [suggestions,setSuggestions]=useState<{emails:Map<string,string>;names:Map<string,string>}|null>(null);
 const [members,setMembers]=useState<File|null>(null),[players,setPlayers]=useState<File|null>(null);
 const [preview,setPreview]=useState<ClubcornerUploadPreview|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const [teamChoices,setTeamChoices]=useState(new Map<string,ClubcornerTeamChoice>()),[choicesDirty,setChoicesDirty]=useState(false);
 const [detailChoices,setDetailChoices]=useState<ClubcornerDetailChoices>(emptyDetailChoices),[guardianQuery,setGuardianQuery]=useState("");
 const [contactMode,setContactMode]=useState<"new-only"|"fill-empty">("new-only");
 const [roleChoices,setRoleChoices]=useState<ClubcornerRoleChoice[]>([]);
 const [selection,setSelection]=useState<ClubcornerSelection>("all");
 const [holdUnresolved,setHoldUnresolved]=useState(false);
 const [confirmationReview,setConfirmationReview]=useState<ClubcornerConfirmationReview|null>(null),[approved,setApproved]=useState(false);
 const updateRoles=(value:ClubcornerRoleChoice[])=>{setRoleChoices(value);setChoicesDirty(true);setConfirmationReview(null);setApproved(false);};
 const updateDetails=(choices:ClubcornerDetailChoices)=>{const used=new Set(choices.guardians.map(g=>g.guardianPersonId));setDetailChoices({...choices,...(choices.newGuardians?{newGuardians:choices.newGuardians.filter(g=>used.has(guardianDraftId(g)))}:{})});setChoicesDirty(true);setConfirmationReview(null);setApproved(false);};
 const total=(members?.size??0)+(players?.size??0),tooLarge=total>CLUBCORNER_UPLOAD_LIMIT;
 const change=(kind:"members"|"players",file:File|null)=>{setSuggestions(null);if(selection!=="contacts"){setSelection("all");setHoldUnresolved(false);}setPreview(null);setError("");setTeamChoices(new Map());setDetailChoices(emptyDetailChoices());setGuardianQuery("");setContactMode("new-only");setRoleChoices([]);setChoicesDirty(false);setConfirmationReview(null);setApproved(false);if(kind==="members")setMembers(file);else setPlayers(file);};
 function makeForm(){
  if(!members||!players||busy||tooLarge)return;
  const encoded=JSON.stringify([...teamChoices.values()]);
  if(new Blob([encoded]).size>100000){setError("Zu viele Teamzuordnungen für eine Prüfung. Bitte Zuordnungen zurücksetzen.");return;}
  if(detailChoices.newGuardians?.some(g=>!g.firstName.trim()||!g.lastName.trim()||g.email!==""&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(g.email))){setError("Vorname, Nachname und eine gültige optionale E-Mail für neue Kontaktpersonen eingeben.");return;}
  const encodedRoles=JSON.stringify(roleChoices);
  const encodedDetails=JSON.stringify(detailChoices);
  if(new Blob([encodedDetails]).size>100000){setError("Zu viele Kontaktzuordnungen für eine Prüfung. Bitte Auswahl reduzieren.");return;}
  if(new Blob([encodedRoles]).size>100000||new Blob([encoded,encodedDetails,encodedRoles]).size>200000){setError("Zu viele Zuordnungen für eine Prüfung. Bitte Auswahl reduzieren.");return;}
  const form=new FormData();form.set("holdUnresolved",String(holdUnresolved));if(holdUnresolved)form.set("selection",selection);form.set("contactMode",contactMode);form.set("roleChoices",encodedRoles);form.set("detailChoices",encodedDetails);form.set("guardianQuery",guardianQuery);form.set("members",members);form.set("players",players);form.set("teamChoices",encoded);
  return form;
 }
 async function submit(page=1){
  const form=makeForm();if(!form)return;
  setBusy(true);setError("");setPreview(null);setConfirmationReview(null);
  try{const response=await checkClubcorner(tenantId,form,page);if(response.ok){
   if(!suggestions && members && players && response.result.rows.some(row=>row.guardianCount>0)){
    try{
     const {guardianContactSuggestions}=await import("@/lib/clubcorner/guardian-email-suggestions");
     const [directory,registrations]=await Promise.all([members.arrayBuffer(),players.arrayBuffer()]);
     setSuggestions(guardianContactSuggestions(new Uint8Array(directory),new Uint8Array(registrations)));
    }catch{
     // A failed local read must leave the entry editable and empty.
     setSuggestions({emails:new Map(),names:new Map()});
    }
   }
   setPreview(response.result);if(response.result.contactMode)setContactMode(response.result.contactMode);setDetailChoices(response.result.detailReview.selected);setRoleChoices(response.result.roleReview.selected);setTeamChoices(new Map(response.result.teamReview.selected.map(v=>[JSON.stringify([v.kind,v.source]),v])));setChoicesDirty(false);}else{setError(response.message);if("resetChoices" in response&&response.resetChoices){setTeamChoices(new Map());setDetailChoices(emptyDetailChoices());setRoleChoices([]);setChoicesDirty(false);}}}
  catch{setError("Die Prüfung ist momentan nicht verfügbar. Bitte erneut versuchen.");}
  finally{setBusy(false);}
 }
 async function prepareConfirmation(digest=""){
  const form=makeForm();if(!form)return;
  setBusy(true);setError("");
  try{
   const response=await confirmClubcorner(tenantId,form,digest);
   if(response.ok){setConfirmationReview(response.result);setApproved(false);}
   else{setError(response.message);if("resetConfirmation" in response&&response.resetConfirmation)setConfirmationReview(null);}
  }catch{setError("Die Übernahme ist momentan nicht verfügbar. Bitte erneut prüfen.");setConfirmationReview(null);}
  finally{setBusy(false);}
 }
 if(confirmationReview?.committed)return <><ClubcornerImportConfirmation review={confirmationReview} approved={false} onApprove={()=>{}} onConfirm={()=>{}} onBack={()=>{}} busy={false}/><ClubcornerImportHistory tenantId={tenantId}/></>;
 return <><section className={s.box} aria-busy={busy}>
  <header><div><small>{club} · Mitglieder</small><h2>Clubcorner-Dateien prüfen</h2></div><button type="button" disabled={busy} onClick={onBack}><ArrowLeft size={16} aria-hidden/>Zur CSV-Vorlage</button></header>
  <p>Mitgliederverzeichnis und Spielerexport aus Clubcorner auswählen. Für den Datenschutz genügt die Prüfung der Personen und Kontaktdaten.</p>
  <fieldset disabled={busy} className={c.files}><legend className={c.legend}>Zwei Clubcorner-Exporte</legend>
   <DocumentUploadField label="Mitgliederverzeichnis" hint="Hier ablegen · CSV · zusammen max. 750 KB" disabled={busy}><input aria-label="Mitgliederverzeichnis" tabIndex={-1} type="file" accept=".csv,text/csv" onChange={e=>change("members",e.target.files?.[0]??null)}/></DocumentUploadField>
   <DocumentUploadField label="Spielerexport" hint="Hier ablegen · CSV · zusammen max. 750 KB" disabled={busy}><input aria-label="Spielerexport" tabIndex={-1} type="file" accept=".csv,text/csv" onChange={e=>change("players",e.target.files?.[0]??null)}/></DocumentUploadField>
  </fieldset>
  <p>Original-CSV in UTF-8 oder Windows-1252. Beide Dateien zusammen maximal 750 KB. Dateien werden für diese Vorschau verarbeitet und nicht gespeichert.</p>
  <SwitchToggle id="clubcorner-contacts-only" label="Nur Personen und Kontaktdaten" checked={selection==="contacts"} disabled={busy} onChange={value=>{
   setSelection(value?"contacts":"all");setHoldUnresolved(value);setPreview(null);setError("");setTeamChoices(new Map());
   setDetailChoices(emptyDetailChoices());setGuardianQuery("");setRoleChoices([]);setChoicesDirty(false);setConfirmationReview(null);setApproved(false);
  }}/>
  {selection==="contacts"&&<p>Alle bekannten E-Mail-Adressen bleiben bei der jeweiligen Person als Kontaktdaten erhalten. Keine Team-, Rollen- oder Elternzuordnung. Unklare Identitäten werden zurückgestellt. Es werden keine E-Mails verschickt.</p>}
  {tooLarge&&<p role="alert">Die Dateien sind zusammen zu gross. Maximal 750 KB auswählen.</p>}
  <div className={s.bar}><span>{members&&players?"Beide Dateien ausgewählt":"Beide Dateien auswählen"}</span><button type="button" className={s.primary} disabled={!members||!players||busy||tooLarge} onClick={()=>void submit()}><UploadCloud size={16} aria-hidden/>{busy?"Wird geprüft …":choicesDirty?"Zuordnungen prüfen":"Dateien prüfen"}</button></div>
  {busy&&<p role="status">Dateien und aktuelle Vereinsdaten werden geprüft.</p>}
  {error&&<p role="alert">{error}</p>}
  {preview&&<>
   <div className={c.metrics} role="status"><div>Personen<b>{preview.summary.members}</b></div><div>Neu<b>{preview.summary.newPeople}</b></div><div>Bestehend vorgeschlagen<b>{preview.summary.existingPeople}</b></div><div>Zu prüfen<b>{preview.summary.reviewPeople}</b></div></div>
   {selection==="contacts"?preview.summary.contactCoverage&&<div>
    <p><strong>Kontaktdaten der berücksichtigten Personen</strong></p>
    <p>Mit E-Mail · {preview.summary.contactCoverage.withEmail} · Davon mit mehreren Adressen · {preview.summary.contactCoverage.withMultiple} · Ohne E-Mail · {preview.summary.contactCoverage.withoutEmail}</p>
    <p>E-Mail-Adressen pro Person gezählt · {preview.summary.contactCoverage.personAddresses} · Unterschiedliche Adressen · {preview.summary.contactCoverage.distinctAddresses} · Davon gemeinsam genutzt · {preview.summary.contactCoverage.sharedAddresses}</p>
    <p>Gleiche Adressen zählen pro Person nur einmal. Auch bei einem gemeinsamen Postfach braucht jede Person eine eigene Entscheidung.</p>
   </div>:<>
   <p>Spieler/innen: {preview.summary.players} · Trainer/innen: {preview.summary.trainers} · Staff: {preview.summary.staff} · Vereinsfunktionen: {preview.summary.functionaries} · Schiedsrichter/innen: {preview.summary.referees+preview.summary.miniReferees}</p>
   <p>{preview.summary.playerRows} Spielerregistrierungen · {preview.summary.uniquePassNumbers} Passnummern · {preview.summary.missingContact} {preview.summary.missingContact===1?"Person":"Personen"} ohne gültige E-Mail</p>
   </>}
   {preview.unresolvedPlayerCount>0&&<details><summary>{preview.unresolvedPlayerCount} Spielerregistrierungen ohne eindeutige Personenzuordnung</summary><p>Diese Registrierungen zuerst klären oder ausdrücklich zurückstellen.</p><ul>{preview.unresolvedPlayers.map(p=><li key={p.passNumber}>Passnummer {p.passNumber} · Personenzuordnung prüfen</li>)}</ul>{preview.unresolvedPlayerCount>50&&<p>Erste 50 Registrierungen</p>}</details>}
   <div className={s.notice}>{selection!=="contacts"&&<><SwitchToggle id="clubcorner-hold-unresolved" label="Offene Datensätze für später zurückstellen" checked={holdUnresolved} disabled={busy} onChange={value=>{setHoldUnresolved(value);setSelection("all");setChoicesDirty(true);setConfirmationReview(null);setApproved(false);}}/>
    <p>Personen mit offenen Prüfpunkten und nicht zugeordnete Spielerregistrierungen werden vollständig zurückgestellt. Ihre Quellenreferenzen und Gründe bleiben beim abgeschlossenen Import erhalten. Es entstehen für zurückgestellte Personen keine Profile, Zuordnungen oder Einladungen. Die Originaldateien für eine spätere Klärung aufbewahren.</p>
    {holdUnresolved&&<div className={s.grid}><label>Personenauswahl
     <select className={c.selection} disabled={busy} value={selection} onChange={event=>{
      setSelection(event.target.value as ClubcornerSelection);setChoicesDirty(true);setConfirmationReview(null);setApproved(false);
     }}>
      <option value="all">Alle geprüften Personen</option>
      <option value="active">Aktive Personen</option>
      <option value="staff">Nur Vereinsfunktionen</option>
     </select></label>
     {selection==="active"&&<p>Eine aktive Mitgliedschaft oder eine aktive Funktion als Spieler/in, Trainer/in, Staff, Funktionär/in oder Schiedsrichter/in ist erforderlich. Ein Spielerpass allein genügt nicht.</p>}
     {selection==="staff"&&<p>Nur aktive Trainer/innen, Staff, Funktionärinnen und Funktionäre sowie Schiedsrichter/innen. Weitere Rollen derselben Person bleiben Teil der Prüfung.</p>}
    </div>}
    </>}
    {!choicesDirty&&preview.holdReview?.enabled&&<p>{preview.holdReview.includedPeople} Personen zur Übernahme · {preview.holdReview.heldPeople} Personen und {preview.holdReview.heldPlayers} Spielerregistrierungen zurückgestellt.</p>}
   </div>
   {preview.teamReview.sources.length>0&&<details open><summary>Teams zuordnen · {preview.teamReview.sourceCount} Teamangaben</summary>
    <p>Jeweils das bestehende SCE-Team auswählen. Turniergruppen desselben Kaders dem gleichen Team zuordnen.</p>
    <fieldset className={s.grid} disabled={busy}>{preview.teamReview.sources.map(item=>{
     const id=JSON.stringify([item.kind,item.source]);
     const label=({player:"Spielerteam",trainer:"Trainerteam",staff:"Staff-Team"} as const)[item.kind];
     return <label key={id}>{label} · {item.label}<small>{item.affectedPeople} {item.affectedPeople===1?"Person":"Personen"}</small><select value={teamChoices.get(id)?.teamSeasonId??""} onChange={event=>{
      const next=new Map(teamChoices);if(event.target.value)next.set(id,{kind:item.kind,source:item.source,teamSeasonId:event.target.value});else next.delete(id);setTeamChoices(next);setChoicesDirty(true);setConfirmationReview(null);setApproved(false);
     }}><option value="">Bitte zuordnen</option>{preview.teamReview.options.map(team=><option key={team.id} value={team.id}>{team.name}</option>)}</select></label>;
    })}</fieldset>
    {preview.teamReview.sourceCount>500&&<p>Erste 500 Teamangaben. Weitere Zuordnungen bleiben offen.</p>}
    <button type="button" disabled={busy||!teamChoices.size} onClick={()=>{setTeamChoices(new Map());setChoicesDirty(true);setConfirmationReview(null);setApproved(false);}}>Teamzuordnungen zurücksetzen</button>
   </details>}
   <fieldset className={s.grid} disabled={busy}><legend>Kontaktdaten übernehmen</legend><label>Bestehende Personen<select value={contactMode} onChange={event=>{setContactMode(event.target.value as "new-only"|"fill-empty");setChoicesDirty(true);setConfirmationReview(null);setApproved(false);}}>
    <option value="new-only">Bestehende Kontaktdaten unverändert lassen</option><option value="fill-empty">Nur leere Kontaktfelder ergänzen</option></select></label>
    <p>Neue Personen erhalten eigene E-Mail, Telefon und Adresse. Vorhandene Werte bleiben erhalten. Eine teilweise vorhandene Adresse wird vollständig beibehalten. Weitere Exportfelder bleiben geschützt als Importquelle einsehbar.</p>
   </fieldset>
   <ClubcornerRoleReview preview={preview} choices={roleChoices} onChange={updateRoles} busy={busy}/>
   <ClubcornerNewGuardianReview sourceNames={suggestions?.names} choices={detailChoices} onChange={updateDetails} busy={busy}/>
   <ClubcornerMembershipReview preview={preview} choices={detailChoices} onChange={updateDetails} busy={busy}/>
   {preview.rows.some(row=>row.guardianCount>0)&&<fieldset className={c.files} disabled={busy}><legend className={c.legend}>Bestehende Kontaktpersonen suchen</legend>
    <label>Kontaktperson suchen<input type="search" maxLength={100} value={guardianQuery} onChange={event=>{setGuardianQuery(event.target.value);setChoicesDirty(true);setConfirmationReview(null);setApproved(false);}} placeholder="Vorname oder Nachname"/></label>
    <p>{preview.detailReview.guardianMatchCount} passende Personen. Die ersten 100 Treffer und ausgewählte Personen dieser Seite stehen zur Auswahl. Suche mit «Zuordnungen prüfen» anwenden.</p>
   </fieldset>}
   {choicesDirty&&<p className={s.notice} aria-live="polite">Auswahl oder Zuordnungen geändert. Bitte erneut prüfen, um die aktualisierte Vorschau zu sehen.</p>}
   <div className={c.people} aria-label="Personenvorschau">{preview.rows.map(row=><article key={row.personId} className={c.row}>
    <div className={c.name}><PersonAvatar name={row.firstName+" "+row.lastName} imageUrl={row.imageUrl}/><div><strong>{row.firstName} {row.lastName}</strong><small>{identity[row.identity]}</small></div></div>
    <PersonRolePills roles={row.sourceRoles} fromExport/>
    {row.teams.length>0&&<p className={c.teams}>{[...new Set(row.teams.map(t=>t.name))].join(" · ")}</p>}
    {row.reasons.length>0&&<p>{preview.holdReview?.enabled?"Zurückgestellt · ":""}{[...new Set(row.reasons.map(reason))].join(" · ")}</p>}
    {row.unresolvedAssignments.length>0&&<p>{row.unresolvedAssignments.map(a=>a.source).filter(Boolean).join(" · ")}</p>}
    {selection!=="contacts"&&row.sourceRoles.includes("TRAINER")&&preview.summary.trainers>1&&<IndividualCoachReview row={row} choices={roleChoices} onChange={updateRoles} busy={busy}/>}
    <ClubcornerPersonDetailReview guardianEmails={suggestions?.emails} row={row} preview={preview} choices={detailChoices} onChange={updateDetails} busy={busy}/>
   </article>)}</div>
   <nav className={s.bar} aria-label="Seiten der Personenvorschau"><button type="button" disabled={busy||preview.page<=1} onClick={()=>void submit(preview.page-1)}><ArrowLeft size={16} aria-hidden/>Zurück</button><span>Seite {preview.page} von {preview.pages}</span><button type="button" disabled={busy||preview.page>=preview.pages} onClick={()=>void submit(preview.page+1)}>Weiter<ArrowRight size={16} aria-hidden/></button></nav>
   {preview.executionAvailable?<div className={s.bar}><span>Alle Zuordnungen erneut prüfen und bestätigen.</span><button type="button" className={s.primary} disabled={busy||choicesDirty||preview.requiresReview} onClick={()=>void prepareConfirmation()}>Zur Bestätigung</button></div>:<p className={s.notice}>Die Übernahme ist für diese Umgebung noch nicht freigegeben. Die Vorschau bleibt verfügbar.</p>}
   <p className={s.notice}>Vorschau: Es wurden keine Daten übernommen. Bestehende Personen werden anhand von Name und Geburtsdatum vorgeschlagen. Personen, Mitgliedschaften und Funktionen müssen vor einer Übernahme eindeutig zugeordnet sein.</p>
  </>}
 </section><ClubcornerImportHistory tenantId={tenantId}/>{confirmationReview&&<ClubcornerImportConfirmation review={confirmationReview} approved={approved} onApprove={setApproved} onConfirm={()=>void prepareConfirmation(confirmationReview.digest)} onBack={()=>{setConfirmationReview(null);setApproved(false);}} busy={busy}/>}</>;
}



