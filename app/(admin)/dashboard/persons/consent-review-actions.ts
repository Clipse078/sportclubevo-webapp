"use server";
import {getActiveTenantId} from "@/lib/tenants/active-tenant";
import {createSessionConsentWriteDependencies} from "@/lib/consent/session-write-dependencies";
import {reviewConsentAuthorityDeclaration} from "@/lib/consent/declaration-service";
import {readAuthorityAnswer} from "@/lib/consent/authority-policy";
import {prepareConsentRecipients} from "@/lib/consent/recipient-preflight";
import {verifyConsentTemplateVersion} from "@/lib/consent/template-version";
import {hasUnresolvedConsentAuthorityReview} from "@/lib/consent/declaration-service";
import {resolveRequestAnyPermission} from "@/lib/permissions/resolve-request-any-permission";
import {PERMISSIONS} from "@/lib/permissions/permissions";
import {prisma} from "@/lib/db/prisma";
const valid=(v:unknown):v is string=>typeof v==="string"&&!!v.trim()&&v.length<=180&&!/[\u0000-\u001f\u007f]/.test(v);
export async function readPersonConsentReviews(personId:string){
 const tenantId=await getActiveTenantId();if(!tenantId||!valid(personId))return {ok:false as const};
 const deps=createSessionConsentWriteDependencies(tenantId),actor=await deps.authorize("VERIFY_AUTHORITY");
 if(!actor)return {ok:false as const};
 try{
 const rows=await prisma.personConsentAuthorityDeclaration.findMany({where:{tenantId,outcome:"REVIEW_REQUIRED",invitation:{tenantId,subjectPersonId:personId},reviews:{none:{}}},orderBy:[{createdAt:"asc"},{id:"asc"}],take:26,
 select:{id:true,createdAt:true,responseJson:true,reviewReasonsJson:true,invitation:{select:{responderPersonId:true,responder:{select:{firstName:true,lastName:true,displayName:true}}}}}});
 return {ok:true as const,more:rows.length>25,items:rows.slice(0,25).map(row=>({id:row.id,createdAt:row.createdAt.toISOString(),name:row.invitation.responder.displayName?.trim()||[row.invitation.responder.firstName,row.invitation.responder.lastName].join(" "),selfReview:row.invitation.responderPersonId===actor.actorPersonId,
 reasons:Array.isArray(row.reviewReasonsJson)?row.reviewReasonsJson.filter((v):v is string=>typeof v==="string").slice(0,20):[],answer:readAuthorityAnswer(row.responseJson),expectedSequence:0}))};
 }catch{return {ok:false as const};}
}
export async function decidePersonConsentReview(input:{personId:string;declarationId:string;decision:"APPROVED"|"REJECTED";reason:string;requestKey:string;expectedSequence:number;resolution:{authorityConfirmed:boolean;objectionResolved:boolean;subjectRightsSatisfied:boolean}}){
 const tenantId=await getActiveTenantId();if(!tenantId||!valid(input?.personId)||!valid(input?.declarationId))return {ok:false as const};
 const deps=createSessionConsentWriteDependencies(tenantId),actor=await deps.authorize("VERIFY_AUTHORITY");if(!actor)return {ok:false as const};
 try{
 const row=await prisma.personConsentAuthorityDeclaration.findFirst({where:{id:input.declarationId,tenantId,invitation:{tenantId,subjectPersonId:input.personId}},select:{invitation:{select:{responderPersonId:true}}}});
 if(!row||row.invitation.responderPersonId===actor.actorPersonId)return {ok:false as const};
 await reviewConsentAuthorityDeclaration({tenantId,declarationId:input.declarationId,decision:input.decision,reason:input.reason,requestKey:input.requestKey,expectedSequence:input.expectedSequence,resolution:input.resolution},deps);
 return {ok:true as const};
 }catch{return {ok:false as const};}
}

export async function readPersonConsentRecipientPlan(personId:string){
 const tenantId=await getActiveTenantId();if(!tenantId||!valid(personId))return {ok:false as const};
 const deps=createSessionConsentWriteDependencies(tenantId);
 if(!await deps.authorize("ISSUE_LINK"))return {ok:false as const};
 const contactPermission=await resolveRequestAnyPermission([PERMISSIONS.PEOPLE_CONTACT_VIEW],tenantId);if(contactPermission.kind!=="granted")return {ok:false as const};
 try{
 const subject=await prisma.person.findFirst({where:{tenantId,id:personId},select:{id:true,isActive:true}});
 if(!subject)return {ok:false as const};
 const versions=await prisma.personConsentTemplateVersion.findMany({where:{tenantId,status:"APPROVED"},orderBy:[{createdAt:"desc"},{id:"desc"}],take:21,select:{id:true,wordingHash:true,wordingJson:true}});
 if(versions.length>20)return {ok:false as const,reason:"POLICY_SELECTION_REQUIRED" as const};
 const policies=versions.filter(v=>verifyConsentTemplateVersion({tenantId,versionId:v.id},{tenantId,versionId:v.id,wording:v.wordingJson,wordingHash:v.wordingHash}).wording.choiceMode==="CLUB_MEDIA");
 if(policies.length!==1)return {ok:false as const,reason:"POLICY_SELECTION_REQUIRED" as const};
 const policy=policies[0];
 const [links,hold]=await Promise.all([
 prisma.guardianRelationship.findMany({where:{tenantId,childPersonId:personId,childPerson:{tenantId},guardianPerson:{tenantId}},orderBy:{id:"asc"},take:101,select:{id:true,guardianPersonId:true,guardianPerson:{select:{email:true,isActive:true}}}}),
 hasUnresolvedConsentAuthorityReview(prisma,tenantId,personId),
 ]);
 if(links.length>100)return {ok:false as const};
 const plan=prepareConsentRecipients({tenantId,templateVersionId:policy.id,wordingHash:policy.wordingHash},links.map(link=>({tenantId,subjectPersonId:personId,responderPersonId:link.guardianPersonId,associationId:link.id,email:link.guardianPerson.email,active:subject.isActive&&link.guardianPerson.isActive,hasOpenReview:hold})));
 // No contact addresses or invitation tokens are returned to this summary panel.
 return {ok:true as const,ready:plan.counts.ready,held:plan.counts.held,noResponder:links.length===0,templateVersionId:policy.id};
 }catch{return {ok:false as const};}
}
