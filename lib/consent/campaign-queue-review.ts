import {assertCompleteConsentCampaign} from "./campaign-preparation-binding";
import {isManualReminderRound,requireConsentReminder,type ConsentReminderLimits} from "./reminder-eligibility";
import {readCurrentConsentSelfRoutes,csvSelfDeliveryBinding,csvGuardianDeliveryBinding} from "./self-recipient-routing";
import {readCsvRouteInputs,currentCsvBinding} from "./csv-recipient-reader";
import {isCsvRouteMarker} from "./csv-recipient-routing";
import {createHash} from "node:crypto";
import type {Prisma} from "@prisma/client";
import {decryptInvitationMail,type InvitationEnvelope} from "./invitation-outbox-crypto";
import {normalizedConsentEmail} from "./email-code-core";
import {consentSubjectMailboxKey} from "./recipient-preflight";
import {readConsentAuthorityReviewHolds} from "./authority-review-holds";
import {consentInvitationDeliveryFingerprint} from "./invitation-outbox";
import {CLUB_IMAGE_CATEGORIES} from "./club-images";
type Config={reminderPolicy?:ConsentReminderLimits;origin:string;from:string;templateVersionId:string;templateWordingHash:string;encryptionKey:(id:string)=>Uint8Array|undefined};
const validKey=(v:unknown):v is string=>typeof v==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
export function validateConsentCampaignKey(value:unknown):string{if(!validKey(value)&&!(typeof value==="string"&&isManualReminderRound(value)))throw Error("Invalid campaign key");return value;}
export function consentCampaignQueueFingerprint(tenantId:string,campaignKey:string,rows:readonly {id:string;dedupeKey:string;expiresAt:Date}[]){
 if(rows.length<1||rows.length>25)throw Error("Campaign must contain one to 25 deliveries");
 return createHash("sha256").update(JSON.stringify(["sce-consent-queue-review-v1",tenantId,campaignKey,rows.map(r=>[r.id,r.dedupeKey,r.expiresAt.toISOString()]).sort((a,b)=>a[0].localeCompare(b[0]))])).digest("hex");
}
export async function loadConsentCampaignQueue(tenantId:string,campaignKey:string,config:Config,db:Prisma.TransactionClient,now:Date){
 validateConsentCampaignKey(campaignKey);
 const rows=await db.consentInvitationDelivery.findMany({where:{tenantId,campaignKey},orderBy:[{createdAt:"asc"},{id:"asc"}],take:26,
 include:{invitation:{select:{subjectPersonId:true,responderPersonId:true,templateVersionId:true,wordingHash:true,revokedAt:true,expiresAt:true,subject:{select:{id:true,firstName:true,lastName:true,displayName:true,imageUrl:true,isActive:true}},responder:{select:{id:true,firstName:true,lastName:true,displayName:true,imageUrl:true,email:true,isActive:true}}}}}});
 assertCompleteConsentCampaign(tenantId,campaignKey,rows);
 const fingerprint=consentCampaignQueueFingerprint(tenantId,campaignKey,rows);
 const reviewedRows=rows.filter(row=>row.reviewFingerprint===fingerprint&&row.reviewedAt&&row.reviewedByPersonId&&row.reviewedAt<=now&&now.getTime()-row.reviewedAt.getTime()<=1800000);
 const approvals=reviewedRows.length?await db.consentCampaignAuditEvent.findMany({where:{tenantId,campaignKey,kind:"APPROVED",queueFingerprint:fingerprint,createdAt:{in:reviewedRows.map(row=>row.reviewedAt!)},validUntil:{gt:now}},take:26,select:{actorPersonId:true,createdAt:true,validUntil:true,deliveryIdsJson:true}}):[];
 if(approvals.length>25)throw Error("Campaign approval history requires review");
 const activeRows=rows.filter(row=>!["SENT","CANCELLED","EXPIRED"].includes(row.state));
 // Scope every read to the pending links in this bounded queue. Delivery still
 // rechecks authority and the exact relationship under its own claim transaction.
 for(const row of activeRows){
  const link=row.invitation;
  if(row.expiresAt<=now||link.expiresAt<=now||link.revokedAt||!link.subject.isActive||!link.responder.isActive||link.templateVersionId!==config.templateVersionId||link.wordingHash!==config.templateWordingHash)throw Error("Campaign invitation changed");
 }
 const subjects=[...new Set(activeRows.map(row=>row.invitation.subjectPersonId))];
 if(subjects.length){
  const holds=await readConsentAuthorityReviewHolds(db,tenantId,subjects);
  if(subjects.some(id=>holds.get(id)!==false))throw Error("Campaign authority review required");
 }
 const selfIds=[...new Set(activeRows.filter(row=>row.invitation.subjectPersonId===row.invitation.responderPersonId).map(row=>row.invitation.subjectPersonId))];
 const selfRoutes=new Map((await readCurrentConsentSelfRoutes(db,tenantId,selfIds,config.templateVersionId,config.templateWordingHash,now)).map(r=>[r.subjectPersonId,r]));
 if(selfIds.some(id=>!selfRoutes.has(id)))throw Error("Self recipient review unavailable");
 const pairKey=(childPersonId:string,guardianPersonId:string)=>JSON.stringify([childPersonId,guardianPersonId]);
 const pairs=new Map<string,{childPersonId:string;guardianPersonId:string}>();
 for(const {invitation:link} of activeRows)if(link.subjectPersonId!==link.responderPersonId){
  const pair={childPersonId:link.subjectPersonId,guardianPersonId:link.responderPersonId};
  pairs.set(pairKey(pair.childPersonId,pair.guardianPersonId),pair);
 }
 if(pairs.size){
  const links=await db.guardianRelationship.findMany({
   where:{tenantId,childPerson:{tenantId},guardianPerson:{tenantId},OR:[...pairs.values()]},
   take:pairs.size+1,select:{tenantId:true,childPersonId:true,guardianPersonId:true,notes:true}
  });
  const csvIds=[...new Set(links.filter(l=>isCsvRouteMarker(l.notes)).map(l=>l.childPersonId))];
  const csv=csvIds.length?await readCsvRouteInputs(db,tenantId,csvIds,now):null;
  const responders=new Map(activeRows.map(row=>[pairKey(row.invitation.subjectPersonId,row.invitation.responderPersonId),row.invitation.responder]));
  const bindings=new Map(activeRows.map(row=>[pairKey(row.invitation.subjectPersonId,row.invitation.responderPersonId),csvGuardianDeliveryBinding(row.envelopeJson)]));
  const matched=new Set<string>();
  for(const link of links){
   const key=pairKey(link.childPersonId,link.guardianPersonId);
   if(link.tenantId!==tenantId||!pairs.has(key)||matched.has(key))throw Error("Campaign relationship changed");
   const responder=responders.get(key);
   if(bindings.get(key)&&bindings.get(key)!==link.notes)throw Error("CSV recipient binding changed");
   if(isCsvRouteMarker(link.notes)&&(!responder||!currentCsvBinding(csv?.plans.get(link.childPersonId),link.notes,responder,"PARENT")))throw Error("CSV recipient binding changed");
   matched.add(key);
  }
  if(matched.size!==pairs.size)throw Error("Campaign relationship changed");
 }
 // Only a durable initial hold plus an exact current media decision is excluded
 // from renewal. Keep all prior authority, relationship and contact checks.
 // Group in the database: history length must not multiply the queue projection.
 const heldSubjects=[...new Set(activeRows.filter(row=>row.state==="HELD"&&!row.reminderOfInvitationId).map(row=>row.invitation.subjectPersonId))];
 const answeredSubjects=new Set<string>();
 if(heldSubjects.length){
  const answers=await db.personConsentDecision.groupBy({by:["personId"],
   where:{tenantId,personId:{in:heldSubjects},templateVersionId:config.templateVersionId,wordingHash:config.templateWordingHash,category:{in:[...CLUB_IMAGE_CATEGORIES]}},
   orderBy:{personId:"asc"},take:heldSubjects.length+1});
  for(const {personId} of answers){
   if(!heldSubjects.includes(personId)||answeredSubjects.has(personId))throw Error("Campaign response evidence changed");
   answeredSubjects.add(personId);
  }
 }
 const identity=(p:{id:string;firstName:string;lastName:string;displayName:string|null;imageUrl:string|null})=>({id:p.id,name:p.displayName?.trim()||[p.firstName,p.lastName].join(" "),imageUrl:p.imageUrl});
 const items=[];
 const pendingMailboxes=new Set<string>();
 const sentRows=rows.filter(row=>row.state==="SENT");
 for(const row of rows){
  const link=row.invitation;let email:string|null=null;
  if(!["SENT","CANCELLED","EXPIRED"].includes(row.state)){
   if(row.reminderOfInvitationId){
    const original=await requireConsentReminder(tenantId,row.reminderOfInvitationId,config.reminderPolicy,db,now,row.id,campaignKey);
    if(original.subjectPersonId!==link.subjectPersonId||original.responderPersonId!==link.responderPersonId)throw Error("Reminder binding changed");
   }
   const envelope=row.envelopeJson as unknown as InvitationEnvelope,key=config.encryptionKey(envelope?.keyId);if(!key)throw Error("Campaign encryption unavailable");
   const mail=decryptInvitationMail({tenantId,deliveryId:row.id,invitationId:row.invitationId,expiresAt:row.expiresAt.toISOString()},envelope,key,envelope.keyId);
   email=mail.to;
   const self=link.subjectPersonId===link.responderPersonId?selfRoutes.get(link.subjectPersonId):undefined;
   const binding=csvSelfDeliveryBinding(row.envelopeJson);
   if(binding&&self?.reason!==binding||email!==normalizedConsentEmail(self?self.subject.email:link.responder.email)||mail.from!==config.from||row.dedupeKey!==consentInvitationDeliveryFingerprint({tenantId,campaignKey,subjectPersonId:link.subjectPersonId,responderPersonId:link.responderPersonId,templateVersionId:config.templateVersionId,wordingHash:config.templateWordingHash,reminderOfInvitationId:row.reminderOfInvitationId??undefined,origin:config.origin,from:config.from},email))throw Error("Campaign configuration or contact changed");
   const mailbox=consentSubjectMailboxKey(link.subjectPersonId,email);
   // SENT envelopes have been cleared. Compare the immutable delivery fingerprint
   // with this mailbox instead of guessing from a possibly changed Person email.
   if(pendingMailboxes.has(mailbox)||sentRows.some(sent=>sent.invitation.subjectPersonId===link.subjectPersonId&&sent.dedupeKey===consentInvitationDeliveryFingerprint({tenantId,campaignKey,subjectPersonId:sent.invitation.subjectPersonId,responderPersonId:sent.invitation.responderPersonId,templateVersionId:sent.invitation.templateVersionId,wordingHash:sent.invitation.wordingHash,reminderOfInvitationId:sent.reminderOfInvitationId??undefined,origin:config.origin,from:config.from},mail.to)))throw Error("Campaign duplicate subject mailbox requires review");
   pendingMailboxes.add(mailbox);
  }
  // A worker can disappear after claiming delivery. Expose the expired lease as
  // uncertain so staff can renew approval without resetting durable attempt data.
  // Sending still claims the original row under lock and reuses its provider key.
  // ANSWERED is a read-only projection. The durable delivery remains HELD.
  const state=row.state==="HELD"&&!row.reminderOfInvitationId&&answeredSubjects.has(link.subjectPersonId)?"ANSWERED":
   row.state==="SENDING"&&(!row.leaseUntil||row.leaseUntil<=now)?"UNCERTAIN":row.state;
  const reviewed=state!=="ANSWERED"&&reviewedRows.includes(row)&&approvals.some(approval=>approval.actorPersonId===row.reviewedByPersonId&&approval.createdAt.getTime()===row.reviewedAt!.getTime()&&approval.validUntil&&approval.validUntil>now&&Array.isArray(approval.deliveryIdsJson)&&approval.deliveryIdsJson.includes(row.id));
  items.push({id:row.id,providerCheckState:row.providerCheckState,providerCheckReason:row.providerCheckReason,isReminder:!!row.reminderOfInvitationId,attempts:row.attempts,state,subject:identity(link.subject),responder:identity(link.responder),email,expiresAt:row.expiresAt.toISOString(),reviewed});
 }
 return {fingerprint,items};
}
