"use server";
import {getActiveTenantId} from "@/lib/tenants/active-tenant";
import {createSessionConsentWriteDependencies} from "@/lib/consent/session-write-dependencies";
import {reviewConsentAuthorityDeclaration} from "@/lib/consent/declaration-service";
import {readAuthorityAnswer} from "@/lib/consent/authority-policy";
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
