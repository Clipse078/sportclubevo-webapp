import type {parseClubcornerMembers} from "./parse-exports";
import {isPersonFunctionKey,type PersonFunctionKey} from "../people/functions";
type Member=ReturnType<typeof parseClubcornerMembers>[number];
export type ClubcornerRoleKind="trainer"|"staff"|"functionary"|"referee"|"miniReferee";
export type ClubcornerStaffRole="TRAINER"|"ASSISTANT"|"PHYSIO"|"CARE"|"EQUIPMENT";
export const staffRoleOptions:readonly {value:ClubcornerStaffRole;label:string}[]=[
 {value:"TRAINER",label:"Trainer/in"},{value:"ASSISTANT",label:"Assistenz"},{value:"PHYSIO",label:"Physio"},{value:"CARE",label:"Betreuung"},{value:"EQUIPMENT",label:"Material"},
];
export type ClubcornerRoleChoice={kind:"trainer"|"staff";source:string;role:ClubcornerStaffRole}|{kind:"functionary"|"referee"|"miniReferee";source:string;orgUnitId:string;functionKey:PersonFunctionKey};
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
 return raw.map(value=>{
  if(!value||typeof value!=="object"||typeof value.kind!=="string"||!["trainer","staff","functionary","referee","miniReferee"].includes(value.kind)||typeof value.source!=="string"||value.source.length>180)return invalid();
  const key=roleSourceKey(value.kind,value.source),source=sources.get(key);
  if(!source||seen.has(key))return invalid();seen.add(key);
  if(value.kind==="trainer"||value.kind==="staff"){
   if(!staffRoleOptions.some(o=>o.value===value.role)||Object.keys(value).some(k=>!["kind","source","role"].includes(k)))return invalid();
   return {kind:value.kind,source:source.source,role:value.role};
  }
  if(typeof value.orgUnitId!=="string"||!units.has(value.orgUnitId)||!isPersonFunctionKey(value.functionKey)||Object.keys(value).some(k=>!["kind","source","orgUnitId","functionKey"].includes(k)))return invalid();
  return {kind:value.kind,source:source.source,orgUnitId:value.orgUnitId,functionKey:value.functionKey};
 });
}
export function resolvedMemberRoles(member:Member,choices:readonly ClubcornerRoleChoice[]){
 const bySource=new Map(choices.map(c=>[roleSourceKey(c.kind,c.source),c]));
 const sources=memberRoleSources(member);
 return {choices:sources.map(s=>bySource.get(roleSourceKey(s.kind,s.source))).filter((v):v is ClubcornerRoleChoice=>Boolean(v)),
  unresolved:sources.filter(s=>!bySource.has(roleSourceKey(s.kind,s.source)))};
}
