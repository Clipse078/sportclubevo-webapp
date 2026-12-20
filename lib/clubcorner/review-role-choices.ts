import type {parseClubcornerMembers} from "./parse-exports";
import {isPersonFunctionKey,type PersonFunctionKey} from "../people/functions";
type Member=ReturnType<typeof parseClubcornerMembers>[number];
export type ClubcornerRoleKind="trainer"|"staff"|"functionary"|"referee"|"miniReferee";
export type ClubcornerStaffRole="TRAINER"|"ASSISTANT"|"PHYSIO"|"CARE"|"EQUIPMENT";
export const staffRoleOptions:readonly {value:ClubcornerStaffRole;label:string}[]=[
 {value:"TRAINER",label:"Trainer/in"},{value:"ASSISTANT",label:"Assistenz"},{value:"PHYSIO",label:"Physio"},{value:"CARE",label:"Betreuung"},{value:"EQUIPMENT",label:"Material"},
];
export type ClubcornerRoleChoice={kind:"trainer"|"staff";source:string;role:ClubcornerStaffRole;personId?:string}|{kind:"functionary"|"referee"|"miniReferee";source:string;orgUnitId:string;functionKey:PersonFunctionKey};
const norm=(v:string)=>v.normalize("NFC").trim().replace(/\s+/g," ").toLowerCase();
export const roleSourceKey=(kind:ClubcornerRoleKind,source:string)=>JSON.stringify([kind,norm(source)]);
export function memberRoleSources(member:Member){
 const result:{kind:ClubcornerRoleKind;source:string}[]=[];
 if(member.trainer.active)result.push({kind:"trainer",source:""});
 if(member.staff.active)result.push({kind:"staff",source:member.staff.function??""});
 if(member.functionary.active)result.push({kind:"functionary",source:member.functionary.function??""});
 if(member.referee.active)result.push({kind:"referee",source:member.referee.qualification??""});
 if(member.miniReferee.active)result.push({kind:"miniReferee",source:member.miniReferee.qualification??""});
 return result;
}
export function clubcornerRoleSources(members:readonly Member[]){
 const index=new Map<string,{kind:ClubcornerRoleKind;source:string;affectedPeople:number}>();
 for(const member of members)for(const source of memberRoleSources(member)){
  const key=roleSourceKey(source.kind,source.source),prior=index.get(key);
  if(prior)prior.affectedPeople++;else index.set(key,{...source,affectedPeople:1});
 }
 return [...index.values()];
}
export function validateClubcornerRoleChoices(members:readonly Member[],raw:unknown,orgUnitIds:readonly string[]):ClubcornerRoleChoice[]{
 if(raw===undefined)return [];
 const invalid=()=>{throw Error("Invalid Clubcorner role choices");};
 if(!Array.isArray(raw)||raw.length>500)return invalid();
 const sources=new Map(clubcornerRoleSources(members).map(s=>[roleSourceKey(s.kind,s.source),s])),units=new Set(orgUnitIds),seen=new Set<string>();
 const trainers=new Set(members.filter(m=>m.trainer.active).map(m=>m.personId));
 return raw.map(value=>{
  if(!value||typeof value!=="object"||typeof value.kind!=="string"||!["trainer","staff","functionary","referee","miniReferee"].includes(value.kind)||typeof value.source!=="string"||value.source.length>180)return invalid();
  const key=roleSourceKey(value.kind,value.source),source=sources.get(key);
  if(!source)return invalid();
  if(Object.hasOwn(value,"personId")){
   if(value.kind!=="trainer"||typeof value.personId!=="string"||!trainers.has(value.personId)||
    !["TRAINER","ASSISTANT"].includes(value.role)||Object.keys(value).some(k=>!["kind","source","role","personId"].includes(k)))return invalid();
   const personKey=JSON.stringify([key,value.personId]);
   if(seen.has(personKey)||seen.has(key))return invalid();
   seen.add(personKey);seen.add("individual-trainers");
   return {kind:"trainer" as const,source:source.source,personId:value.personId,role:value.role};
  }
  // A group choice must never resolve colleagues who still require individual review.
  if(value.kind==="trainer" && source.affectedPeople>1)return invalid();
  if(seen.has(key)||value.kind==="trainer"&&seen.has("individual-trainers"))return invalid();
  seen.add(key);
  if(value.kind==="trainer"||value.kind==="staff"){
   if(!staffRoleOptions.some(o=>o.value===value.role)||Object.keys(value).some(k=>!["kind","source","role"].includes(k)))return invalid();
   return {kind:value.kind,source:source.source,role:value.role};
  }
  if(typeof value.orgUnitId!=="string"||!units.has(value.orgUnitId)||!isPersonFunctionKey(value.functionKey)||Object.keys(value).some(k=>!["kind","source","orgUnitId","functionKey"].includes(k)))return invalid();
  return {kind:value.kind,source:source.source,orgUnitId:value.orgUnitId,functionKey:value.functionKey};
 });
}
export function indexMemberRoles(choices:readonly ClubcornerRoleChoice[]){
 const bySource=new Map<string,ClubcornerRoleChoice>(),byTrainer=new Map<string,ClubcornerRoleChoice>();
 for(const choice of choices){
  if(choice.kind==="trainer"&&choice.personId!==undefined)byTrainer.set(choice.personId,choice);
  else bySource.set(roleSourceKey(choice.kind,choice.source),choice);
 }
 return (member:Member)=>{
  const selected:ClubcornerRoleChoice[]=[],unresolved:ReturnType<typeof memberRoleSources>=[];
  for(const source of memberRoleSources(member)){
   const personal=source.kind==="trainer"?byTrainer.get(member.personId):undefined;
   const choice=personal??bySource.get(roleSourceKey(source.kind,source.source));
   if(choice)selected.push(choice);else unresolved.push(source);
  }
  return {choices:selected,unresolved};
 };
}
export function resolvedMemberRoles(member:Member,choices:readonly ClubcornerRoleChoice[]){
 return indexMemberRoles(choices)(member);
}
