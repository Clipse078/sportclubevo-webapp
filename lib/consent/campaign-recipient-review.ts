import {createHash} from "node:crypto";
import {prepareConsentRecipients,type ConsentRecipientCandidate} from "./recipient-preflight";
export type CampaignReviewPerson={id:string;name:string;imageUrl:string|null};
export function validateCampaignSelection(value:unknown):string[]{
 if(!Array.isArray(value)||value.length<1||value.length>25||value.some(id=>typeof id!=="string"||!id.trim()||id.length>180||/[\u0000-\u001f\u007f]/.test(id))||new Set(value).size!==value.length)throw Error("Select between one and 25 distinct people");
 return value;
}
export function buildCampaignRecipientReview(scope:{tenantId:string;templateVersionId:string;wordingHash:string},subjects:CampaignReviewPerson[],responders:CampaignReviewPerson[],candidates:ConsentRecipientCandidate[]){
 const ids=validateCampaignSelection(subjects.map(p=>p.id)),people=new Map(subjects.map(p=>[p.id,p])),contacts=new Map(responders.map(p=>[p.id,p]));
 if(candidates.some(c=>!people.has(c.subjectPersonId)||!contacts.has(c.responderPersonId)))throw Error("Campaign person binding unavailable");
 const plan=prepareConsentRecipients(scope,candidates);
 const rows=[
 ...plan.ready.map(r=>({subject:people.get(r.subjectPersonId)!,responder:contacts.get(r.responderPersonId)!,email:r.email,state:"READY" as const,reason:null})),
 ...plan.held.map(r=>({subject:people.get(r.subjectPersonId)!,responder:contacts.get(r.responderPersonId)!,email:null,state:"HELD" as const,reason:r.reason})),
 ...ids.filter(id=>!candidates.some(c=>c.subjectPersonId===id)).map(id=>({subject:people.get(id)!,responder:null,email:null,state:"HELD" as const,reason:"NO_RESPONDER" as const}))
 ].sort((a,b)=>a.subject.name.localeCompare(b.subject.name)||a.subject.id.localeCompare(b.subject.id)||(a.responder?.id??"").localeCompare(b.responder?.id??""));
 const fingerprint=createHash("sha256").update(JSON.stringify(["sce-consent-contact-review-v1",scope,rows.map(r=>[r.subject.id,r.responder?.id??null,r.state,r.email,r.reason]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))])).digest("hex");
 return {fingerprint,templateVersionId:scope.templateVersionId,wordingHash:scope.wordingHash,subjectCount:subjects.length,ready:plan.ready.length,held:rows.filter(r=>r.state==="HELD").length,rows};
}
