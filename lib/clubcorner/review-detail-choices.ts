import {validateNewGuardianChoices,guardianDraftId,type NewGuardianChoice} from "./plan-new-guardians";
import type {parseClubcornerMembers} from "./parse-exports";
import type {MembershipKind} from "./plan-member-details";
type Member=ReturnType<typeof parseClubcornerMembers>[number];
export type ClubcornerDetailChoices={
 newGuardians?:NewGuardianChoice[];
 membershipTypes:{source:string;target:MembershipKind}[];
 membershipStarts:{personId:string;startsAt:string}[];
 guardians:{personId:string;slot:number;guardianPersonId:string}[];
};
export const emptyDetailChoices=():ClubcornerDetailChoices=>({membershipTypes:[],membershipStarts:[],guardians:[]});
export const hasSourceMembership=(member:Member)=>Boolean(member.membership.active||member.membership.type.trim()||member.membership.since.trim());
const norm=(value:string)=>value.normalize("NFC").trim().replace(/\s+/g," ").toLowerCase();
export function membershipSources(members:readonly Member[]){
 const sources=new Map<string,{source:string;affectedPeople:number}>();
 for(const member of members.filter(hasSourceMembership)){
  const key=norm(member.membership.type),current=sources.get(key);
  if(current)current.affectedPeople++;else sources.set(key,{source:member.membership.type.trim(),affectedPeople:1});
 }
 return [...sources.values()];
}
/** Choices refer only to this upload and freshly loaded tenant people. */
export function validateClubcornerDetailChoices(members:readonly Member[],raw:unknown,tenantPersonIds:readonly string[],today:string):ClubcornerDetailChoices{
 const invalid=()=>{throw Error("Invalid Clubcorner detail choices");};
 if(raw===undefined)return emptyDetailChoices();
 if(!raw||typeof raw!=="object"||Array.isArray(raw))return invalid();
 const value=raw as Record<string,unknown>;
 if(Object.keys(value).some(k=>!["membershipTypes","membershipStarts","guardians","newGuardians"].includes(k)))return invalid();
 if(!Array.isArray(value.membershipTypes)||!Array.isArray(value.membershipStarts)||!Array.isArray(value.guardians)||value.membershipTypes.length>500||value.membershipStarts.length>2000||value.guardians.length>4000)return invalid();
 const memberById=new Map(members.map(m=>[m.personId,m])),people=new Set(tenantPersonIds),sources=new Set(membershipSources(members).map(s=>norm(s.source)));
 const newGuardians=validateNewGuardianChoices(members,value.newGuardians);
 for(const guardian of newGuardians){const id=guardianDraftId(guardian);if(people.has(id))return invalid();people.add(id);}
 const result=emptyDetailChoices(),seen=new Set<string>();
 if(newGuardians.length)result.newGuardians=newGuardians;
 const unique=(key:string)=>{if(seen.has(key))invalid();seen.add(key);};
 for(const item of value.membershipTypes){
  if(!item||typeof item!=="object"||typeof item.source!=="string"||item.source.length>180||!sources.has(norm(item.source))||!["ACTIVE_MEMBER","PASSIVE_MEMBER","HONORARY_MEMBER","OTHER"].includes(item.target)||Object.keys(item).some(k=>!["source","target"].includes(k)))return invalid();
  unique("type:"+norm(item.source));result.membershipTypes.push({source:item.source,target:item.target});
 }
 for(const item of value.membershipStarts){
  if(!item||typeof item!=="object"||typeof item.personId!=="string"||typeof item.startsAt!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(item.startsAt)||Object.keys(item).some(k=>!["personId","startsAt"].includes(k)))return invalid();
  const member=memberById.get(item.personId),date=new Date(item.startsAt+"T00:00:00Z");
  if(!member||!hasSourceMembership(member)||!Number.isFinite(+date)||date.toISOString().slice(0,10)!==item.startsAt||item.startsAt<"1800-01-01"||item.startsAt>today)return invalid();
  unique("start:"+item.personId);result.membershipStarts.push({personId:item.personId,startsAt:item.startsAt});
 }
 for(const item of value.guardians){
  if(!item||typeof item!=="object"||typeof item.personId!=="string"||typeof item.guardianPersonId!=="string"||!Number.isInteger(item.slot)||![1,2].includes(item.slot)||Object.keys(item).some(k=>!["personId","slot","guardianPersonId"].includes(k)))return invalid();
  const member=memberById.get(item.personId);
  if(!member?.guardians.some(g=>g.sourceSlot===item.slot)||!people.has(item.guardianPersonId))return invalid();
  unique("guardian:"+JSON.stringify([item.personId,item.slot]));result.guardians.push({personId:item.personId,slot:item.slot,guardianPersonId:item.guardianPersonId});
 }
 if(newGuardians.length){
  const referenced=new Set(result.guardians.map(r=>r.guardianPersonId));
  if(newGuardians.some(g=>!referenced.has(guardianDraftId(g))))return invalid();
 }
 return result;
}
