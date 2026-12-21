import {readCurrentConsentSelfRoutes} from "@/lib/consent/self-recipient-routing";
import {prisma} from "@/lib/db/prisma";
import {verifyConsentTemplateVersion} from "@/lib/consent/template-version";
import {readConsentAuthorityReviewHolds} from "@/lib/consent/authority-review-holds";
import {buildCampaignRecipientReview,validateCampaignSelection} from "@/lib/consent/campaign-recipient-review";
export async function reviewRecipients(tenantId:string,selection:unknown){
 const ids=validateCampaignSelection(selection);
 const [subjects,versions,links]=await Promise.all([
 prisma.person.findMany({where:{tenantId,id:{in:ids},isActive:true},select:{id:true,displayName:true,firstName:true,lastName:true,imageUrl:true}}),
 prisma.personConsentTemplateVersion.findMany({where:{tenantId,status:"APPROVED"},take:21,orderBy:[{createdAt:"desc"},{id:"desc"}],select:{id:true,wordingHash:true,wordingJson:true}}),
 prisma.guardianRelationship.findMany({where:{tenantId,childPersonId:{in:ids},childPerson:{tenantId,isActive:true},guardianPerson:{tenantId}},take:2501,orderBy:{id:"asc"},select:{id:true,childPersonId:true,guardianPersonId:true,guardianPerson:{select:{id:true,displayName:true,firstName:true,lastName:true,imageUrl:true,email:true,isActive:true}}}})
 ]);
 if(subjects.length!==ids.length||versions.length>20||links.length>2500)throw Error("Invalid recipient scope");
 const policies=versions.filter(v=>verifyConsentTemplateVersion({tenantId,versionId:v.id},{tenantId,versionId:v.id,wording:v.wordingJson,wordingHash:v.wordingHash}).wording.choiceMode==="CLUB_MEDIA");
 if(policies.length!==1)return null;
 const holds=await readConsentAuthorityReviewHolds(prisma,tenantId,ids);
 const identity=(p:{id:string;displayName:string|null;firstName:string;lastName:string;imageUrl:string|null})=>({id:p.id,name:p.displayName?.trim()||[p.firstName,p.lastName].join(" "),imageUrl:p.imageUrl});
 const policy=policies[0];
 const [selfRoutes,knownSelfRoutes]=await Promise.all([readCurrentConsentSelfRoutes(prisma,tenantId,ids,policy.id,policy.wordingHash,new Date()),prisma.consentSelfRecipientRoute.findMany({where:{tenantId,subjectPersonId:{in:ids}},take:26,select:{subjectPersonId:true}})]);
 if(knownSelfRoutes.length>25)throw Error("Invalid recipient scope");
 const selfIds=new Set(selfRoutes.map(r=>r.subjectPersonId)),knownSelfIds=new Set(knownSelfRoutes.map(r=>r.subjectPersonId));
 // An expired/revoked self route stays held; never silently switch back to a parent.
 const guardianLinks=links.filter(l=>!knownSelfIds.has(l.childPersonId));
 const review=buildCampaignRecipientReview({tenantId,templateVersionId:policy.id,wordingHash:policy.wordingHash},subjects.map(identity),[...guardianLinks.map(l=>identity(l.guardianPerson)),...subjects.filter(p=>selfIds.has(p.id)).map(identity)],[...guardianLinks.map(l=>({tenantId,subjectPersonId:l.childPersonId,responderPersonId:l.guardianPersonId,associationId:l.id,email:l.guardianPerson.email,active:l.guardianPerson.isActive,hasOpenReview:holds.get(l.childPersonId)!})),...selfRoutes.map(r=>({tenantId,subjectPersonId:r.subjectPersonId,responderPersonId:r.subjectPersonId,associationId:"SELF:"+r.subjectPersonId,email:r.subject.email,active:true,hasOpenReview:holds.get(r.subjectPersonId)!}))]);

 return review;
}
