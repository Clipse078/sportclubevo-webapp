import type {parseClubcornerMembers} from "./parse-exports";
import {normalizeImportContactSnapshot} from "../people/import-contacts";
import {normalizedConsentEmail} from "../consent/email-code-core";
import {CLUBCORNER_ENTRY_LIMIT} from "./upload-contract";
type Member=Pick<ReturnType<typeof parseClubcornerMembers>[number],"email"|"businessEmail"|"phones"|"address"|"guardians">;
export function clubcornerContactEmails(member:Pick<Member,"email"|"businessEmail"|"guardians">){
 return [member.email,member.businessEmail,...member.guardians.map(g=>g.email)];
}
/** Apply both the source-field and consent mailbox grammar before counting. */
export function normalizedClubcornerSourceMailbox(value:string){
 return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)?normalizedConsentEmail(value):null;
}
/** Version-one snapshots normalize text to NFC. A changed consent destination
 * cannot be accepted as current source proof; hold it for source review. */
export function changesArchivedConsentMailbox(value:string){
 if(!value)return false;
 const archived=value.normalize("NFC");
 return archived!==value&&normalizedConsentEmail(value)!==normalizedConsentEmail(archived);
}
/** Explicit allowlist: never retain AHV, J+S, notes or unrelated player columns. */
export function clubcornerContactSnapshot(member:Member){
 const raw={version:1,
  emails:{private:member.email??"",business:member.businessEmail??""},
  phones:{private:member.phones?.private??"",mobile:member.phones?.mobile??"",mobileOwner:member.phones?.mobileOwner??"",businessDirect:member.phones?.businessDirect??"",businessSwitchboard:member.phones?.businessSwitchboard??""},
  address:{street:member.address?.street??"",additional:member.address?.additional??"",postalCode:member.address?.postalCode??"",city:member.address?.city??"",region:member.address?.canton??"",country:member.address?.country??""},
  guardians:member.guardians.map(g=>({sourceSlot:g.sourceSlot,name:g.name??"",email:g.email??"",phone:g.phone??""}))};
 const normalized=normalizeImportContactSnapshot(raw);
 // The archive is read/validated again by the graph and the current-source
 // reader. NFC can expand a string even if its original size passed validation.
 // Revalidate expanded fields using the same allowlist and bounds, never truncate.
 const expanded=(before:Record<string,unknown>,after:Record<string,unknown>)=>Object.keys(after).some(key=>{
  const prior=before[key],next=after[key];
  return typeof prior==="string"&&typeof next==="string"&&next.length>prior.length;
 });
 if(expanded(raw.emails,normalized.emails)||expanded(raw.phones,normalized.phones)||expanded(raw.address,normalized.address)||
  normalized.guardians.some((g,i)=>expanded(raw.guardians[i],g)))return normalizeImportContactSnapshot(normalized);
 return normalized;
}

/** Repeated team registrations can carry the same normalized contact details. */
export function distinctClubcornerContactSources(rows:readonly Member[]){
 const sources=new Map<string,ReturnType<typeof clubcornerContactSnapshot>>();
 for(const row of rows){
  const contact=clubcornerContactSnapshot(row);
  sources.set(JSON.stringify(contact),contact);
 }
 return [...sources.values()];
}

/** Shared source-only snapshot gate: validate all matched rows before accepting
 * the distinct snapshot count. Repeated registrations do not consume capacity. */
export function clubcornerContactSnapshotReview(member:Member,playerRows:readonly Member[]){
 try{
  clubcornerContactSnapshot(member);
  if(playerRows.length<=CLUBCORNER_ENTRY_LIMIT){
   for(const row of playerRows)clubcornerContactSnapshot(row);
  }else{
   const sources=new Set<string>();
   for(const row of playerRows){
    const contact=clubcornerContactSnapshot(row);
    // Bound the distinct-key set, but keep validating later rows so an
    // invalid snapshot still takes precedence over the capacity hold.
    if(sources.size<=CLUBCORNER_ENTRY_LIMIT)sources.add(JSON.stringify(contact));
   }
   if(sources.size>CLUBCORNER_ENTRY_LIMIT)return "contact-source-limit" as const;
  }
 }catch{return "contact-data-review" as const;}
 return null;
}
