import {createHash} from "node:crypto";
import {normalizeImportContactSnapshot,type PersonImportContactSnapshot} from "../people/import-contacts";
import {MEMBER_CSV_SOURCE,isMemberCsvContactSource} from "../people/member-import-sources";
import {normalizedConsentEmail} from "./email-code-core";

export const CSV_ROUTE_MARKER="sce-csv-consent-route-v1:";
export const CSV_SOURCE_FILTER={OR:[{source:{startsWith:"CLUBCORNER:"}},{source:{startsWith:"SFV:"}},{source:MEMBER_CSV_SOURCE}]};
export type CsvSource={personId:string;source:string;externalPersonId:string;sourceRecordKind:string|null;fingerprint:string;contactJson:unknown};
export type CsvScopeProfile={id:string;externalIdentities:{source:string;externalPersonId:string}[]};
export type CsvProfile=CsvScopeProfile&{dateOfBirth:Date|null;email:string|null;firstName:string;lastName:string;displayName:string|null};
export type CsvRoute={kind:"SELF"|"PARENT";email:string;name:string;slot:number;fingerprint:string};
export type CsvPlan={scope:boolean;routes:CsvRoute[];reason:"OUTSIDE_SCOPE"|"SOURCE_CONFLICT"|"AGE_UNKNOWN"|"CONTACT_MISSING"|"CONTACT_CONFLICT"|null};
const key=(v:{source:string;externalPersonId:string})=>JSON.stringify([v.source,v.externalPersonId]);
const validSource=isMemberCsvContactSource;
export const csvNameKey=(name:string)=>name.normalize("NFC").trim().replace(/\s+/gu," ").toLowerCase();
const mailbox=(raw:string)=>raw.normalize("NFC")===raw?normalizedConsentEmail(raw):null;
export const isCsvRouteMarker=(marker:unknown):marker is string=>typeof marker==="string"&&marker.startsWith(CSV_ROUTE_MARKER);
export function csvMemberScope(profile:CsvScopeProfile,rows:readonly Pick<CsvSource,"personId"|"source"|"externalPersonId"|"sourceRecordKind">[]){
 const ids=new Set(profile.externalIdentities.filter(v=>validSource(v.source)).map(key));
 return rows.some(r=>r.personId===profile.id&&r.sourceRecordKind==="MEMBER_DIRECTORY"&&ids.has(key(r)));
}
export function consentAgeDays(now:Date){
 const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Zurich"}).format(now);
 return {today,threshold:String(Number(today.slice(0,4))-18)+today.slice(4)};
}
/** The accepted, subject-bound member-directory CSV is campaign scope, not
 * a PersonMembership or an authority declaration. Only explicit CSV parent slots
 * or the member's own CSV address may become routing evidence.
 */
export function planCsvRecipient(tenantId:string,profile:CsvProfile,rows:readonly CsvSource[],now:Date,overflow=false):CsvPlan{
 const scope=csvMemberScope(profile,rows);
 const hold=(reason:CsvPlan["reason"]):CsvPlan=>({scope,routes:[],reason});
 if(!scope)return hold("OUTSIDE_SCOPE");
 const {today,threshold}=consentAgeDays(now),birth=profile.dateOfBirth?.toISOString().slice(0,10);
 if(!birth||birth>today)return hold("AGE_UNKNOWN");
 if(overflow||rows.length>36)return hold("SOURCE_CONFLICT");
 const identities=profile.externalIdentities.filter(v=>validSource(v.source));
 const ids=new Set(identities.map(key)),bySource=new Map<string,string>();
 for(const id of identities){if(bySource.has(id.source)&&bySource.get(id.source)!==id.externalPersonId)return hold("SOURCE_CONFLICT");bySource.set(id.source,id.externalPersonId);}
 const minor=birth>threshold;
 const candidates=new Map<number,{priority:number;values:Map<string,{email:string;name:string}>}>();
 const remember=(slot:number,email:string,name:string,priority:number)=>{
  const prior=candidates.get(slot);
  if(prior&&prior.priority>priority)return;
  const found=prior?.priority===priority?prior.values:new Map<string,{email:string;name:string}>();
  found.set(JSON.stringify([email,csvNameKey(name)]),{email,name});candidates.set(slot,{priority,values:found});
 };
 for(const row of rows){
  if(row.personId!==profile.id||!ids.has(key(row)))return hold("SOURCE_CONFLICT");
  try{
   const data=normalizeImportContactSnapshot(row.contactJson);
   if(createHash("sha256").update(JSON.stringify(data)).digest("hex")!==row.fingerprint)return hold("SOURCE_CONFLICT");
   const raw=row.contactJson as PersonImportContactSnapshot;
   const changed=(a:string,b:string)=>a!==b&&normalizedConsentEmail(a)!==normalizedConsentEmail(b);
   if(changed(raw.emails.private,data.emails.private)||changed(raw.emails.business,data.emails.business)||data.guardians.some((g,i)=>changed(raw.guardians[i].email,g.email)))return hold("SOURCE_CONFLICT");
   // Member-directory data is authoritative; player records only supplement empty slots.
   const priority=row.sourceRecordKind==="MEMBER_DIRECTORY"?2:1;
   if(minor){
    for(const g of data.guardians){
     if(!g.email)continue;
     const email=mailbox(g.email),name=g.name.trim();
     if(!email)return hold("CONTACT_CONFLICT");
     remember(g.sourceSlot,email,name,priority);
    }
   }else for(const [slot,address] of [data.emails.private,data.emails.business].entries()){
    if(!address)continue;
    const email=mailbox(address);if(!email)return hold("CONTACT_CONFLICT");
    remember(slot+1,email,profile.displayName?.trim()||[profile.firstName,profile.lastName].join(" ").trim(),priority);
   }
  }catch{return hold("SOURCE_CONFLICT")}
 }
 // A missing name is not a conflicting identity. Prefer an exact supplied name
 // when the same mailbox is present twice; hold genuinely different names/mailboxes.
 const choices:{email:string;name:string;slot:number}[]=[];
 for(const [slot,{values}] of [...candidates].sort(([a],[b])=>a-b)){
  const entries=[...values.values()],emails=new Set(entries.map(v=>v.email)),named=entries.filter(v=>csvNameKey(v.name));
  if(emails.size!==1||new Set(named.map(v=>csvNameKey(v.name))).size>1)return hold("CONTACT_CONFLICT");
  choices.push({...((named.length?named:entries)[0]),slot});
 }
 if(!choices.length)return hold("CONTACT_MISSING");
 // Distinct explicit parent slots are legitimate; different named responders
 // sharing one mailbox for the same child are ambiguous, not two invitations.
 if(minor&&choices.some(a=>choices.some(b=>a.email===b.email&&csvNameKey(a.name)&&csvNameKey(b.name)&&csvNameKey(a.name)!==csvNameKey(b.name))))return hold("CONTACT_CONFLICT");
 let selected=choices;
 if(!minor){
  const canonical=mailbox(profile.email??"");
  // Preserve an already matching accepted address; otherwise use the first
  // authoritative CSV slot, without writing or trusting the canonical mailbox.
  selected=[choices.find(v=>v.email===canonical)??choices[0]];
 }
 const seen=new Set<string>();
 const routes:CsvRoute[]=selected.flatMap(v=>{
  const binding=JSON.stringify([v.email,csvNameKey(v.name)]);if(seen.has(binding))return [];seen.add(binding);
  const kind=minor?"PARENT" as const:"SELF" as const;
  const fingerprint=createHash("sha256").update(JSON.stringify([CSV_ROUTE_MARKER,tenantId,profile.id,birth,kind,v.slot,v.email,csvNameKey(v.name),[...ids].sort()])).digest("hex");
  return [{...v,kind,fingerprint}];
 });
 return {scope,routes,reason:null};
}
export function csvRouteMatchesPerson(route:CsvRoute,person:{email:string|null;firstName:string;lastName:string;displayName:string|null}){
 if(normalizedConsentEmail(person.email)!==route.email)return false;
 if(route.kind==="SELF")return true;
 if(!csvNameKey(route.name))return !person.firstName&&!person.lastName&&person.displayName==="Elternkontakt";
 const names=[person.displayName??"",person.firstName+" "+person.lastName,person.lastName+" "+person.firstName].map(csvNameKey);
 return names.includes(csvNameKey(route.name));
}
/** Preserve the exact unstructured CSV name as displayName. Only split a
 * source name when there is an explicit comma or the child's surname is exact.
 * Otherwise keep source order; display/greeting can use the unmodified name.
 */
export function csvParentName(full:string,childLastName:string){
 if(!full.trim())return {firstName:"",lastName:"",displayName:"Elternkontakt"};
 if(!/[\s,]/u.test(full.trim()))return {firstName:"",lastName:full.trim(),displayName:full.trim()};
 const comma=full.split(",").map(v=>v.trim());
 if(comma.length===2&&comma.every(Boolean))return {firstName:comma[1],lastName:comma[0],displayName:full};
 const parts=full.trim().split(/\s+/gu),surname=childLastName.trim();
 if(parts.length>1&&csvNameKey(parts[0])===csvNameKey(surname))return {firstName:parts.slice(1).join(" "),lastName:parts[0],displayName:full};
 if(parts.length>1&&csvNameKey(parts.at(-1)!)===csvNameKey(surname))return {firstName:parts.slice(0,-1).join(" "),lastName:parts.at(-1)!,displayName:full};
 // Contact-only profile: retain source display name and use source token order,
 // not an inferred canonical name, for the required fields.
 return {firstName:parts[0]??full,lastName:parts.slice(1).join(" "),displayName:full};
}
