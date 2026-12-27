import {requireCurrentConsentAccess} from "./write-service";
import {randomUUID} from "node:crypto";
import type {PrismaClient} from "@prisma/client";
import type {ConsentWriteDependencies} from "./write-service";
import {loadConsentCampaignQueue,validateConsentCampaignKey} from "./campaign-queue-review";
import {selectCampaignApprovalItems} from "./campaign-queue-selection";

export async function approveConsentInvitationCampaign(command:{tenantId:string;campaignKey:string;expectedFingerprint:string;requestKey:string},config:Parameters<typeof loadConsentCampaignQueue>[2],deps:ConsentWriteDependencies&{db:PrismaClient;now:()=>Date}){
 validateConsentCampaignKey(command.campaignKey);validateConsentCampaignKey(command.requestKey);
 if(!/^[a-f0-9]{64}$/.test(command.expectedFingerprint))throw Error("Invalid campaign fingerprint");
 const actor=await deps.authorize("ISSUE_LINK");
 if(!actor||actor.tenantId!==command.tenantId)throw Error("Campaign approval denied");
 return deps.db.$transaction(async tx=>{
  await requireCurrentConsentAccess(deps,"ISSUE_LINK",tx,actor);
  await tx.$queryRaw`SELECT "id" FROM "ConsentInvitationDelivery" WHERE "tenantId"=${command.tenantId} AND "campaignKey"=${command.campaignKey} ORDER BY "id" FOR UPDATE`;
  const now=deps.now();
  if(!(now instanceof Date)||!Number.isFinite(now.getTime()))throw Error("Approval clock unavailable");
  const queue=await loadConsentCampaignQueue(command.tenantId,command.campaignKey,config,tx,now);
  if(queue.fingerprint!==command.expectedFingerprint)throw Error("Campaign review changed");
  const prior=await tx.consentCampaignAuditEvent.findUnique({where:{tenantId_campaignKey_requestKey:{tenantId:command.tenantId,campaignKey:command.campaignKey,requestKey:command.requestKey}}});
  if(prior){
   if(prior.kind!=="APPROVED"||prior.actorPersonId!==actor.actorPersonId||prior.queueFingerprint!==queue.fingerprint)throw Error("Approval request already bound");
   // Replaying a committed request must never extend its original approval.
   return {replayed:true,approvedUntil:prior.validUntil};
  }
  const selected=selectCampaignApprovalItems(queue.items);
  if(!selected)throw Error("Campaign not approvable");
  const validUntil=new Date(now.getTime()+1800000);
  await tx.consentCampaignAuditEvent.create({data:{id:randomUUID(),tenantId:command.tenantId,campaignKey:command.campaignKey,kind:"APPROVED",requestKey:command.requestKey,queueFingerprint:queue.fingerprint,actorPersonId:actor.actorPersonId,deliveryIdsJson:selected.map(item=>item.id).sort(),deliveryCount:selected.length,createdAt:now,validUntil}});
  const saved=await tx.consentInvitationDelivery.updateMany({where:{tenantId:command.tenantId,campaignKey:command.campaignKey,id:{in:selected.map(item=>item.id)}},data:{reviewFingerprint:queue.fingerprint,reviewedAt:now,reviewedByPersonId:actor.actorPersonId}});
  if(saved.count!==selected.length)throw Error("Campaign approval changed");
  return {replayed:false,approvedUntil:validUntil};
 },{isolationLevel:"Serializable",maxWait:5000,timeout:15000});
}
