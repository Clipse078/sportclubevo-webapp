"use server";
import {getActiveTenantId} from "@/lib/tenants/active-tenant";
import {prisma} from "@/lib/db/prisma";
import {createSessionConsentWriteDependencies} from "@/lib/consent/session-write-dependencies";
import {resolveRequestAnyPermission} from "@/lib/permissions/resolve-request-any-permission";
import {PERMISSIONS} from "@/lib/permissions/permissions";
import {validateCampaignSelection} from "@/lib/consent/campaign-recipient-review";
import {reviewRecipients} from "@/lib/consent/dispatch-review";
import {classifyContactReview} from "@/lib/consent/contact-review-classifier";
import {CSV_SOURCE_FILTER,consentAgeDays,CSV_ROUTE_MARKER,isCsvRouteMarker,csvRouteMatchesPerson,csvParentName} from "@/lib/consent/csv-recipient-routing";
import {readCsvRouteInputs} from "@/lib/consent/csv-recipient-reader";
import {bindAcceptedCsvRecipientRoutes,readCsvRoutingPolicies} from "@/lib/consent/csv-recipient-binding";
import {readConsentAuthorityReviewHolds} from "@/lib/consent/authority-review-holds";
import {normalizedConsentEmail} from "@/lib/consent/email-code-core";
import type {ContactBatchResponse,ContactEligibility,ContactHoldReason} from "@/lib/consent/bulk-contact-review";

async function access(expectedTenantId:string,write=false){
 const tenantId=await getActiveTenantId();if(!tenantId||tenantId!==expectedTenantId)return null;
 const deps=createSessionConsentWriteDependencies(tenantId);
 const [actor,view,contact,editor,authority]=await Promise.all([
  deps.authorize("ISSUE_LINK"),
  resolveRequestAnyPermission([PERMISSIONS.PEOPLE_VIEW],tenantId),
  resolveRequestAnyPermission([PERMISSIONS.PEOPLE_CONTACT_VIEW],tenantId),
  write?resolveRequestAnyPermission([PERMISSIONS.PEOPLE_CONTACT_MANAGE],tenantId):null,
  write?deps.authorize("VERIFY_AUTHORITY"):null
 ]);
 if(!actor||actor.tenantId!==tenantId||view.kind!=="granted"||contact.kind!=="granted"||write&&(editor?.kind!=="granted"||!authority||authority.tenantId!==tenantId||authority.actorPersonId!==actor.actorPersonId))return null;
 return {tenantId,actor};
}
/** Contact checks only. No queue, invitation, membership, guardian or consent writes. */
export async function reviewConsentContactBatch(expectedTenantId:string,selection:unknown):Promise<ContactBatchResponse>{
 try{
  let ids:string[];
  try{ids=validateCampaignSelection(selection)}catch{return {ok:false,reason:"DENIED"}}
  const authorized=await access(expectedTenantId);if(!authorized)return {ok:false,reason:"DENIED"};
  const {tenantId}=authorized,now=new Date(),membership={tenantId,status:"ACTIVE" as const,startsAt:{lte:now},OR:[{endsAt:null},{endsAt:{gt:now}}]};
  const imported={tenantId,...CSV_SOURCE_FILTER};
  const profiles=await prisma.person.findMany({
   where:{tenantId,id:{in:ids},isActive:true,OR:[{personMemberships:{some:membership}},{externalIdentities:{some:imported}}]},
   select:{id:true,firstName:true,lastName:true,displayName:true,imageUrl:true,email:true,dateOfBirth:true,personMemberships:{where:membership,select:{id:true},take:1},
    guardianRelationshipsAsChild:{where:{tenantId,guardianPerson:{tenantId}},select:{guardianPerson:{select:{email:true,isActive:true}}},take:5},
    externalIdentities:{where:imported,select:{source:true,externalPersonId:true}}}
  });
  if(profiles.length!==ids.length)return {ok:false,reason:"DENIED"};
  const {today,threshold}=consentAgeDays(now);
  const csv=await readCsvRouteInputs(prisma,tenantId,ids,now,profiles);
  const members=profiles.filter(p=>p.personMemberships.length||csv.plans.get(p.id)?.scope).map(p=>p.id);
  const [routes,policy,holds,known]=members.length?await Promise.all([
   reviewRecipients(tenantId,members,csv),
   readCsvRoutingPolicies(prisma,tenantId),
   readConsentAuthorityReviewHolds(prisma,tenantId,members),
   prisma.consentSelfRecipientRoute.findMany({where:{tenantId,subjectPersonId:{in:members}},select:{subjectPersonId:true,reason:true,revokedAt:true,templateVersionId:true,wordingHash:true,validUntil:true}})
  ]):[null,null,new Map<string,boolean>(),[]] as const;
  const ready=new Set(routes?.rows.filter(r=>r.state==="READY").map(r=>r.subject.id));
  const held=new Set(routes?.rows.filter(r=>r.state==="HELD").map(r=>r.subject.id));
  const knownById=new Map(known.map(r=>[r.subjectPersonId,r]));
  // Read only the possible parent profiles for routes that still need binding.
  // No user-account or authority changes, no mailbox/name returned by this action.
  const parentAddresses=[...new Set(profiles.flatMap(p=>{
   const route=csv.plans.get(p.id)?.routes[0];
   return route?.kind==="PARENT"&&!p.guardianRelationshipsAsChild.length&&!knownById.has(p.id)&&!ready.has(p.id)?[route.email]:[];
  }))];
  const parentCandidates=parentAddresses.length?await prisma.person.findMany({
   where:{tenantId,email:{in:parentAddresses,mode:"insensitive"}},take:501,
   select:{id:true,firstName:true,lastName:true,displayName:true,email:true,isActive:true,dateOfBirth:true,userId:true}
  }):[];
  const rows=profiles.map(p=>{
   const plan=csv.plans.get(p.id),profile={...p,guardianRelationshipsAsChild:p.guardianRelationshipsAsChild.filter(g=>g.guardianPerson.isActive)};
   const contact=classifyContactReview(profile,csv.byPerson.get(p.id)??[],today,threshold,csv.overflow&&p.externalIdentities.length>0);
   const route=plan?.routes[0],prior=knownById.get(p.id);
   let parentIssue:ContactHoldReason|undefined;
   if(route?.kind==="PARENT"&&!prior&&!p.guardianRelationshipsAsChild.length&&!ready.has(p.id)){
    const matches=parentCandidates.filter(candidate=>csvRouteMatchesPerson(route,candidate));
    const match=matches[0];
    if(parentCandidates.length>500)parentIssue="PARENT_LOOKUP_LIMIT";
    else if(matches.length>1)parentIssue="PARENT_AMBIGUOUS";
    else if(match?.userId)parentIssue="PARENT_ACCOUNT";
    else if(match&&(match.id===p.id||!match.isActive||match.dateOfBirth&&match.dateOfBirth.toISOString().slice(0,10)>threshold))parentIssue="PARENT_UNAVAILABLE";
    else if(!match){
     const name=csvParentName(route.name,p.lastName);
     if(!name.firstName||!name.lastName)parentIssue="PARENT_NAME_INCOMPLETE";
    }
   }
   const eligibleBinding=!!route&&holds.get(p.id)===false&&!!policy&&(route.kind==="SELF"
    ?policy.wording.allowSelfDeclarations&&normalizedConsentEmail(p.email)===route.email&&(!prior||!prior.revokedAt&&isCsvRouteMarker(prior.reason)&&prior.reason===CSV_ROUTE_MARKER+route.fingerprint&&prior.templateVersionId===policy.template.id&&prior.wordingHash===policy.template.wordingHash&&prior.validUntil<=now)
    :policy.wording.allowGuardianDeclarations&&!prior&&!p.guardianRelationshipsAsChild.length&&!parentIssue);
   const eligibility:ContactEligibility=!p.personMemberships.length&&!plan?.scope?"IMPORT_ONLY":!routes||!policy?"POLICY_UNAVAILABLE":
    ready.has(p.id)&&!held.has(p.id)&&!contact.review?"ROUTE_READY":eligibleBinding?"CSV_ROUTE_PENDING":"ROUTE_HELD";
   let holdReason:ContactHoldReason|undefined;
   if(eligibility==="POLICY_UNAVAILABLE")holdReason="POLICY_UNAVAILABLE";
   else if(eligibility==="ROUTE_HELD"){
    const preflight=routes?.rows.find(r=>r.subject.id===p.id&&r.state==="HELD"&&r.reason!=="NO_RESPONDER")?.reason;
    if(holds.get(p.id)!==false)holdReason="AUTHORITY_REVIEW";
    else if(preflight&&preflight!=="NO_RESPONDER")holdReason=preflight;
    else if(plan?.reason&&plan.reason!=="OUTSIDE_SCOPE")holdReason=plan.reason;
    else if(route?.kind==="SELF"){
     holdReason=!policy?.wording.allowSelfDeclarations?"SELF_POLICY":prior?.revokedAt?"SELF_REVOKED":
      normalizedConsentEmail(p.email)!==route.email?"SELF_EMAIL_MISMATCH":prior?"SELF_EXISTING":"ROUTE_NOT_CONFIRMED";
    }else if(route?.kind==="PARENT"){
     holdReason=!policy?.wording.allowGuardianDeclarations?"PARENT_POLICY":prior?"SELF_EXISTING":
      p.guardianRelationshipsAsChild.length?"PARENT_EXISTING":parentIssue??"ROUTE_NOT_CONFIRMED";
    }else holdReason=contact.review?"CONTACT_MISSING":"ROUTE_NOT_CONFIRMED";
   }
   return {id:p.id,...contact,eligibility,...(holdReason?{holdReason}:{})};
  });
  return {ok:true,rows};
 }catch{return {ok:false,reason:"RETRY"};}
}

/** Owner-operated, explicitly confirmed routing setup. Never sends or prepares
 * invitations and does not create memberships, accounts, or consent evidence.
 * The batch re-reads the same actual invitation review after committing.
 */
export async function applyConsentCsvRoutingBatch(expectedTenantId:string,selection:unknown,confirmed:boolean):Promise<ContactBatchResponse>{
 try{
  if(confirmed!==true)return {ok:false,reason:"DENIED"};
  let ids:string[];try{ids=validateCampaignSelection(selection)}catch{return {ok:false,reason:"DENIED"}}
  if(process.env.VERCEL_ENV!=="production"||process.env.VERCEL_GIT_COMMIT_REF!=="STAGE")return {ok:false,reason:"DENIED"};
  const authorized=await access(expectedTenantId,true);if(!authorized)return {ok:false,reason:"DENIED"};
  // No route setup from an arbitrary browser payload. Every destination is re-derived from stored CSV evidence.
  await bindAcceptedCsvRecipientRoutes(prisma,{tenantId:authorized.tenantId,actorPersonId:authorized.actor.actorPersonId,selection:ids,now:new Date()});
  const result=await reviewConsentContactBatch(expectedTenantId,ids);
  if(!result.ok)return result;
  return {ok:true,rows:result.rows.map(row=>row.eligibility==="CSV_ROUTE_PENDING"?{...row,eligibility:"ROUTE_HELD" as const,holdReason:"ROUTE_NOT_CONFIRMED" as const}:row)};
 }catch{return {ok:false,reason:"RETRY"};}
}

/** Count-only inventory for the approved retention proposal. No row content,
 * deletion, policy switch or provider request. Audit-view access is required.
 */
export async function readConsentRetentionInventory(expectedTenantId:string){
 try{
  const authorized=await access(expectedTenantId);if(!authorized)return null;
  const {tenantId}=authorized;
  const audit=await resolveRequestAnyPermission([PERMISSIONS.CONSENT_AUDIT_VIEW],tenantId);
  if(audit.kind!=="granted")return null;
  const now=new Date();
  const [expiredUnverifiedChallenges,expiredRateBuckets,expiredSyntheticDeliveries,receipts,decisions,deliveryRecords,unresolvedDeliveries,authorityDeclarations,authorityReviews,auditEvents]=await prisma.$transaction([
   prisma.personConsentEmailChallenge.count({where:{tenantId,expiresAt:{lte:now},verifiedAt:null,OR:[{sessionExpiresAt:null},{sessionExpiresAt:{lte:now}}]}}),
   prisma.personConsentRateBucket.count({where:{tenantId,expiresAt:{lte:now}}}),
   prisma.personConsentSyntheticDelivery.count({where:{tenantId,expiresAt:{lte:now}}}),
   prisma.personConsentReceipt.count({where:{tenantId}}),
   prisma.personConsentDecision.count({where:{tenantId}}),
   prisma.consentInvitationDelivery.count({where:{tenantId}}),
   prisma.consentInvitationDelivery.count({where:{tenantId,state:{notIn:["SENT","CANCELLED","EXPIRED"]}}}),
   prisma.personConsentAuthorityDeclaration.count({where:{tenantId}}),
   prisma.personConsentAuthorityReview.count({where:{tenantId}}),
   prisma.consentCampaignAuditEvent.count({where:{tenantId}})
  ],{isolationLevel:"RepeatableRead"});
  return {expiredUnverifiedChallenges,expiredRateBuckets,expiredSyntheticDeliveries,receipts,decisions,deliveryRecords,unresolvedDeliveries,authorityDeclarations,authorityReviews,auditEvents};
 }catch{return null;}
}
