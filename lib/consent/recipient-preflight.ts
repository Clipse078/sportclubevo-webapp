import {createHash} from "node:crypto";
import {normalizedConsentEmail} from "./email-code-core";
export type ConsentRecipientCandidate={tenantId:string;subjectPersonId:string;responderPersonId:string;associationId:string;email:string|null;active:boolean;hasOpenReview:boolean};
export function prepareConsentRecipients(scope:{tenantId:string;templateVersionId:string;wordingHash:string},candidates:readonly ConsentRecipientCandidate[]){
 const valid=(v:unknown)=>typeof v==="string"&&!!v.trim()&&v.length<=180&&!/[\u0000-\u001f\u007f]/.test(v);
 if(!valid(scope.tenantId)||!valid(scope.templateVersionId)||!/^[a-f0-9]{64}$/.test(scope.wordingHash)||candidates.length>5000)throw Error("Invalid consent recipient scope");
 const grouped=new Map<string,ConsentRecipientCandidate[]>();
 for(const c of candidates){
  if(c.tenantId!==scope.tenantId||![c.subjectPersonId,c.responderPersonId,c.associationId].every(valid)||(c.email!==null&&typeof c.email!=="string")||typeof c.active!=="boolean"||typeof c.hasOpenReview!=="boolean")throw Error("Invalid consent recipient binding");
  const key=JSON.stringify([c.subjectPersonId,c.responderPersonId]),rows=grouped.get(key)??[];rows.push(c);grouped.set(key,rows);
 }
 type Hold="INACTIVE"|"AUTHORITY_REVIEW"|"EMAIL_MISSING"|"EMAIL_INVALID"|"EMAIL_CONFLICT";
 const ready:Array<{key:string;subjectPersonId:string;responderPersonId:string;email:string}>=[];
 const held:Array<{subjectPersonId:string;responderPersonId:string;reason:Hold}>=[];
 for(const rows of grouped.values()){
  const c=rows[0],emails=new Set(rows.map(r=>normalizedConsentEmail(r.email)).filter((v):v is string=>v!==null));
  let reason:Hold|undefined;
  if(rows.some(r=>!r.active))reason="INACTIVE";
  else if(rows.some(r=>r.hasOpenReview))reason="AUTHORITY_REVIEW";
  else if(rows.some(r=>r.email?.trim()&&!normalizedConsentEmail(r.email)))reason="EMAIL_INVALID";
  else if(emails.size>1)reason="EMAIL_CONFLICT";
  else if(!emails.size)reason="EMAIL_MISSING";
  if(reason){held.push({subjectPersonId:c.subjectPersonId,responderPersonId:c.responderPersonId,reason});continue;}
  const email=[...emails][0];
  const key=createHash("sha256").update(JSON.stringify(["sce-consent-recipient-v1",scope.tenantId,c.subjectPersonId,c.responderPersonId,scope.templateVersionId,scope.wordingHash,email])).digest("hex");
  ready.push({key,subjectPersonId:c.subjectPersonId,responderPersonId:c.responderPersonId,email});
 }
 ready.sort((a,b)=>a.key.localeCompare(b.key));held.sort((a,b)=>JSON.stringify([a.subjectPersonId,a.responderPersonId]).localeCompare(JSON.stringify([b.subjectPersonId,b.responderPersonId])));
 return {ready,held,counts:{inputRows:candidates.length,distinctBindings:grouped.size,ready:ready.length,held:held.length}};
}
