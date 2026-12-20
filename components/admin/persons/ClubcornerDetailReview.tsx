"use client";
import type {ClubcornerDetailChoices} from "@/lib/clubcorner/review-detail-choices";
import type {ClubcornerUploadPreview} from "@/lib/clubcorner/upload-preview";
import type {MembershipKind} from "@/lib/clubcorner/plan-member-details";
import {guardianDraftId} from "@/lib/clubcorner/plan-new-guardians";
import s from "./MemberUpload.module.css";
import c from "./ClubcornerUpload.module.css";
const labels:Record<MembershipKind,string>={ACTIVE_MEMBER:"Aktivmitglied",PASSIVE_MEMBER:"Passivmitglied",HONORARY_MEMBER:"Ehrenmitglied",OTHER:"Andere Mitgliedschaft"};
export function ClubcornerMembershipReview({preview,choices,onChange,busy}:{preview:ClubcornerUploadPreview;choices:ClubcornerDetailChoices;onChange:(choices:ClubcornerDetailChoices)=>void;busy:boolean}){
 if(!preview.detailReview.sources.length)return null;
 return <details open><summary>Mitgliedschaften zuordnen</summary>
  <p>Jede Kategorie aus der Datei ausdrücklich einer Mitgliedschaft zuordnen. Spieler- und Trainerrollen begründen keine Mitgliedschaft.</p>
  {preview.detailReview.sourceCount>500&&<p>Die ersten 500 Kategorien werden angezeigt. Weitere Kategorien bleiben zur Prüfung offen.</p>}
  <fieldset className={s.grid} disabled={busy}>{preview.detailReview.sources.map(source=><label key={source.source}>Mitgliedschaft · {source.source||"Ohne Kategorie"}<small>{source.affectedPeople} {source.affectedPeople===1?"Person":"Personen"}</small>
   <select value={choices.membershipTypes.find(c=>c.source===source.source)?.target??""} onChange={event=>onChange({...choices,membershipTypes:[...choices.membershipTypes.filter(c=>c.source!==source.source),...(event.target.value?[{source:source.source,target:event.target.value as MembershipKind}]:[])]})}>
    <option value="">Bitte zuordnen</option>{Object.entries(labels).map(([value,label])=><option key={value} value={value}>{label}</option>)}
   </select></label>)}</fieldset>
 </details>;
}
const issueLabels:Record<string,string>={
 "unmapped-membership-type":"Mitgliedschaftskategorie zuordnen",
 "ambiguous-membership-type":"Mitgliedschaftskategorie ist nicht eindeutig",
 "missing-or-invalid-membership-start":"Eintrittsdatum fehlt oder ist ungültig",
 "existing-membership-needs-review":"Bestehende Mitgliedschaft weicht ab und bleibt unverändert",
 "guardian-person-review-required":"Bestehende Person oder neue Kontaktperson ausdrücklich zuordnen",
 "invalid-guardian-person":"Kontaktperson ist nicht verfügbar oder identisch mit der betroffenen Person",
 "new-guardian-name-needs-review":"Eine Person oder weitere Vormerkung mit diesem Namen ist vorhanden. Bestehende Person oder dieselbe Vormerkung ausdrücklich auswählen.",
 "duplicate-guardian-target":"Für beide Kontakte wurde dieselbe Person ausgewählt",
 "existing-guardian-link-needs-review":"Bestehende Beziehung weicht ab und bleibt unverändert",
 "existing-primary-guardian-needs-review":"Eine andere primäre Kontaktperson ist bereits vorhanden",
};
export function ClubcornerPersonDetailReview({row,preview,choices,onChange,busy,guardianEmails}:{guardianEmails?:ReadonlyMap<string,string>|null;row:ClubcornerUploadPreview["rows"][number];preview:ClubcornerUploadPreview;choices:ClubcornerDetailChoices;onChange:(choices:ClubcornerDetailChoices)=>void;busy:boolean}){
 const details=row.details;
 if(!details.membership&&!details.guardians.length)return null;
 const contactLabels=new Map<string,string>();
 if(details.guardians.length){
  for(const person of preview.detailReview.guardianOptions)contactLabels.set(person.id,person.name+" · "+person.id.slice(-8));
  for(const draft of choices.newGuardians??[]){
   const name=(draft.firstName+" "+draft.lastName).trim()||"Neue Kontaktperson";
   contactLabels.set(guardianDraftId(draft),name+" · PersonID "+draft.personId+" · Kontakt "+draft.slot);
  }
 }
 return <fieldset className={s.grid+" "+c.detailFields} disabled={busy}><legend>Mitgliedschaft und Kontakte · {row.firstName} {row.lastName}</legend>
  {details.membership&&<label>Eintrittsdatum · {row.firstName} {row.lastName}<input type="date" min="1800-01-01" value={choices.membershipStarts.find(c=>c.personId===row.personId)?.startsAt??details.membership.startsAt} onChange={event=>onChange({...choices,membershipStarts:[...choices.membershipStarts.filter(c=>c.personId!==row.personId),...(event.target.value?[{personId:row.personId,startsAt:event.target.value}]:[])]})}/>
   <small>{details.membership.status==="review"?"Mitgliedschaft prüfen":details.membership.status==="link"?"Bestehende Mitgliedschaft bestätigt":"Mitgliedschaft für Vorschau zugeordnet"}</small></label>}
  {details.guardians.map(guardian=><label key={guardian.slot}>Erziehungsberechtigte {guardian.slot} · {row.firstName} {row.lastName}
   <select value={choices.guardians.find(c=>c.personId===row.personId&&c.slot===guardian.slot)?.guardianPersonId??""} onChange={event=>{
    const own={personId:row.personId,slot:guardian.slot},isNew=event.target.value==="__new__",id=isNew?guardianDraftId(own):event.target.value;
    const drafts=choices.newGuardians??[];
    onChange({...choices,...(isNew?{newGuardians:drafts.some(d=>guardianDraftId(d)===id)?drafts:[...drafts,{...own,firstName:"",lastName:"",email:guardianEmails?.get(id)??""}]}:{}),
     guardians:[...choices.guardians.filter(c=>c.personId!==row.personId||c.slot!==guardian.slot),...(id?[{...own,guardianPersonId:id}]:[])]});
   }}>
    <option value="">Kontaktperson zuordnen</option><option value="__new__">Neue Kontaktperson vormerken{guardianEmails?.has(guardianDraftId({personId:row.personId,slot:guardian.slot}))?" · E-Mail vorhanden":""}</option>
    {[...contactLabels].map(([id,label])=><option key={id} value={id}>{label}</option>)}
   </select><small>{guardian.status==="review"?"Kontaktzuordnung prüfen":guardian.status==="link"?"Bestehende Beziehung bestätigt":"Beziehung für Vorschau zugeordnet"}</small></label>)}
  {details.guardians.length>0&&<p className={c.guardianHelp}>Nur bestätigte Kontakte zuordnen. Bei «Neue Kontaktperson vormerken» oben unter «Neue Kontaktpersonen prüfen» den Namen ergänzen und die vorgeschlagene E-Mail prüfen. Unklare Kontakte offen lassen.</p>}
  {details.issues.length>0&&<ul>{details.issues.map((issue,i)=><li key={i}>{issueLabels[issue.reason]??"Zuordnung prüfen"}{issue.area==="guardian"?" · Kontakt "+issue.source:""}</li>)}</ul>}
 </fieldset>;
}

export function ClubcornerNewGuardianReview({choices,onChange,busy,sourceNames}:{sourceNames?:ReadonlyMap<string,string>;choices:ClubcornerDetailChoices;onChange:(value:ClubcornerDetailChoices)=>void;busy:boolean}){
 const drafts=choices.newGuardians??[];
 if(!drafts.length)return null;
 return <details open><summary>Neue Kontaktpersonen prüfen</summary><p>Vor- und Nachname eingeben. Die E-Mail der gesetzlichen Vertretung wird aus dem passenden Kontaktfeld vorgeschlagen. Bitte prüfen und bei Bedarf korrigieren. Eine Kontaktperson kann für mehrere Kinder ausgewählt werden. Namen oder E-Mail-Adressen werden nicht automatisch zusammengeführt. Es werden keine Konten, Einladungen oder Berechtigungen angelegt.</p>
  {drafts.map(draft=><fieldset key={guardianDraftId(draft)} className={s.grid+" "+c.detailFields} disabled={busy}><legend>Neue Kontaktperson · PersonID {draft.personId} · Kontakt {draft.slot}</legend>
   {sourceNames?.has(guardianDraftId(draft))&&<p className={c.guardianHelp}>Name im Export · {sourceNames.get(guardianDraftId(draft))}</p>}
   {(["firstName","lastName","email"] as const).map(field=><label key={field}>{({firstName:"Vorname",lastName:"Nachname",email:"E-Mail (optional)"})[field]} · PersonID {draft.personId} · Kontakt {draft.slot}
    <input type={field==="email"?"email":"text"} maxLength={field==="email"?254:100} value={draft[field]} onChange={event=>onChange({...choices,newGuardians:drafts.map(current=>guardianDraftId(current)===guardianDraftId(draft)?{...current,[field]:event.target.value}:current)})}/>
   </label>)}
  </fieldset>)}
 </details>;
}
