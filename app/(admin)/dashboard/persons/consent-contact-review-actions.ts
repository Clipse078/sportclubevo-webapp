"use server";
import {getActiveTenantId} from "@/lib/tenants/active-tenant";
import {prisma} from "@/lib/db/prisma";
import {createSessionConsentWriteDependencies} from "@/lib/consent/session-write-dependencies";
import {resolveRequestAnyPermission} from "@/lib/permissions/resolve-request-any-permission";
import {PERMISSIONS} from "@/lib/permissions/permissions";
import {validateCampaignSelection} from "@/lib/consent/campaign-recipient-review";
import {reviewRecipients} from "@/lib/consent/dispatch-review";
import {classifyContactReview,type ContactReviewSource} from "@/lib/consent/contact-review-classifier";
import type {ContactBatchResponse,ContactEligibility} from "@/lib/consent/bulk-contact-review";

/** Contact checks only. No queue, invitation, membership, guardian or consent writes. */
export async function reviewConsentContactBatch(expectedTenantId:string,selection:unknown):Promise<ContactBatchResponse>{
 try{
  let ids:string[];
  try{ids=validateCampaignSelection(selection)}catch{return {ok:false,reason:"DENIED"}}
  const tenantId=await getActiveTenantId();
  if(!tenantId||tenantId!==expectedTenantId||!await createSessionConsentWriteDependencies(tenantId).authorize("ISSUE_LINK")||
   (await resolveRequestAnyPermission([PERMISSIONS.PEOPLE_CONTACT_VIEW],tenantId)).kind!=="granted"||
   (await resolveRequestAnyPermission([PERMISSIONS.PEOPLE_VIEW],tenantId)).kind!=="granted")return {ok:false,reason:"DENIED"};
  const now=new Date(),membership={tenantId,status:"ACTIVE" as const,startsAt:{lte:now},OR:[{endsAt:null},{endsAt:{gt:now}}]};
  const imported={tenantId,OR:[{source:{startsWith:"CLUBCORNER:"}},{source:{startsWith:"SFV:"}}]};
  const profiles=await prisma.person.findMany({
   where:{tenantId,id:{in:ids},isActive:true,OR:[{personMemberships:{some:membership}},{externalIdentities:{some:imported}}]},
   select:{id:true,email:true,dateOfBirth:true,personMemberships:{where:membership,select:{id:true},take:1},
    guardianRelationshipsAsChild:{where:{tenantId,guardianPerson:{tenantId,isActive:true,email:{not:null}}},select:{guardianPerson:{select:{email:true}}},take:5},
    externalIdentities:{where:imported,select:{source:true,externalPersonId:true}}}
  });
  if(profiles.length!==ids.length)return {ok:false,reason:"DENIED"};
  const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Zurich"}).format(now);
  const threshold=String(Number(today.slice(0,4))-18)+today.slice(4);
  const pending=profiles.filter(p=>p.externalIdentities.length&&classifyContactReview(p,[],today,threshold).review).map(p=>p.id);
  const members=profiles.filter(p=>p.personMemberships.length).map(p=>p.id);
  const snapshotLimit=25*36;
  const [snapshots,routes]=await Promise.all([
   pending.length?prisma.personImportContactSnapshot.findMany({where:{tenantId,personId:{in:pending},person:{tenantId}},select:{personId:true,source:true,externalPersonId:true,fingerprint:true,contactJson:true},take:snapshotLimit+1}):[],
   members.length?reviewRecipients(tenantId,members):null
  ]);
  const overflow=snapshots.length>snapshotLimit,byPerson=new Map<string,ContactReviewSource[]>();
  if(!overflow)for(const row of snapshots){const list=byPerson.get(row.personId)??[];list.push(row);byPerson.set(row.personId,list);}
  const ready=new Set(routes?.rows.filter(r=>r.state==="READY").map(r=>r.subject.id));
  const held=new Set(routes?.rows.filter(r=>r.state==="HELD").map(r=>r.subject.id));
  const rows=profiles.map(p=>{
   const contact=classifyContactReview(p,byPerson.get(p.id)??[],today,threshold,overflow&&pending.includes(p.id));
   const eligibility:ContactEligibility=!p.personMemberships.length?"IMPORT_ONLY":!routes?"POLICY_UNAVAILABLE":ready.has(p.id)&&!held.has(p.id)&&!contact.review&&!contact.group.endsWith("Zuordnung offen")?"ROUTE_READY":"ROUTE_HELD";
   return {id:p.id,...contact,eligibility};
  });
  return {ok:true,rows};
 }catch{return {ok:false,reason:"RETRY"};}
}
