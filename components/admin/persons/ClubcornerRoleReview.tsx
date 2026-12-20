"use client";
import {PERSON_FUNCTION_OPTIONS} from "@/lib/people/functions";
import {staffRoleOptions,roleSourceKey,type ClubcornerRoleChoice} from "@/lib/clubcorner/review-role-choices";
import type {ClubcornerUploadPreview} from "@/lib/clubcorner/upload-preview";
import s from "./MemberUpload.module.css";
const kindLabels={trainer:"Trainer/in",staff:"Betreuung",functionary:"Vereinsfunktion",referee:"Schiedsrichter/in",miniReferee:"Mini-Schiedsrichter/in"};
export function ClubcornerRoleReview({preview,choices,onChange,busy}:{preview:ClubcornerUploadPreview;choices:ClubcornerRoleChoice[];onChange:(value:ClubcornerRoleChoice[])=>void;busy:boolean}){
 if(!preview.roleReview.sourceCount)return null;
 return <details open><summary>Funktionen zuordnen</summary><p>Sportliche und organisatorische Funktionen ausdrücklich auswählen. Daraus entstehen keine Konten oder Zugriffsrechte.</p>
  {preview.roleReview.sourceCount>500&&<p>Erste 500 Funktionsangaben. Weitere Angaben bleiben zur Prüfung offen.</p>}
  <fieldset className={s.grid} disabled={busy}>{preview.roleReview.sources.map(source=>{
   if(source.kind==="trainer"&&source.affectedPeople>1)return <p key="trainers">Trainer/in oder Assistenz für {source.affectedPeople} Personen einzeln auf der jeweiligen Personenkarte auswählen. Unklare Rollen offen lassen.</p>;
   const key=roleSourceKey(source.kind,source.source),chosen=choices.find(c=>roleSourceKey(c.kind,c.source)===key);
   const label=kindLabels[source.kind]+" · "+(source.source||"Ohne Funktionsangabe");
   const rest=choices.filter(c=>roleSourceKey(c.kind,c.source)!==key);
   if(source.kind==="trainer"||source.kind==="staff")return <label key={key}>{label}<small>{source.affectedPeople} {source.affectedPeople===1?"Person":"Personen"}</small>
    <select value={chosen&&"role" in chosen?chosen.role:""} onChange={event=>onChange([...rest,...(event.target.value?[{kind:source.kind as "trainer"|"staff",source:source.source,role:event.target.value as typeof staffRoleOptions[number]["value"]}]:[])])}>
     <option value="">Bitte zuordnen</option>{staffRoleOptions.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select></label>;
   const selection=chosen&&"functionKey" in chosen?JSON.stringify([chosen.orgUnitId,chosen.functionKey]):"";
   return <label key={key}>{label}<small>{source.affectedPeople} {source.affectedPeople===1?"Person":"Personen"}</small>
    <select value={selection} onChange={event=>{
     if(!event.target.value){onChange(rest);return;}
     const [orgUnitId,functionKey]=JSON.parse(event.target.value) as [string,typeof PERSON_FUNCTION_OPTIONS[number]["value"]];
     onChange([...rest,{kind:source.kind as "functionary"|"referee"|"miniReferee",source:source.source,orgUnitId,functionKey}]);
    }}><option value="">Organisation und Funktion auswählen</option>{preview.roleReview.orgUnits.map(unit=><optgroup key={unit.id} label={unit.name}>{PERSON_FUNCTION_OPTIONS.map(fn=><option key={fn.value} value={JSON.stringify([unit.id,fn.value])}>{unit.name} · {fn.label}</option>)}</optgroup>)}</select>
    {!preview.roleReview.orgUnits.length&&<small>Keine aktive Organisationseinheit vorhanden. Die Zuordnung bleibt offen.</small>}
   </label>;
  })}</fieldset>
 </details>;
}

export function IndividualCoachReview({row,choices,onChange,busy}:{
 row:ClubcornerUploadPreview["rows"][number];choices:ClubcornerRoleChoice[];
 onChange:(value:ClubcornerRoleChoice[])=>void;busy:boolean;
}){
 const current=choices.find(c=>c.kind==="trainer"&&c.personId===row.personId);
 return <fieldset disabled={busy} className={s.grid}>
  <label>Trainerfunktion · {row.firstName} {row.lastName}
   <select value={current&&"role" in current?current.role:""} onChange={event=>{
    const role=event.target.value;
    const next=choices.filter(c=>c.kind!=="trainer"||c.personId!==undefined&&c.personId!==row.personId);
    if(role==="TRAINER"||role==="ASSISTANT")next.push({kind:"trainer",source:"",personId:row.personId,role});
    onChange(next);
   }}>
    <option value="">Offen lassen</option><option value="TRAINER">Trainer/in</option><option value="ASSISTANT">Assistenz</option>
   </select>
  </label>
 </fieldset>;
}
