import type {Prisma} from "@prisma/client";
import {readCurrentConsentSelfRoutes} from "@/lib/consent/self-recipient-routing";
import {prisma} from "@/lib/db/prisma";
import {verifyConsentTemplateVersion} from "@/lib/consent/template-version";
import {readConsentAuthorityReviewHolds} from "@/lib/consent/authority-review-holds";
import {buildCampaignRecipientReview,validateCampaignSelection} from "@/lib/consent/campaign-recipient-review";
import {readCsvRouteInputs,currentCsvBinding} from "./csv-recipient-reader";
import {csvRouteMatchesPerson,consentAgeDays,CSV_ROUTE_MARKER} from "./csv-recipient-routing";

export async function reviewRecipients(tenantId:string,selection:unknown,loaded?:Awaited<ReturnType<typeof readCsvRouteInputs>>,db:Prisma.TransactionClient=prisma){
 const ids=validateCampaignSelection(selection),now=new Date();
 const [csv,versions,links,holds]=await Promise.all([
  loaded??readCsvRouteInputs(db,tenantId,ids,now),
  db.personConsentTemplateVersion.findMany({where:{tenantId,status:"APPROVED"},take:21,orderBy:[{createdAt:"desc"},{id:"desc"}],select:{id:true,wordingHash:true,wordingJson:true}}),
  db.guardianRelationship.findMany({where:{tenantId,childPersonId:{in:ids},childPerson:{tenantId,isActive:true},guardianPerson:{tenantId}},take:2501,orderBy:{id:"asc"},select:{id:true,notes:true,childPersonId:true,guardianPersonId:true,guardianPerson:{select:{id:true,displayName:true,firstName:true,lastName:true,imageUrl:true,email:true,isActive:true,dateOfBirth:true}}}}),
  readConsentAuthorityReviewHolds(db,tenantId,ids)
 ]);
 const subjects=csv.profiles.filter(p=>ids.includes(p.id));
 if(subjects.length!==ids.length||versions.length>20||links.length>2500)throw Error("Invalid recipient scope");
 const policies=versions.filter(v=>verifyConsentTemplateVersion({tenantId,versionId:v.id},{tenantId,versionId:v.id,wording:v.wordingJson,wordingHash:v.wordingHash}).wording.choiceMode==="CLUB_MEDIA");
 if(policies.length!==1)return null;
 const identity=(p:{id:string;displayName:string|null;firstName:string;lastName:string;imageUrl:string|null})=>({id:p.id,name:p.displayName?.trim()||[p.firstName,p.lastName].join(" "),imageUrl:p.imageUrl});
 const policy=policies[0];
 const [selfRoutes,knownSelfRoutes]=await Promise.all([readCurrentConsentSelfRoutes(db,tenantId,ids,policy.id,policy.wordingHash,now,csv.plans),db.consentSelfRecipientRoute.findMany({where:{tenantId,subjectPersonId:{in:ids}},take:26,select:{subjectPersonId:true}})]);
 if(knownSelfRoutes.length>25)throw Error("Invalid recipient scope");
 const {today,threshold}=consentAgeDays(now),byId=new Map(subjects.map(p=>[p.id,p]));
 const knownSelfIds=new Set(knownSelfRoutes.map(r=>r.subjectPersonId));
 const acceptedSelf=selfRoutes.filter(r=>{
  const plan=csv.plans.get(r.subjectPersonId),subject=byId.get(r.subjectPersonId);
  if(!plan?.scope)return true;
  const birth=subject?.dateOfBirth?.toISOString().slice(0,10);
  return !!birth&&birth<=threshold&&birth<=today&&(plan.routes.some(route=>route.kind==="SELF"&&csvRouteMatchesPerson(route,{...r.subject,displayName:null})));
 });
 const selfIds=new Set(acceptedSelf.map(r=>r.subjectPersonId));
 // Never silently switch an expired/revoked self route to a guardian. For
 // CSV members use only the age-appropriate, exact source route; choose one
 // explicit parent slot, not every mailbox in an old profile.
 const guardianLinks=subjects.flatMap(subject=>{
  const available=links.filter(l=>l.childPersonId===subject.id&&!knownSelfIds.has(l.childPersonId));
  const plan=csv.plans.get(subject.id);
  if(!plan?.scope)return available.filter(l=>currentCsvBinding(plan,l.notes,l.guardianPerson,"PARENT"));
  const birth=subject.dateOfBirth?.toISOString().slice(0,10);
  if(!birth||birth<=threshold||birth>today)return [];
  for(const route of plan.routes.filter(r=>r.kind==="PARENT")){
   const matches=available.filter(l=>l.guardianPerson.isActive&&(!l.guardianPerson.dateOfBirth||l.guardianPerson.dateOfBirth.toISOString().slice(0,10)<=threshold)&&csvRouteMatchesPerson(route,l.guardianPerson)&&currentCsvBinding(plan,l.notes,l.guardianPerson,"PARENT"));
   const explicit=matches.filter(l=>l.notes===CSV_ROUTE_MARKER+route.fingerprint);
   if(explicit.length===1)return explicit;
   if(matches.length===1)return matches;
   if(matches.length>1)return [];
  }
  return [];
 });
 return buildCampaignRecipientReview({tenantId,templateVersionId:policy.id,wordingHash:policy.wordingHash},subjects.map(identity),[...guardianLinks.map(l=>identity(l.guardianPerson)),...subjects.filter(p=>selfIds.has(p.id)).map(identity)],[...guardianLinks.map(l=>({tenantId,subjectPersonId:l.childPersonId,responderPersonId:l.guardianPersonId,associationId:l.id,email:l.guardianPerson.email,active:l.guardianPerson.isActive,hasOpenReview:holds.get(l.childPersonId)!})),...acceptedSelf.map(r=>({tenantId,subjectPersonId:r.subjectPersonId,responderPersonId:r.subjectPersonId,associationId:"SELF:"+r.subjectPersonId,email:r.subject.email,active:true,hasOpenReview:holds.get(r.subjectPersonId)!}))]);
}
