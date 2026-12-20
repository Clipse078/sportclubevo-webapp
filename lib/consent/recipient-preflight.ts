import {createHash} from "node:crypto";
import {normalizedConsentEmail} from "./email-code-core";
export type ConsentRecipientCandidate={tenantId:string;subjectPersonId:string;responderPersonId:string;associationId:string;email:string|null;active:boolean;hasOpenReview:boolean};
/** Key for an already normalized mailbox, scoped to one subject, never a responder grant. */
export const consentSubjectMailboxKey=(subjectPersonId:string,email:string)=>JSON.stringify([subjectPersonId,email]);
export function prepareConsentRecipients(scope:{tenantId:string;templateVersionId:string;wordingHash:string},candidates:readonly ConsentRecipientCandidate[]){
 const valid=(v:unknown)=>typeof v==="string"&&!!v.trim()&&v.length<=180&&!/[\u0000-\u001f\u007f]/.test(v);
 if(!valid(scope.tenantId)||!valid(scope.templateVersionId)||!/^[a-f0-9]{64}$/.test(scope.wordingHash)||candidates.length>5000)throw Error("Invalid consent recipient scope");
 type Binding={subjectPersonId:string;responderPersonId:string;emails:Set<string>;inactive:boolean;openReview:boolean;invalidEmail:boolean};
 const grouped=new Map<string,Binding>();
 const addressOwners=new Map<string,Map<string,string|null>>();
 for(const c of candidates){
  if(c.tenantId!==scope.tenantId||![c.subjectPersonId,c.responderPersonId,c.associationId].every(valid)||(c.email!==null&&typeof c.email!=="string")||typeof c.active!=="boolean"||typeof c.hasOpenReview!=="boolean")throw Error("Invalid consent recipient binding");
  const key=JSON.stringify([c.subjectPersonId,c.responderPersonId]);
  let binding=grouped.get(key);
  if(!binding){binding={subjectPersonId:c.subjectPersonId,responderPersonId:c.responderPersonId,emails:new Set(),inactive:false,openReview:false,invalidEmail:false};grouped.set(key,binding);}
  binding.inactive||=!c.active;
  binding.openReview||=c.hasOpenReview;
  const email=normalizedConsentEmail(c.email);
  if(email){
   binding.emails.add(email);
   let owners=addressOwners.get(c.subjectPersonId);
   if(!owners){owners=new Map();addressOwners.set(c.subjectPersonId,owners);}
   if(!owners.has(email))owners.set(email,c.responderPersonId);
   else if(owners.get(email)!==c.responderPersonId)owners.set(email,null);
  }else if(c.email?.trim())binding.invalidEmail=true;
 }
 type Hold="INACTIVE"|"AUTHORITY_REVIEW"|"EMAIL_MISSING"|"EMAIL_INVALID"|"EMAIL_CONFLICT";
 const ready:Array<{key:string;subjectPersonId:string;responderPersonId:string;email:string}>=[];
 const held:Array<{subjectPersonId:string;responderPersonId:string;reason:Hold}>=[];
 for(const binding of grouped.values()){
  const {subjectPersonId,responderPersonId,emails}=binding,email=emails.values().next().value;
  let reason:Hold|undefined;
  if(binding.inactive)reason="INACTIVE";
  else if(binding.openReview)reason="AUTHORITY_REVIEW";
  else if(binding.invalidEmail)reason="EMAIL_INVALID";
  else if(emails.size>1||(email!==undefined&&addressOwners.get(subjectPersonId)?.get(email)===null))reason="EMAIL_CONFLICT";
  else if(!email)reason="EMAIL_MISSING";
  if(reason||!email){held.push({subjectPersonId,responderPersonId,reason:reason??"EMAIL_MISSING"});continue;}
  const key=createHash("sha256").update(JSON.stringify(["sce-consent-recipient-v1",scope.tenantId,subjectPersonId,responderPersonId,scope.templateVersionId,scope.wordingHash,email])).digest("hex");
  ready.push({key,subjectPersonId,responderPersonId,email});
 }
 ready.sort((a,b)=>a.key.localeCompare(b.key));held.sort((a,b)=>JSON.stringify([a.subjectPersonId,a.responderPersonId]).localeCompare(JSON.stringify([b.subjectPersonId,b.responderPersonId])));
 return {ready,held,counts:{inputRows:candidates.length,distinctBindings:grouped.size,ready:ready.length,held:held.length}};
}
