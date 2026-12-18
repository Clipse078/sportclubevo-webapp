import type {parseClubcornerMembers} from "./parse-exports";
type Member=ReturnType<typeof parseClubcornerMembers>[number];
export type NewGuardianChoice={personId:string;slot:number;firstName:string;lastName:string;email:string};
export const guardianDraftId=(choice:Pick<NewGuardianChoice,"personId"|"slot">)=>"draft:"+JSON.stringify([choice.personId,choice.slot]);
const nameKey=(p:{firstName:string;lastName:string})=>JSON.stringify([p.firstName,p.lastName].map(v=>v.normalize("NFC").trim().replace(/\s+/g," ").toLowerCase()));
const cleanName=(value:unknown)=>typeof value==="string"&&value.trim().length>0&&value.length<=100&&!/[\u0000-\u001f\u007f]/.test(value);
export function validateNewGuardianChoices(members:readonly Member[],raw:unknown):NewGuardianChoice[]{
 if(raw===undefined)return [];
 const invalid=()=>{throw Error("Invalid Clubcorner detail choices");};
 if(!Array.isArray(raw)||raw.length>4000)return invalid();
 const byId=new Map(members.map(m=>[m.personId,m])),seen=new Set<string>();
 return raw.map(value=>{
  if(!value||typeof value!=="object"||typeof value.personId!=="string"||!Number.isInteger(value.slot)||![1,2].includes(value.slot)||!cleanName(value.firstName)||!cleanName(value.lastName)||typeof value.email!=="string"||value.email.length>254||value.email!==""&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email)||Object.keys(value).some(k=>!["personId","slot","firstName","lastName","email"].includes(k)))return invalid();
  if(!byId.get(value.personId)?.guardians.some(g=>g.sourceSlot===value.slot))return invalid();
  const id=guardianDraftId(value);if(seen.has(id))return invalid();seen.add(id);
  return {personId:value.personId,slot:value.slot,firstName:value.firstName.normalize("NFC").trim(),lastName:value.lastName.normalize("NFC").trim(),email:value.email.trim()};
 });
}
/** Explicit drafts can be reused by other source slots; names never auto-merge. */
export function planNewClubcornerGuardians(members:readonly Member[],choices:readonly NewGuardianChoice[],existing:readonly {firstName:string;lastName:string}[]){
 const occupied=new Set([...existing,...members].map(nameKey)),counts=new Map<string,number>();
 for(const choice of choices)counts.set(nameKey(choice),(counts.get(nameKey(choice))??0)+1);
 const issues:{personId:string;slot:number;reason:string}[]=[],creations:(NewGuardianChoice&{draftId:string})[]=[];
 for(const choice of choices){
  const key=nameKey(choice);
  if(occupied.has(key)||counts.get(key)!==1)issues.push({personId:choice.personId,slot:choice.slot,reason:"new-guardian-name-needs-review"});
  else creations.push({...choice,draftId:guardianDraftId(choice)});
 }
 return {creations,issues};
}
