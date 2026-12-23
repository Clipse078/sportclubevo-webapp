import {dispatchMail,audienceIntro,swissExpiry} from "./dispatch-mail";
import {isConsentSerializationFailure} from "./transaction-retry";
import {CLUB_IMAGE_CATEGORIES} from "./club-images";
import {assertCompleteConsentCampaign} from "./campaign-preparation-binding";
import type {ConsentDeliveryCheck} from "./provider-delivery-check";
import {currentConsentDeliveryRoute,csvSelfDeliveryBinding,csvGuardianDeliveryBinding} from "./self-recipient-routing";
import {assertCurrentCsvGuardianBinding} from "./csv-recipient-reader";
import {isCsvRouteMarker} from "./csv-recipient-routing";
import {requireConsentReminder,type ConsentReminderLimits} from "./reminder-eligibility";
import {hasUnresolvedConsentAuthorityReview} from "./declaration-service";
import {invitationCopy} from "./invitation-copy";
import {readConsentTemplateWording} from "./template-version";
import {createHash,randomUUID} from "node:crypto";
import type {Prisma,PrismaClient} from "@prisma/client";
import {issueConsentInvitation} from "./invitation-links";
import {encryptInvitationMail,decryptInvitationMail,encryptSentRecipient,type InvitationEnvelope,type InvitationMail} from "./invitation-outbox-crypto";
import type {ConsentWriteDependencies} from "./write-service";
export type ConsentOutboxDependencies=ConsentWriteDependencies&{
 brand?:{name:string;logoUrl:string|null};
 db:PrismaClient;now:()=>Date;encryptionKeyId:string;encryptionKey:(id:string)=>Uint8Array|undefined;
 checkReminderDelivery?:(input:{tenantId:string;originalInvitationId:string;recipient:string})=>Promise<ConsentDeliveryCheck>;reminderPolicy?:ConsentReminderLimits;reminderDeliveryEnabled?:boolean;reviewFingerprint?:string;deliveryEnabled:boolean;deliver:(message:InvitationMail&{idempotencyKey:string})=>Promise<{providerMessageId:string}>;
};
export type Prepare={reminderOfInvitationId?:string;tenantId:string;campaignKey:string;subjectPersonId:string;responderPersonId:string;templateVersionId:string;wordingHash:string;origin:string;from:string};
export function consentInvitationDeliveryFingerprint(command:Prepare,email:string){return createHash("sha256").update(JSON.stringify(["sce-consent-campaign-v1",command.tenantId,command.campaignKey,command.subjectPersonId,command.responderPersonId,command.templateVersionId,command.wordingHash,email,command.origin,command.from,...(command.reminderOfInvitationId?["reminder",command.reminderOfInvitationId]:[])])).digest("hex");}
const id=(v:unknown)=>typeof v==="string"&&!!v.trim()&&v.length<=180&&!/[\u0000-\u001f\u007f]/.test(v);
function clock(deps:ConsentOutboxDependencies){const date=deps.now();if(!(date instanceof Date)||!Number.isFinite(date.getTime()))throw Error("Delivery clock unavailable");return date;}
function canonicalOrigin(value:string){const url=new URL(value);if(url.protocol!=="https:"||url.origin!==value||url.username||url.password)throw Error("Invalid delivery origin");return url.origin;}
function escape(value:string){const entities:Record<string,string>={"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"};return value.replace(/[&<>"']/g,c=>entities[c]);}
/** Trusted server-only preparation. No email is sent. afterIssue persists ciphertext in the issuer's transaction. */
export async function prepareConsentInvitationDelivery(command:Prepare,deps:ConsentOutboxDependencies,preparation?:{tx:Prisma.TransactionClient;fingerprint:string;size:number;expectedEmail:string}){
 const db=preparation?.tx??deps.db;
 if(![command.tenantId,command.campaignKey,command.subjectPersonId,command.responderPersonId,command.templateVersionId].every(id)||!/^[a-f0-9]{64}$/.test(command.wordingHash))throw Error("Invalid campaign scope");
 if(command.reminderOfInvitationId&&!id(command.reminderOfInvitationId))throw Error("Invalid reminder original");
 const auth=await deps.authorize("ISSUE_LINK");if(!auth||auth.tenantId!==command.tenantId)throw Error("Campaign access denied");
 const origin=canonicalOrigin(command.origin),secret=deps.encryptionKey(deps.encryptionKeyId);if(!secret)throw Error("Delivery encryption unavailable");
 const responder=await db.person.findFirst({where:{tenantId:command.tenantId,id:command.responderPersonId,isActive:true},select:{email:true}});
 const checked=await currentConsentDeliveryRoute(db,command.tenantId,command,responder?.email,clock(deps));
 const email=checked.email;if(!email)throw Error("Recipient unavailable");
 if(preparation&&email!==preparation.expectedEmail)throw Error("Reviewed recipient changed");
 const guardian=command.subjectPersonId!==command.responderPersonId?await db.guardianRelationship.findFirst({where:{tenantId:command.tenantId,childPersonId:command.subjectPersonId,guardianPersonId:command.responderPersonId,childPerson:{tenantId:command.tenantId,isActive:true},guardianPerson:{tenantId:command.tenantId,isActive:true}},select:{id:true,notes:true}}):null;
 if(command.subjectPersonId!==command.responderPersonId&&!guardian)throw Error("Recipient association unavailable");
 if(isCsvRouteMarker(guardian?.notes))await assertCurrentCsvGuardianBinding(db,command.tenantId,command.subjectPersonId,command.responderPersonId,guardian.notes,clock(deps));
 const guardianBinding=guardian&&isCsvRouteMarker(guardian.notes)?guardian.notes:null;
 const dedupeKey=consentInvitationDeliveryFingerprint({...command,origin},email);
 const prior=await db.consentInvitationDelivery.findUnique({where:{tenantId_dedupeKey:{tenantId:command.tenantId,dedupeKey}},select:{id:true,state:true}});if(prior)return {deliveryId:prior.id,state:prior.state,replayed:true};
 const deliveryId=randomUUID();
 try{
 await issueConsentInvitation({tenantId:command.tenantId,subjectPersonId:command.subjectPersonId,responderPersonId:command.responderPersonId,templateVersionId:command.templateVersionId,wordingHash:command.wordingHash,lifetimeSeconds:604800},{...deps,transaction:preparation?.tx,afterIssue:async(tx,issued)=>{
  if(command.reminderOfInvitationId){
   await tx.$queryRaw`SELECT "id" FROM "PersonConsentInvitationLink" WHERE "tenantId"=${command.tenantId} AND "id"=${command.reminderOfInvitationId} FOR UPDATE`;
   const original=await requireConsentReminder(command.tenantId,command.reminderOfInvitationId,deps.reminderPolicy,tx,clock(deps),undefined,command.campaignKey);
   if(original.subjectPersonId!==command.subjectPersonId||original.responderPersonId!==command.responderPersonId||original.templateVersionId!==command.templateVersionId||original.wordingHash!==command.wordingHash)throw Error("Reminder binding changed");
  }
  if(await hasUnresolvedConsentAuthorityReview(tx,command.tenantId,command.subjectPersonId))throw Error("Authority review unresolved");
  if(isCsvRouteMarker(guardian?.notes)){
   const fresh=await tx.guardianRelationship.findFirst({where:{tenantId:command.tenantId,childPersonId:command.subjectPersonId,guardianPersonId:command.responderPersonId},select:{notes:true}});
   if(fresh?.notes!==guardian.notes)throw Error("CSV recipient association changed");
   await assertCurrentCsvGuardianBinding(tx,command.tenantId,command.subjectPersonId,command.responderPersonId,guardian.notes,clock(deps));
  }
  const policy=await tx.personConsentTemplateVersion.findFirst({where:{tenantId:command.tenantId,id:command.templateVersionId,wordingHash:command.wordingHash,status:"APPROVED"},select:{wordingJson:true}});
  if(!policy||readConsentTemplateWording(policy.wordingJson).choiceMode!=="CLUB_MEDIA")throw Error("Campaign policy unavailable");
  const current=await tx.person.findFirst({where:{tenantId:command.tenantId,id:command.responderPersonId,isActive:true},select:{email:true,firstName:true}});
  const freshRoute=await currentConsentDeliveryRoute(tx,command.tenantId,command,current?.email,clock(deps));
  if(freshRoute.email!==email||freshRoute.binding!==checked.binding)throw Error("Recipient changed");
  const url=origin+"/public/consent/"+encodeURIComponent(command.tenantId)+"#token="+issued.token;
  const custom=readConsentTemplateWording(policy.wordingJson).invitation;
  const member=deps.brand?await tx.person.findFirst({where:{tenantId:command.tenantId,id:command.subjectPersonId,isActive:true},select:{firstName:true}}):null;
  const rendered=custom?invitationCopy({...custom,body:audienceIntro(custom.body,current?.firstName??"",command.subjectPersonId===command.responderPersonId)},url,issued.expiresAt.toISOString(),!!command.reminderOfInvitationId):null;
  const rawText=rendered?.text??((command.reminderOfInvitationId?"Erinnerung an Ihre noch offene Medienfreigabe.\n\n":"")+"Guten Tag\n\nBitte entscheiden Sie, ob der Verein Bilder und Videos für seine eigene Vereinskommunikation verwenden darf. Sie benötigen kein SCE-Konto. Nach der E-Mail-Bestätigung können Sie Ihre Berechtigung erklären und Ja oder Nein wählen.\n\n"+url+"\n\nDer persönliche Link ist bis "+issued.expiresAt.toISOString()+" (UTC) gültig. Leiten Sie ihn nicht weiter. Die Entscheidung ist freiwillig und widerrufbar.\n\nIhr Verein");
  const text=rawText.replace(issued.expiresAt.toISOString()+" (UTC)",swissExpiry(issued.expiresAt));
  const envelope=encryptInvitationMail({tenantId:command.tenantId,deliveryId,invitationId:issued.invitationId,expiresAt:issued.expiresAt.toISOString()},{from:command.from,to:email,subject:rendered?.subject??(command.reminderOfInvitationId?"Erinnerung – Medienfreigabe für Bilder und Videos":"Bitte um Medienfreigabe – Bilder und Videos"),text,html:deps.brand?dispatchMail(deps.brand.name,deps.brand.logoUrl,origin,text,url,member?.firstName):"<p>"+escape(text).replaceAll("\n","<br>")+"</p>"},secret,deps.encryptionKeyId);
  await tx.consentInvitationDelivery.create({data:{id:deliveryId,tenantId:command.tenantId,invitationId:issued.invitationId,campaignKey:command.campaignKey,reminderOfInvitationId:command.reminderOfInvitationId??null,dedupeKey,createdByPersonId:issued.actorPersonId,preparationFingerprint:preparation?.fingerprint,preparationSize:preparation?.size,envelopeJson:JSON.parse(JSON.stringify({...envelope,...(checked.binding?{csvSelfRoute:checked.binding}:{}),...(guardianBinding?{csvGuardianRoute:guardianBinding}:{})})) as Prisma.InputJsonValue,expiresAt:issued.expiresAt},select:{id:true}});
 }});
 }catch(error){
  // The enclosing campaign transaction is still open and may be aborted.
  // Only standalone issuance has completed its transaction before this catch.
  if(!preparation&&error&&typeof error==="object"&&"code" in error&&error.code==="P2002"){const duplicate=await db.consentInvitationDelivery.findUnique({where:{tenantId_dedupeKey:{tenantId:command.tenantId,dedupeKey}},select:{id:true,state:true}});if(duplicate)return {deliveryId:duplicate.id,state:duplicate.state,replayed:true};}
  throw error;
 }
 return {deliveryId,state:"PREPARED",replayed:false};
}
// Decisions are scoped to the subject and exact approved wording, not the destination mailbox.
type MediaResponseScope={tenantId:string;subjectPersonId:string;templateVersionId:string;wordingHash:string};
async function hasCurrentMediaResponse(db:Pick<Prisma.TransactionClient,"personConsentDecision">,scope:MediaResponseScope){
 return !!await db.personConsentDecision.findFirst({
  where:{tenantId:scope.tenantId,personId:scope.subjectPersonId,templateVersionId:scope.templateVersionId,
   wordingHash:scope.wordingHash,category:{in:[...CLUB_IMAGE_CATEGORIES]}},select:{id:true},
 });
}
/** Sends only explicitly selected queue items. No automatic timer or public endpoint invokes this service. */
export async function sendConsentInvitationDelivery(tenantId:string,deliveryId:string,deps:ConsentOutboxDependencies){
 if(!id(tenantId)||!id(deliveryId)||deps.deliveryEnabled!==true)throw Error("Invitation delivery disabled");
 const auth=await deps.authorize("ISSUE_LINK");if(!auth||auth.tenantId!==tenantId)throw Error("Delivery access denied");
 const claim=await deps.db.$transaction(async tx=>{
  await tx.$queryRaw`SELECT "id" FROM "ConsentInvitationDelivery" WHERE "tenantId"=${tenantId} AND "id"=${deliveryId} FOR UPDATE`;
  const row=await tx.consentInvitationDelivery.findFirst({where:{id:deliveryId,tenantId}});if(!row)throw Error("Delivery unavailable");
  const now=clock(deps);
  if(row.state==="SENT")return {kind:"SENT" as const};
  if(["CANCELLED","EXPIRED","HELD"].includes(row.state))return {kind:"HELD" as const};
  if(!["PREPARED","UNCERTAIN","SENDING"].includes(row.state))throw Error("Unknown delivery state");
  if(row.state==="SENDING"&&row.leaseUntil&&row.leaseUntil>now)return {kind:"BUSY" as const};
  if(row.expiresAt<=now){await tx.consentInvitationDelivery.update({where:{id:row.id},data:{state:"EXPIRED",envelopeJson:{},leaseToken:null,leaseUntil:null}});return {kind:"HELD" as const};}
  if(row.attempts>=3||row.firstAttemptAt&&now.getTime()-row.firstAttemptAt.getTime()>=20*3600000){await tx.consentInvitationDelivery.update({where:{id:row.id},data:{state:"HELD",leaseToken:null,leaseUntil:null}});return {kind:"HELD" as const};}
  if(!row.campaignKey)throw Error("Campaign preparation unavailable");
  const campaignRows=await tx.consentInvitationDelivery.findMany({where:{tenantId,campaignKey:row.campaignKey},take:26,select:{dedupeKey:true,preparationFingerprint:true,preparationSize:true}});
  assertCompleteConsentCampaign(tenantId,row.campaignKey,campaignRows);
  if(!deps.reviewFingerprint||row.reviewFingerprint!==deps.reviewFingerprint||!row.reviewedAt||!row.reviewedByPersonId||row.reviewedAt>now||now.getTime()-row.reviewedAt.getTime()>1800000)throw Error("Fresh campaign review required");
  const approval=await tx.consentCampaignAuditEvent.findFirst({where:{tenantId,campaignKey:row.campaignKey,kind:"APPROVED",queueFingerprint:row.reviewFingerprint,actorPersonId:row.reviewedByPersonId,createdAt:row.reviewedAt,validUntil:{gt:now},deliveryIdsJson:{array_contains:[row.id]}},select:{id:true}});
  if(!approval)throw Error("Campaign approval audit unavailable");
  const link=await tx.personConsentInvitationLink.findFirst({where:{id:row.invitationId,tenantId,revokedAt:null,expiresAt:{gt:now},subject:{tenantId,isActive:true},responder:{tenantId,isActive:true},template:{status:"APPROVED"}},select:{templateVersionId:true,wordingHash:true,responderPersonId:true,subjectPersonId:true,responder:{select:{email:true}}}});
  if(!link)throw Error("Invitation no longer deliverable");
  const address=await currentConsentDeliveryRoute(tx,tenantId,link,link.responder.email,now);
  if(!address.email)throw Error("Self recipient review unavailable");
  if(await hasUnresolvedConsentAuthorityReview(tx,tenantId,link.subjectPersonId)){
   await tx.consentInvitationDelivery.update({where:{id:row.id},data:{state:"HELD",leaseToken:null,leaseUntil:null}});
   return {kind:"HELD" as const};
  }
  const guardianBinding=csvGuardianDeliveryBinding(row.envelopeJson);
  if(link.subjectPersonId!==link.responderPersonId){
   const relationship=await tx.guardianRelationship.findFirst({where:{tenantId,childPersonId:link.subjectPersonId,guardianPersonId:link.responderPersonId},select:{id:true,notes:true}});
   if(!relationship||guardianBinding&&relationship.notes!==guardianBinding)throw Error("Recipient association changed");
   await assertCurrentCsvGuardianBinding(tx,tenantId,link.subjectPersonId,link.responderPersonId,relationship.notes,now);
  }
  const responseScope={tenantId,subjectPersonId:link.subjectPersonId,templateVersionId:link.templateVersionId,wordingHash:link.wordingHash};
  if(!row.reminderOfInvitationId&&await hasCurrentMediaResponse(tx,responseScope)){
   await tx.consentInvitationDelivery.update({where:{id:row.id},data:{state:"HELD",leaseToken:null,leaseUntil:null}});
   return {kind:"HELD" as const};
  }
  const envelope=row.envelopeJson as unknown as InvitationEnvelope,secret=deps.encryptionKey(envelope?.keyId);if(!secret)throw Error("Delivery key unavailable");
  const message=decryptInvitationMail({tenantId,deliveryId,invitationId:row.invitationId,expiresAt:row.expiresAt.toISOString()},envelope,secret,envelope.keyId);
  const sentRecipientEnvelope=encryptSentRecipient({tenantId,deliveryId,invitationId:row.invitationId},message.to,secret,envelope.keyId);
  const csvBinding=csvSelfDeliveryBinding(row.envelopeJson);
  if(address.email!==message.to||csvBinding&&csvBinding!==address.binding)throw Error("Recipient changed");
  if(row.reminderOfInvitationId){
   if(!deps.reminderDeliveryEnabled)throw Error("Reminder delivery disabled");
   await tx.$queryRaw`SELECT "id" FROM "PersonConsentInvitationLink" WHERE "tenantId"=${tenantId} AND "id"=${row.reminderOfInvitationId} FOR UPDATE`;
   const original=await requireConsentReminder(tenantId,row.reminderOfInvitationId,deps.reminderPolicy,tx,now,row.id,row.campaignKey);
   if(original.subjectPersonId!==link.subjectPersonId||original.responderPersonId!==link.responderPersonId||original.templateVersionId!==link.templateVersionId||original.wordingHash!==link.wordingHash)throw Error("Reminder binding changed");
  }
  const leaseToken=randomUUID(),leaseUntil=new Date(now.getTime()+120000),firstAttemptAt=row.firstAttemptAt??now;
  await tx.consentInvitationDelivery.update({where:{id:row.id},data:{state:"SENDING",lastAttemptByPersonId:auth.actorPersonId,attempts:{increment:1},leaseToken,leaseUntil,firstAttemptAt}});
  return {kind:"CLAIMED" as const,message,sentRecipientEnvelope,csvBinding,guardianBinding,leaseToken,leaseUntil,claimedAt:now,invitationId:row.invitationId,firstAttemptAt,expiresAt:row.expiresAt,reminderOfInvitationId:row.reminderOfInvitationId,previousState:row.state==="SENDING"?"UNCERTAIN":row.state,previousAttempts:row.attempts,previousFirstAttemptAt:row.firstAttemptAt,reviewedAt:row.reviewedAt,responseScope,responderPersonId:link.responderPersonId,campaignKey:row.campaignKey,reviewFingerprint:row.reviewFingerprint,reviewedByPersonId:row.reviewedByPersonId,approvalId:approval.id};
 },{isolationLevel:"Serializable"});
 if(claim.kind!=="CLAIMED")return {state:claim.kind};
 let releaseBeforeHandoff:(held:boolean)=>Promise<{state:string}>;
 if(claim.reminderOfInvitationId){
  let proof:ConsentDeliveryCheck;
  try{proof=deps.checkReminderDelivery?await deps.checkReminderDelivery({tenantId,originalInvitationId:claim.reminderOfInvitationId,recipient:claim.message.to}):{status:"UNKNOWN",reason:"PROVIDER_UNAVAILABLE"};}catch{proof={status:"UNKNOWN",reason:"PROVIDER_UNAVAILABLE"};}
  if(!["ALLOWED","BLOCKED","UNKNOWN"].includes(proof?.status)||typeof proof.reason!=="string"||!/^[A-Z_]{1,64}$/.test(proof.reason)||
   (proof.status==="ALLOWED"&&proof.reason!=="PROVIDER_CONFIRMED"))proof={status:"UNKNOWN",reason:"PROVIDER_UNAVAILABLE"};
  const ownership={id:deliveryId,tenantId,state:"SENDING" as const,leaseToken:claim.leaseToken};
  // Provider evidence is not approval. Rebind the exact reviewed queue and
  // original invitation after that asynchronous lookup, as for initial delivery.
  const reviewedOwnership={...ownership,invitationId:claim.invitationId,campaignKey:claim.campaignKey,
   reviewFingerprint:claim.reviewFingerprint,reviewedByPersonId:claim.reviewedByPersonId,
   reviewedAt:claim.reviewedAt,expiresAt:claim.expiresAt,leaseUntil:claim.leaseUntil,
   reminderOfInvitationId:claim.reminderOfInvitationId};
  const clearedProviderMetadata={providerCheckState:null,providerCheckReason:null,providerCheckedAt:null};
  let providerMetadata:{providerCheckState:ConsentDeliveryCheck["status"]|null;providerCheckReason:string|null;providerCheckedAt:Date|null}=clearedProviderMetadata;
  const releaseReminder=async(held:boolean,recordProof=true)=>{
   let retried=false;
   const save=async(hold:boolean,persistProof:boolean)=>{
    const restore=()=>deps.db.consentInvitationDelivery.updateMany({
     where:persistProof?reviewedOwnership:ownership,
     data:{...(persistProof?providerMetadata:clearedProviderMetadata),state:hold?"HELD":claim.previousState,
      attempts:claim.previousAttempts,firstAttemptAt:claim.previousFirstAttemptAt,leaseToken:null,leaseUntil:null},
    });
    // Retry only confirmed lease-cleanup rollback, at most once in this release.
    return restore().catch(error=>{
     if(retried||!isConsentSerializationFailure(error))throw error;
     retried=true;return restore();
    });
   };
   const saved=await save(held,recordProof);
   if(saved.count===1)return {state:held?"HELD":"WAITING"};
   if(!recordProof)return {state:"BUSY"};
   // If the binding changed but this lease is still ours, hold and discard
   // evidence for the old binding. Never overwrite a successor's lease.
   const discarded=await save(true,false);
   return {state:discarded.count===1?"HELD":"BUSY"};
  };
  releaseBeforeHandoff=releaseReminder;
  // Even a failed clock after the asynchronous provider lookup is pre-handoff.
  // Restore the prior attempt ledger and discard untimeable/stale evidence.
  // A suppression still holds; a changed review or successor uses the same CAS.
  let checkedAt:Date;
  try{checkedAt=clock(deps);}catch{return releaseReminder(proof.status==="BLOCKED");}
  if(checkedAt<claim.claimedAt)return releaseReminder(proof.status==="BLOCKED");
  providerMetadata={providerCheckState:proof.status,providerCheckReason:proof.reason,providerCheckedAt:checkedAt};
  if(proof.status!=="ALLOWED")return releaseReminder(proof.status==="BLOCKED");
  try{
   const fresh=await deps.authorize("ISSUE_LINK");
   if(!fresh||fresh.tenantId!==tenantId||fresh.actorPersonId!==auth.actorPersonId)throw Error("Reminder authorization changed");
   await deps.db.$transaction(async tx=>{
    const now=clock(deps);
    const owned=await tx.consentInvitationDelivery.findFirst({where:reviewedOwnership,select:{id:true}});
    if(!owned)throw Error("Reminder review binding changed");
    const approval=await tx.consentCampaignAuditEvent.findFirst({where:{id:claim.approvalId,tenantId,
     campaignKey:claim.campaignKey,kind:"APPROVED",queueFingerprint:claim.reviewFingerprint,
     actorPersonId:claim.reviewedByPersonId,createdAt:claim.reviewedAt,validUntil:{gt:now},
     deliveryIdsJson:{array_contains:[deliveryId]}},select:{id:true}});
    if(!approval)throw Error("Reminder approval audit unavailable");
    const original=await requireConsentReminder(tenantId,claim.reminderOfInvitationId!,deps.reminderPolicy,tx,now,deliveryId,claim.campaignKey);
    if(original.subjectPersonId!==claim.responseScope.subjectPersonId||original.responderPersonId!==claim.responderPersonId||
     original.templateVersionId!==claim.responseScope.templateVersionId||original.wordingHash!==claim.responseScope.wordingHash)throw Error("Reminder binding changed");
    // The renewed link and recipient can change independently during a provider lookup.
    const renewed=await tx.personConsentInvitationLink.findFirst({
     where:{tenantId,id:claim.invitationId,revokedAt:null,expiresAt:{gt:now},template:{status:"APPROVED"},
      subjectPersonId:original.subjectPersonId,responderPersonId:original.responderPersonId,
      templateVersionId:original.templateVersionId,wordingHash:original.wordingHash},
     select:{responder:{select:{email:true}}},
    });
    if(!renewed)throw Error("Reminder recipient changed");
    const address=await currentConsentDeliveryRoute(tx,tenantId,original,renewed.responder.email,now);
    if(address.email!==claim.message.to||claim.csvBinding&&address.binding!==claim.csvBinding)throw Error("Reminder recipient changed");
    if(original.subjectPersonId!==original.responderPersonId){
     const relationship=await tx.guardianRelationship.findFirst({where:{tenantId,childPersonId:original.subjectPersonId,guardianPersonId:original.responderPersonId},select:{id:true,notes:true}});
     if(!relationship||claim.guardianBinding&&relationship.notes!==claim.guardianBinding)throw Error("Reminder recipient association changed");
     await assertCurrentCsvGuardianBinding(tx,tenantId,original.subjectPersonId,original.responderPersonId,relationship.notes,now);
    }
   },{isolationLevel:"Serializable"});
  }catch(error){
   // A rolled-back eligibility read can be retried by staff. No provider handoff occurred.
   const retryable=isConsentSerializationFailure(error);
   return releaseReminder(!retryable,retryable);
  }
  // Check ownership after all asynchronous eligibility checks, immediately before handoff.
  try{
   const recorded=await deps.db.consentInvitationDelivery.updateMany({where:reviewedOwnership,data:providerMetadata});
   if(recorded.count!==1)return releaseReminder(true,false);
  }catch(error){
   if(!isConsentSerializationFailure(error))throw error;
   return releaseReminder(false);
  }
 }else{
  const ownership={id:deliveryId,tenantId,state:"SENDING" as const,leaseToken:claim.leaseToken};
  const releaseOriginal=async(held:boolean)=>{
   const restore=()=>deps.db.consentInvitationDelivery.updateMany({where:ownership,data:{
    state:held?"HELD":claim.previousState,attempts:claim.previousAttempts,firstAttemptAt:claim.previousFirstAttemptAt,
    leaseToken:null,leaseUntil:null},
   });
   const saved=await restore().catch(error=>{
    if(!isConsentSerializationFailure(error))throw error;
    return restore();
   });
   return {state:saved.count!==1?"BUSY":held?"HELD":"WAITING"};
  };
  releaseBeforeHandoff=releaseOriginal;
  let eligible:boolean;
  try{
   const fresh=await deps.authorize("ISSUE_LINK");
   if(!fresh||fresh.tenantId!==tenantId||fresh.actorPersonId!==auth.actorPersonId)return releaseOriginal(true);
   eligible=await deps.db.$transaction(async tx=>{
    const now=clock(deps);
    const row=await tx.consentInvitationDelivery.findFirst({where:ownership,select:{invitationId:true,campaignKey:true,reviewFingerprint:true,reviewedByPersonId:true,reviewedAt:true,expiresAt:true,leaseUntil:true,reminderOfInvitationId:true}});
    if(!row||row.invitationId!==claim.invitationId||row.campaignKey!==claim.campaignKey||
     row.reviewFingerprint!==claim.reviewFingerprint||row.reviewedByPersonId!==claim.reviewedByPersonId||
     !row.reviewedAt||+row.reviewedAt!==+claim.reviewedAt||+row.expiresAt!==+claim.expiresAt||!row.leaseUntil||+row.leaseUntil!==+claim.leaseUntil||row.reminderOfInvitationId)return false;
    const approval=await tx.consentCampaignAuditEvent.findFirst({where:{id:claim.approvalId,tenantId,campaignKey:claim.campaignKey,kind:"APPROVED",queueFingerprint:claim.reviewFingerprint,actorPersonId:claim.reviewedByPersonId,createdAt:claim.reviewedAt,validUntil:{gt:now},deliveryIdsJson:{array_contains:[deliveryId]}},select:{id:true}});
    if(!approval)return false;
    const link=await tx.personConsentInvitationLink.findFirst({where:{id:claim.invitationId,tenantId,revokedAt:null,expiresAt:{gt:now},
     subject:{tenantId,isActive:true},responder:{tenantId,isActive:true},template:{status:"APPROVED"},
     subjectPersonId:claim.responseScope.subjectPersonId,responderPersonId:claim.responderPersonId,
     templateVersionId:claim.responseScope.templateVersionId,wordingHash:claim.responseScope.wordingHash},
     select:{subjectPersonId:true,responderPersonId:true,templateVersionId:true,wordingHash:true,responder:{select:{email:true}}}});
    if(!link||link.subjectPersonId!==claim.responseScope.subjectPersonId||link.responderPersonId!==claim.responderPersonId||
     link.templateVersionId!==claim.responseScope.templateVersionId||link.wordingHash!==claim.responseScope.wordingHash)return false;
    const address=await currentConsentDeliveryRoute(tx,tenantId,link,link.responder.email,now);
    if(address.email!==claim.message.to||claim.csvBinding&&address.binding!==claim.csvBinding)return false;
    if(await hasUnresolvedConsentAuthorityReview(tx,tenantId,link.subjectPersonId))return false;
    if(link.subjectPersonId!==link.responderPersonId){
     const relationship=await tx.guardianRelationship.findFirst({where:{tenantId,childPersonId:link.subjectPersonId,guardianPersonId:link.responderPersonId},select:{id:true,notes:true}});
     if(!relationship||claim.guardianBinding&&relationship.notes!==claim.guardianBinding)return false;
     await assertCurrentCsvGuardianBinding(tx,tenantId,link.subjectPersonId,link.responderPersonId,relationship.notes,now);
    }
    return !await hasCurrentMediaResponse(tx,claim.responseScope);
   },{isolationLevel:"Serializable"});
  }catch{
   // Fail closed on an unavailable read. A later explicit staff retry must recheck.
   return releaseOriginal(false);
  }
  if(!eligible)return releaseOriginal(true);
  // Compare-and-set outside the eligibility snapshot: preserve exact reviewed queue binding
  // and lease ownership even if another worker or approval changed it during the read.
  try{
   const owned=await deps.db.consentInvitationDelivery.updateMany({where:{...ownership,invitationId:claim.invitationId,
    campaignKey:claim.campaignKey,reviewFingerprint:claim.reviewFingerprint,reviewedByPersonId:claim.reviewedByPersonId,
    reviewedAt:claim.reviewedAt,expiresAt:claim.expiresAt,leaseUntil:claim.leaseUntil,reminderOfInvitationId:null},data:{leaseToken:claim.leaseToken}});
   if(owned.count!==1)return releaseOriginal(true);
  }catch(error){
   if(!isConsentSerializationFailure(error))throw error;
   return releaseOriginal(false);
  }
 }
 // After the final ownership write, sample all deadlines together, without an
 // asynchronous gap before the provider call. An unsent deadline/clock failure
 // must release the claim, not be mislabeled as an uncertain provider attempt.
 let handoff:Date;
 try{handoff=clock(deps);}catch{return releaseBeforeHandoff(false);}
 if(handoff<claim.claimedAt||handoff<claim.firstAttemptAt||handoff<claim.reviewedAt)return releaseBeforeHandoff(false);
 if(handoff>=claim.expiresAt||handoff.getTime()-claim.firstAttemptAt.getTime()>=20*3600000||
  handoff.getTime()-claim.reviewedAt.getTime()>=1800000)return releaseBeforeHandoff(true);
 if(handoff>=claim.leaseUntil)return releaseBeforeHandoff(false);
 try{
  const result=await deps.deliver({...claim.message,...(deps.brand?{clubLabel:deps.brand.name}:{}),idempotencyKey:"sce-consent-invitation-"+deliveryId});
  if(!result.providerMessageId||result.providerMessageId.length>300)throw Error("Delivery confirmation unavailable");
  const saved=await deps.db.consentInvitationDelivery.updateMany({where:{id:deliveryId,tenantId,state:"SENDING",leaseToken:claim.leaseToken},data:{state:"SENT",sentAt:clock(deps),providerMessageId:result.providerMessageId,sentRecipientEnvelope:claim.sentRecipientEnvelope,envelopeJson:claim.csvBinding?{csvSelfRoute:claim.csvBinding}:claim.guardianBinding?{csvGuardianRoute:claim.guardianBinding}:{},leaseToken:null,leaseUntil:null}});
  return {state:saved.count===1?"SENT":"UNCERTAIN"};
 }catch{
  await deps.db.consentInvitationDelivery.updateMany({where:{id:deliveryId,tenantId,state:"SENDING",leaseToken:claim.leaseToken},data:{state:"UNCERTAIN",leaseToken:null,leaseUntil:null}});
  return {state:"UNCERTAIN"};
 }
}
