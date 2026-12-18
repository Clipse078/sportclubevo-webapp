import type {parseClubcornerMembers} from "./parse-exports";
import {normalizeImportContactSnapshot} from "../people/import-contacts";
type Member=Pick<ReturnType<typeof parseClubcornerMembers>[number],"email"|"businessEmail"|"phones"|"address"|"guardians">;
/** Explicit allowlist: never retain AHV, J+S, notes or unrelated player columns. */
export function clubcornerContactSnapshot(member:Member){
 return normalizeImportContactSnapshot({version:1,
  emails:{private:member.email??"",business:member.businessEmail??""},
  phones:{private:member.phones?.private??"",mobile:member.phones?.mobile??"",mobileOwner:member.phones?.mobileOwner??"",businessDirect:member.phones?.businessDirect??"",businessSwitchboard:member.phones?.businessSwitchboard??""},
  address:{street:member.address?.street??"",additional:member.address?.additional??"",postalCode:member.address?.postalCode??"",city:member.address?.city??"",region:member.address?.canton??"",country:member.address?.country??""},
  guardians:member.guardians.map(g=>({sourceSlot:g.sourceSlot,name:g.name??"",email:g.email??"",phone:g.phone??""}))});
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
