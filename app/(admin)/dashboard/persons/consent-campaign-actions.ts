"use server";
import {getActiveTenantId} from "@/lib/tenants/active-tenant";
import {prisma} from "@/lib/db/prisma";
import {createSessionConsentWriteDependencies} from "@/lib/consent/session-write-dependencies";
import {resolveRequestAnyPermission} from "@/lib/permissions/resolve-request-any-permission";
import {PERMISSIONS} from "@/lib/permissions/permissions";
import {verifyConsentTemplateVersion} from "@/lib/consent/template-version";
import {hasUnresolvedConsentAuthorityReview} from "@/lib/consent/declaration-service";
import {buildCampaignRecipientReview,validateCampaignSelection} from "@/lib/consent/campaign-recipient-review";
async function reviewAccess(tenantId:string){
 if(!await createSessionConsentWriteDependencies(tenantId).authorize("ISSUE_LINK"))return false;
 return (await resolveRequestAnyPermission([PERMISSIONS.PEOPLE_CONTACT_VIEW],tenantId)).kind==="granted";
}
export async function canReviewConsentCampaign(){
 const tenantId=await getActiveTenantId();return tenantId?reviewAccess(tenantId):false;
}
export async function reviewConsentCampaignRecipients(selection:unknown){
 try{
 const ids=validateCampaignSelection(selection),tenantId=await getActiveTenantId();
 if(!tenantId||!await reviewAccess(tenantId))return {ok:false as const};
 const [subjects,versions,links]=await Promise.all([
 prisma.person.findMany({where:{tenantId,id:{in:ids},isActive:true},select:{id:true,displayName:true,firstName:true,lastName:true,imageUrl:true}}),
 prisma.personConsentTemplateVersion.findMany({where:{tenantId,status:"APPROVED"},take:21,orderBy:[{createdAt:"desc"},{id:"desc"}],select:{id:true,wordingHash:true,wordingJson:true}}),
 prisma.guardianRelationship.findMany({where:{tenantId,childPersonId:{in:ids},childPerson:{tenantId,isActive:true},guardianPerson:{tenantId}},take:2501,orderBy:{id:"asc"},select:{id:true,childPersonId:true,guardianPersonId:true,guardianPerson:{select:{id:true,displayName:true,firstName:true,lastName:true,imageUrl:true,email:true,isActive:true}}}})
 ]);
 if(subjects.length!==ids.length||versions.length>20||links.length>2500)return {ok:false as const};
 const policies=versions.filter(v=>verifyConsentTemplateVersion({tenantId,versionId:v.id},{tenantId,versionId:v.id,wording:v.wordingJson,wordingHash:v.wordingHash}).wording.choiceMode==="CLUB_MEDIA");
 if(policies.length!==1)return {ok:false as const,reason:"POLICY_SELECTION_REQUIRED" as const};
 const holds=new Map(await Promise.all(ids.map(async id=>[id,await hasUnresolvedConsentAuthorityReview(prisma,tenantId,id)] as const)));
 const identity=(p:{id:string;displayName:string|null;firstName:string;lastName:string;imageUrl:string|null})=>({id:p.id,name:p.displayName?.trim()||[p.firstName,p.lastName].join(" "),imageUrl:p.imageUrl});
 const policy=policies[0];
 const review=buildCampaignRecipientReview({tenantId,templateVersionId:policy.id,wordingHash:policy.wordingHash},subjects.map(identity),links.map(l=>identity(l.guardianPerson)),links.map(l=>({tenantId,subjectPersonId:l.childPersonId,responderPersonId:l.guardianPersonId,associationId:l.id,email:l.guardianPerson.email,active:l.guardianPerson.isActive,hasOpenReview:holds.get(l.childPersonId)!})));
 return {ok:true as const,review,checkedAt:new Date().toISOString()};
 }catch{return {ok:false as const};}
}
