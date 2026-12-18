import {createHash} from "node:crypto";
import {CLUB_IMAGE_CATEGORIES} from "./club-images";
import {isConsentCategory} from "./categories";
import {normalizedConsentEmail} from "./email-code-core";
export type ReminderDecision={tenantId:string;personId:string;category:string;decision:string;sequence:number};
export type ReminderCandidate={tenantId:string;deliveryId:string;invitationId:string;subjectPersonId:string;responderPersonId:string;templateVersionId:string;wordingHash:string;sourceState:string;revoked:boolean;expiresAt:Date;active:boolean;associated:boolean;hasOpenReview:boolean;email:string|null};
export function previewConsentReminderCandidates(tenantId:string,candidates:readonly ReminderCandidate[],history:readonly ReminderDecision[],now:Date){
 const valid=(v:unknown)=>typeof v==="string"&&!!v.trim()&&v.length<=180&&!/[\u0000-\u001f\u007f]/.test(v);
 if(!valid(tenantId)||!candidates.length||candidates.length>25||history.length>2500||!(now instanceof Date)||!Number.isFinite(now.getTime()))throw Error("Invalid reminder preview");
 const subjects=new Set(candidates.map(c=>c.subjectPersonId)),latest=new Map<string,ReminderDecision>();
 for(const event of history){
  if(event.tenantId!==tenantId||!subjects.has(event.personId)||!isConsentCategory(event.category)||!["GRANTED","DENIED","WITHDRAWN"].includes(event.decision)||!Number.isSafeInteger(event.sequence)||event.sequence<1)throw Error("Invalid reminder response history");
  const key=JSON.stringify([event.personId,event.category]),prior=latest.get(key);
  if(prior?.sequence===event.sequence&&prior.decision!==event.decision)throw Error("Conflicting reminder response history");
  if(!prior||event.sequence>prior.sequence)latest.set(key,event);
 }
 const seen=new Set<string>();
 const rows=candidates.map(c=>{
  if(c.tenantId!==tenantId||![c.deliveryId,c.invitationId,c.subjectPersonId,c.responderPersonId,c.templateVersionId].every(valid)||!/^[a-f0-9]{64}$/.test(c.wordingHash)||!(c.expiresAt instanceof Date)||!Number.isFinite(c.expiresAt.getTime())||[c.revoked,c.active,c.associated,c.hasOpenReview].some(value=>typeof value!=="boolean")||seen.has(c.deliveryId))throw Error("Invalid reminder invitation binding");
  seen.add(c.deliveryId);
  const events=CLUB_IMAGE_CATEGORIES.map(category=>latest.get(JSON.stringify([c.subjectPersonId,category]))).filter((e):e is ReminderDecision=>!!e);
  let status:"CANDIDATE"|"ANSWERED"|"HELD"="HELD",reason:string;
  if(events.length===CLUB_IMAGE_CATEGORIES.length||events.some(e=>e.decision==="WITHDRAWN")){status="ANSWERED";reason="RESPONSE_RECORDED";}
  else if(events.length)reason="PARTIAL_RESPONSE";
  else if(c.revoked)reason="INVITATION_REVOKED";
  else if(c.sourceState!=="SENT")reason="ORIGINAL_NOT_CONFIRMED_SENT";
  else if(!c.active)reason="INACTIVE";
  else if(!c.associated)reason="RELATIONSHIP_REVIEW";
  else if(c.hasOpenReview)reason="AUTHORITY_REVIEW";
  else if(!normalizedConsentEmail(c.email))reason="CONTACT_REVIEW";
  else{status="CANDIDATE";reason="NO_RESPONSE";}
  return {deliveryId:c.deliveryId,invitationId:c.invitationId,subjectPersonId:c.subjectPersonId,responderPersonId:c.responderPersonId,templateVersionId:c.templateVersionId,wordingHash:c.wordingHash,status,reason,email:status==="CANDIDATE"?normalizedConsentEmail(c.email):null,renewalRequired:status==="CANDIDATE"&&c.expiresAt<=now};
 });
 const fingerprint=createHash("sha256").update(JSON.stringify(["sce-consent-reminder-preview-v1",tenantId,[...rows].sort((a,b)=>a.deliveryId.localeCompare(b.deliveryId))])).digest("hex");
 return {fingerprint,rows,counts:{candidates:rows.filter(r=>r.status==="CANDIDATE").length,answered:rows.filter(r=>r.status==="ANSWERED").length,held:rows.filter(r=>r.status==="HELD").length}};
}
