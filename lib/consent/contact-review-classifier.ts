import {createHash} from "node:crypto";
import {normalizeImportContactSnapshot,type PersonImportContactSnapshot} from "../people/import-contacts";
import {isMemberCsvContactSource} from "../people/member-import-sources";
import {normalizedConsentEmail} from "./email-code-core";

export type ContactReviewSource = {personId:string;source:string;externalPersonId:string;fingerprint:string;contactJson:unknown};
export type ContactReviewProfile = {id:string;email:string|null;dateOfBirth:Date|null;guardianRelationshipsAsChild:{guardianPerson:{email:string|null}}[];externalIdentities:{source:string;externalPersonId:string}[]};
type ContactReview = {group:string;review:boolean};
const result=(group:string,review=false):ContactReview=>({group,review});
const mailbox=(raw:string)=>raw.normalize("NFC")===raw?normalizedConsentEmail(raw):null;
const identity=(r:{source:string;externalPersonId:string})=>JSON.stringify([r.source,r.externalPersonId]);
const validSource=isMemberCsvContactSource;
/** CSV contact availability is independent of invitation routing, mailbox verification and authority. */
export function classifyContactReview(p:ContactReviewProfile,rows:ContactReviewSource[],today:string,threshold:string,overflow=false):ContactReview{
 const birth=p.dateOfBirth?.toISOString().slice(0,10);
 if(!birth||birth>today)return result("Geburtsdatum prüfen",true);
 const minor=birth>threshold;
 if(minor?p.guardianRelationshipsAsChild.some(g=>mailbox(g.guardianPerson.email??"")):mailbox(p.email??""))
  return result(minor?"Elternkontakt verknüpft":"Eigene E-Mail vorhanden");
 if(overflow||rows.length>36)return result("CSV-Herkunft prüfen",true);
 const external=p.externalIdentities.filter(i=>validSource(i.source));
 const ids=new Set(external.map(identity));
 const externalBySource=new Map<string,string>();
 for(const i of external){const previous=externalBySource.get(i.source);if(previous&&previous!==i.externalPersonId)return result("CSV-Herkunft prüfen",true);externalBySource.set(i.source,i.externalPersonId);}
 const slots=new Map<string,Set<string>>();
 const add=(slot:string,value:string)=>{const values=slots.get(slot)??new Set<string>();values.add(value);slots.set(slot,values);};
 const emailNames=new Map<string,Set<string>>(),nameEmails=new Map<string,Set<string>>();
 const index=(map:Map<string,Set<string>>,k:string,v:string)=>{const set=map.get(k)??new Set<string>();set.add(v);map.set(k,set);};
 for(const row of rows){
  if(row.personId!==p.id||!ids.has(identity(row)))return result("CSV-Herkunft prüfen",true);
  try{
   const data=normalizeImportContactSnapshot(row.contactJson);
   if(createHash("sha256").update(JSON.stringify(data)).digest("hex")!==row.fingerprint)return result("CSV-Herkunft prüfen",true);
   const raw=row.contactJson as PersonImportContactSnapshot;
   // The v1 fingerprint normalises text; mailbox identity must not change through normalization.
   const changed=(original:string,archived:string)=>original!==archived&&normalizedConsentEmail(original)!==normalizedConsentEmail(archived);
   if(changed(raw.emails.private,data.emails.private)||changed(raw.emails.business,data.emails.business)||
      data.guardians.some((g,index)=>changed(raw.guardians[index].email,g.email)))return result("CSV-Herkunft prüfen",true);
   if(minor){
    for(const g of data.guardians){
     if(!g.email&&!g.name)continue;
     if(!g.email)continue; // A second named contact without email does not negate a valid route.
     const email=mailbox(g.email),name=g.name.trim().replace(/\s+/gu," ").toLowerCase();
     if(!email)return result("Elternkontakt prüfen",true);
     add("guardian:"+g.sourceSlot,JSON.stringify([name,email]));
     if(name){index(emailNames,email,name);index(nameEmails,name,email);}
    }
   }else{
    for(const slot of ["private","business"] as const){
     const raw=data.emails[slot];if(!raw)continue;
     const email=mailbox(raw);if(!email)return result("Eigene E-Mail prüfen",true);
     add(slot,email);
    }
   }
  }catch{return result("CSV-Herkunft prüfen",true);}
 }
 if([...slots.values(),...emailNames.values(),...nameEmails.values()].some(v=>v.size>1))
  return result(minor?"Elternkontakt prüfen":"Eigene E-Mail prüfen",true);
 if(slots.size>0)return result(minor?"CSV-Elternkontakt vorhanden":"CSV-E-Mail vorhanden");
 return result(minor?"Elternkontakt prüfen":"Eigene E-Mail fehlt",true);
}
