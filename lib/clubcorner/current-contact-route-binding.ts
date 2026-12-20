import {createHmac,timingSafeEqual} from "node:crypto";
import type {Prisma} from "@prisma/client";
import {consentRecipientHash,normalizedConsentEmail} from "../consent/email-code-core";
import {verifyConsentTemplateVersion} from "../consent/template-version";
import {checkCurrentClubcornerSourceMailbox,type CurrentReviewReader} from "./current-contact-coverage";

type RouteReader=CurrentReviewReader&Pick<Prisma.TransactionClient,"person"|"personConsentTemplateVersion">;
type BindingKey={version:string;secret:Uint8Array};
type ReviewRef={reviewRunId:string;subjectBindingDigest:string};
type BindingScope={tenantId:string;subjectPersonId:string;responderPersonId:string;email:string;templateVersionId:string;wordingHash:string;expectedReview?:ReviewRef};
export type CurrentContactRouteBinding={
 version:1;tenantId:string;subjectPersonId:string;responderPersonId:string;templateVersionId:string;wordingHash:string;
 sourceReview:ReviewRef;secretVersion:string;recipientHash:string;bindingHash:string;
};
const validId=(value:unknown):value is string=>typeof value==="string"&&!!value.trim()&&value.length<=180&&!/[\u0000-\u001f\u007f]/.test(value);
const validHash=(value:unknown):value is string=>typeof value==="string"&&/^[a-f0-9]{64}$/.test(value);
const exactKeys=(value:object,expected:readonly string[])=>{const actual=Object.keys(value).sort();return actual.length===expected.length&&actual.every((entry,index)=>entry===expected[index]);};
const bindingKeys=["bindingHash","recipientHash","responderPersonId","secretVersion","sourceReview","subjectPersonId","templateVersionId","tenantId","version","wordingHash"];
function key(value:BindingKey){
 if(!value||!/^[A-Za-z0-9_-]{1,80}$/.test(value.version)||!(value.secret instanceof Uint8Array)||value.secret.byteLength<32)throw Error("Current contact route key unavailable");
 return value;
}
function hmac(secret:Uint8Array,purpose:string,parts:readonly unknown[]){
 return createHmac("sha256",secret).update(JSON.stringify([purpose,...parts])).digest("hex");
}
function bindingHash(binding:Omit<CurrentContactRouteBinding,"bindingHash">,secret:Uint8Array){
 return hmac(secret,"sce-current-source-route-v1",[binding.version,binding.tenantId,binding.subjectPersonId,binding.responderPersonId,binding.templateVersionId,binding.wordingHash,binding.sourceReview.reviewRunId,binding.sourceReview.subjectBindingDigest,binding.secretVersion,binding.recipientHash]);
}
function equalHash(first:string,second:string){return validHash(first)&&validHash(second)&&timingSafeEqual(Buffer.from(first,"hex"),Buffer.from(second,"hex"));}
async function currentContext(tx:RouteReader,scope:BindingScope){
 const email=normalizedConsentEmail(scope.email);
 if(!email||![scope.tenantId,scope.subjectPersonId,scope.responderPersonId,scope.templateVersionId].every(validId)||!validHash(scope.wordingHash))return null;
 const current=await checkCurrentClubcornerSourceMailbox(tx,{tenantId:scope.tenantId,subjectPersonId:scope.subjectPersonId,email,...(scope.expectedReview!==undefined?{expectedReview:scope.expectedReview}:{})});
 if(current.state!=="CURRENT_SOURCE")return null;
 const ids=[...new Set([scope.subjectPersonId,scope.responderPersonId])];
 const [people,template]=await Promise.all([
  tx.person.findMany({where:{tenantId:scope.tenantId,id:{in:ids},isActive:true},take:3,select:{id:true,email:true}}),
  tx.personConsentTemplateVersion.findFirst({where:{tenantId:scope.tenantId,id:scope.templateVersionId,wordingHash:scope.wordingHash,status:"APPROVED"},select:{locale:true,wordingJson:true}}),
 ]);
 if(people.length!==ids.length||people.length>2||normalizedConsentEmail(people.find(person=>person.id===scope.responderPersonId)?.email)!==email||!template)return null;
 try{
  const verified=verifyConsentTemplateVersion({tenantId:scope.tenantId,versionId:scope.templateVersionId},{tenantId:scope.tenantId,versionId:scope.templateVersionId,wording:template.wordingJson,wordingHash:scope.wordingHash});
  if(verified.wording.locale!==template.locale||verified.wording.choiceMode!=="CLUB_MEDIA")return null;
 }catch{return null;}
 return {email,review:current.review};
}
/** Creates only an opaque server-side routing prerequisite. It does not create a
 * guardian link, responder authority, invitation, challenge, decision or send. */
export async function createCurrentClubcornerContactRouteBinding(tx:RouteReader,scope:BindingScope,bindingKey:BindingKey):Promise<CurrentContactRouteBinding|null>{
 const activeKey=key(bindingKey),current=await currentContext(tx,scope);if(!current)return null;
 const value:Omit<CurrentContactRouteBinding,"bindingHash">={version:1,tenantId:scope.tenantId,subjectPersonId:scope.subjectPersonId,responderPersonId:scope.responderPersonId,templateVersionId:scope.templateVersionId,wordingHash:scope.wordingHash,sourceReview:current.review,secretVersion:activeKey.version,recipientHash:consentRecipientHash(scope.tenantId,current.email,activeKey.secret)};
 return {...value,bindingHash:bindingHash(value,activeKey.secret)};
}
/** Rechecks the exact current source, active people and approved wording before
 * accepting an opaque binding. Authority/declaration checks remain separate. */
export async function verifyCurrentClubcornerContactRouteBinding(tx:RouteReader,scope:BindingScope,binding:unknown,bindingKey:BindingKey){
 const activeKey=key(bindingKey);
 if(!binding||typeof binding!=="object"||Array.isArray(binding))return false;
 const value=binding as CurrentContactRouteBinding;
 if(!exactKeys(value,bindingKeys)||value.version!==1||value.secretVersion!==activeKey.version||value.tenantId!==scope.tenantId||value.subjectPersonId!==scope.subjectPersonId||value.responderPersonId!==scope.responderPersonId||value.templateVersionId!==scope.templateVersionId||value.wordingHash!==scope.wordingHash||!value.sourceReview||typeof value.sourceReview!=="object"||Array.isArray(value.sourceReview)||!exactKeys(value.sourceReview,["reviewRunId","subjectBindingDigest"])||!validId(value.sourceReview.reviewRunId)||!validHash(value.sourceReview.subjectBindingDigest)||!validHash(value.recipientHash)||!validHash(value.bindingHash))return false;
 const expected=scope.expectedReview;
 if(expected!==undefined&&(!expected||expected.reviewRunId!==value.sourceReview.reviewRunId||expected.subjectBindingDigest!==value.sourceReview.subjectBindingDigest))return false;
 // Authenticate the opaque scope before any source or person lookup. A valid
 // MAC is only a routing prerequisite: even authentic bindings must be current.
 const email=normalizedConsentEmail(scope.email);if(!email)return false;
 const expectedRecipient=consentRecipientHash(scope.tenantId,email,activeKey.secret);
 const {bindingHash:provided,...unsigned}=value;
 if(!equalHash(value.recipientHash,expectedRecipient)||!equalHash(provided,bindingHash(unsigned,activeKey.secret)))return false;
 return !!await currentContext(tx,{...scope,expectedReview:value.sourceReview});
}
