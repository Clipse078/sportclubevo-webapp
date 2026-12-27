import {requireCurrentConsentAccess} from "./write-service";
import {initialMailStates} from "./initial-invitation-status";
import type {Prisma} from "@prisma/client";
import {setTimeout as delay} from "node:timers/promises";
import {isConsentSerializationFailure} from "./transaction-retry";
import {normalizedConsentEmail} from "./email-code-core";
import {consentSubjectMailboxKey} from "./recipient-preflight";
import {consentCampaignPreparationFingerprint,assertCompleteConsentCampaign} from "./campaign-preparation-binding";
import {validateConsentCampaignKey} from "./campaign-queue-review";
import {prepareConsentInvitationDelivery,consentInvitationDeliveryFingerprint,type Prepare,type ConsentOutboxDependencies} from "./invitation-outbox";

type Command=Prepare&{expectedEmail:string};
/** Internal, non-sending batch boundary. Every invitation and encrypted delivery commits together. */
export async function prepareConsentInvitationCampaign(commands:readonly Command[],deps:ConsentOutboxDependencies,firstOnly=false){
 if(commands.length<1||commands.length>25)throw Error("Campaign must contain one to 25 deliveries");
 const first=commands[0],campaignKey=validateConsentCampaignKey(first.campaignKey);
 if(commands.some(command=>command.tenantId!==first.tenantId||command.campaignKey!==campaignKey||command.templateVersionId!==first.templateVersionId||command.wordingHash!==first.wordingHash||command.origin!==first.origin||command.from!==first.from||!!command.reminderOfInvitationId!==!!first.reminderOfInvitationId))throw Error("Mixed campaign scope");
 const access=await deps.authorize("ISSUE_LINK");
 if(!access||access.tenantId!==first.tenantId)throw Error("Campaign preparation denied");
 const normalized=commands.map(command=>{
  const email=normalizedConsentEmail(command.expectedEmail);
  if(!email)throw Error("Reviewed recipient unavailable");
  return {...command,expectedEmail:email};
 });
 // A shared mailbox may represent different subjects, but competing responders
 // for the same subject/mailbox must be reviewed rather than prepared twice.
 if(new Set(normalized.map(command=>consentSubjectMailboxKey(command.subjectPersonId,command.expectedEmail))).size!==normalized.length)throw Error("Campaign duplicate subject mailbox requires review");
 const keys=normalized.map(command=>consentInvitationDeliveryFingerprint(command,command.expectedEmail));
 const fingerprint=consentCampaignPreparationFingerprint(first.tenantId,campaignKey,keys);
 const work=async(tx:Prisma.TransactionClient)=>{
  await requireCurrentConsentAccess(deps,"ISSUE_LINK",tx,access);
  // Serialize construction of this tenant/key, including the initially empty queue.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${JSON.stringify(["sce-consent-preparation",first.tenantId,campaignKey])},0))`;
  const existing=await tx.consentInvitationDelivery.findMany({where:{tenantId:first.tenantId,campaignKey},take:26,select:{id:true,dedupeKey:true,createdByPersonId:true,preparationFingerprint:true,preparationSize:true}});
  if(existing.length){
   if(assertCompleteConsentCampaign(first.tenantId,campaignKey,existing)!==fingerprint||existing.some(row=>row.createdByPersonId!==access.actorPersonId))throw Error("Campaign key already bound");
   return {campaignKey,prepared:existing.length,replayed:true};
  }
  if(firstOnly){
   const states=await initialMailStates(tx,first.tenantId,normalized.map(c=>c.subjectPersonId));
   if([...states.values()].some(value=>value!=="NEW"))throw Error("Invitation history changed");
  }
  // Recheck authorization for every issue; a changed actor rolls back the entire batch.
  const authorize:ConsentOutboxDependencies["authorize"]=async (operation,transaction)=>{
   const current=await deps.authorize(operation,transaction??tx);
   if(!current||current.tenantId!==access.tenantId||current.actorPersonId!==access.actorPersonId)throw Error("Campaign access changed");
   return current;
  };
  for(const command of normalized)await prepareConsentInvitationDelivery(command,{...deps,authorize},{tx,fingerprint,size:normalized.length,expectedEmail:command.expectedEmail});
  const saved=await tx.consentInvitationDelivery.findMany({where:{tenantId:first.tenantId,campaignKey},take:26,select:{dedupeKey:true,preparationFingerprint:true,preparationSize:true}});
  if(assertCompleteConsentCampaign(first.tenantId,campaignKey,saved)!==fingerprint)throw Error("Campaign preparation changed");
  return {campaignKey,prepared:saved.length,replayed:false};
 };
 // Only this unsent atomic preparation is replayable. A confirmed abort
 // must restart a fresh top-level transaction, never its failed snapshot.
 for(let attempt=0;;attempt++){
  if(attempt){
   const current=await deps.authorize("ISSUE_LINK");
   if(!current||current.tenantId!==access.tenantId||current.actorPersonId!==access.actorPersonId)throw Error("Campaign access changed");
  }
  try{return await deps.db.$transaction(work,{isolationLevel:"Serializable",maxWait:5000,timeout:30000});}
  catch(error){
   if(attempt>=2||!isConsentSerializationFailure(error))throw error;
   await delay(25*(attempt+1));
  }
 }
}
