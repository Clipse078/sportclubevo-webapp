import {requireCurrentConsentAccess} from "./write-service";
import {consentCampaignQueueFingerprint,validateConsentCampaignKey} from "./campaign-queue-review";
import type {PrismaClient} from "@prisma/client";
import {randomUUID} from "node:crypto";
import type {ConsentWriteDependencies} from "./write-service";
export async function cancelConsentInvitationCampaign(command:{tenantId:string;campaignKey:string;expectedFingerprint:string},deps:ConsentWriteDependencies&{db:PrismaClient;now:()=>Date}){
 validateConsentCampaignKey(command.campaignKey);
 if(!/^[a-f0-9]{64}$/.test(command.expectedFingerprint))throw Error("Invalid campaign fingerprint");
 const access=await deps.authorize("ISSUE_LINK");if(!access||access.tenantId!==command.tenantId)throw Error("Campaign cancellation denied");
 return deps.db.$transaction(async tx=>{
  await requireCurrentConsentAccess(deps,"ISSUE_LINK",tx,access);
  await tx.$queryRaw`SELECT "id" FROM "ConsentInvitationDelivery" WHERE "tenantId"=${command.tenantId} AND "campaignKey"=${command.campaignKey} ORDER BY "id" FOR UPDATE`;
  const rows=await tx.consentInvitationDelivery.findMany({where:{tenantId:command.tenantId,campaignKey:command.campaignKey},orderBy:{id:"asc"},take:26,select:{id:true,invitationId:true,dedupeKey:true,expiresAt:true,state:true,attempts:true}});
  if(consentCampaignQueueFingerprint(command.tenantId,command.campaignKey,rows)!==command.expectedFingerprint)throw Error("Campaign changed");
  // An uncertain provider response may already represent a delivered message.
  // Never label it cancelled or revoke its link as if no send had happened.
  if(rows.some(row=>row.state==="SENDING"||row.state==="UNCERTAIN"||row.attempts>0&&!["SENT","CANCELLED"].includes(row.state)))throw Error("Delivery status must be resolved first");
  const selected=rows.filter(row=>["PREPARED","HELD","EXPIRED"].includes(row.state)&&row.attempts===0);
  if(!selected.length)return {cancelled:0,replayed:true};
  const now=deps.now();if(!(now instanceof Date)||!Number.isFinite(now.getTime()))throw Error("Cancellation clock unavailable");
  await tx.consentCampaignAuditEvent.create({data:{id:randomUUID(),tenantId:command.tenantId,campaignKey:command.campaignKey,kind:"CANCELLED",requestKey:"cancel:"+command.expectedFingerprint,queueFingerprint:command.expectedFingerprint,actorPersonId:access.actorPersonId,deliveryIdsJson:selected.map(row=>row.id).sort(),deliveryCount:selected.length,createdAt:now}});
  await tx.personConsentInvitationLink.updateMany({where:{tenantId:command.tenantId,id:{in:selected.map(row=>row.invitationId)},revokedAt:null},data:{revokedAt:now}});
  const saved=await tx.consentInvitationDelivery.updateMany({where:{tenantId:command.tenantId,id:{in:selected.map(row=>row.id)},attempts:0,state:{in:["PREPARED","HELD","EXPIRED"]}},data:{state:"CANCELLED",cancelledAt:now,cancelledByPersonId:access.actorPersonId,envelopeJson:{},reviewFingerprint:null,reviewedAt:null,reviewedByPersonId:null,leaseToken:null,leaseUntil:null}});
  if(saved.count!==selected.length)throw Error("Campaign cancellation changed");
  return {cancelled:selected.length,replayed:false};
 },{isolationLevel:"Serializable",maxWait:5000,timeout:15000});
}
