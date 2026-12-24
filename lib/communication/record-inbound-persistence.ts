import "server-only";
import { prisma } from "@/lib/db/prisma";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import type { NormalizedInboundEmail } from "@/lib/communication/inbound-email-types";
import type { InboundEmailPersistResult } from "@/lib/communication/inbound-email-service";
import { resolveRecipientReplyThread } from "@/lib/communication/recipient-reply-capability";
import { isDirectRecordReply, normalizeRecipientReplyMailbox, parseRecipientReplyAddress } from "@/lib/communication/recipient-reply-address";
import { recordInboundIdentity } from "@/lib/communication/record-inbound-identity";

const unknown = {ok:true,kind:"UNKNOWN_TOKEN"} as const;
const conflict = {ok:true,kind:"IDEMPOTENCY_CONFLICT"} as const;

/** Called only after verified provider normalization. Resolve the parent,
 * persist the received message and write its sponsor audit atomically.
 * A concurrent unique violation permits one read-only lookup, never an
 * unscoped retry or a second insert. No external I/O in the transaction. */
export async function persistVerifiedRecordReply(email:NormalizedInboundEmail, expectedTenantId?:string): Promise<InboundEmailPersistResult> {
  const capability=parseRecipientReplyAddress(email.toAddresses);
  const from=email.fromAddress && normalizeRecipientReplyMailbox(email.fromAddress);
  const providerMessageId=email.providerMessageId.trim();
  const providerEventId=email.providerEventId?.trim();
  if (capability.kind!=="CAPABILITY" || email.recordReplyEvidence!=="RESEND_DMARC_BOUND" ||
      email.provider!=="resend" || !from || from!==email.fromAddress || !providerMessageId ||
      !providerEventId || !isDirectRecordReply(email)) return unknown;
  const address=capability.address;
  const persist=(lookupOnly:boolean)=>prisma.$transaction(async (tx): Promise<InboundEmailPersistResult>=>{
    const thread=await resolveRecipientReplyThread({address,fromAddress:from,provider:"resend"},tx);
    if(!thread || (expectedTenantId !== undefined && !expectedTenantId.split(",").includes(thread.tenantId)) || thread.targetType!=="SPONSOR_ORGANISATION")return unknown;
    const scope={tenantId:thread.tenantId,threadId:thread.id};
    const id=recordInboundIdentity(scope,address,from,providerMessageId);
    const existing=await tx.communicationMessage.findFirst({
      where:{provider:"resend",providerMessageId},
      select:{id:true,tenantId:true,threadId:true,direction:true,channel:true,status:true,fromAddress:true},
    });
    if(existing){
      if(existing.id!==id || existing.tenantId!==scope.tenantId || existing.threadId!==scope.threadId ||
         existing.direction!=="INBOUND" || existing.channel!=="EMAIL" ||
         existing.status!=="RECEIVED" || existing.fromAddress!==from)return conflict;
      return {ok:true,kind:"DUPLICATE",messageId:id,...scope};
    }
    if(lookupOnly)return conflict;
    await tx.communicationMessage.create({
      data:{...scope,id,direction:"INBOUND",channel:"EMAIL",status:"RECEIVED",createdByUserId:null,
        provider:"resend",providerMessageId,providerEventId,
        subject:email.subject?.trim() || null,bodyText:email.bodyText ?? null,bodyHtml:email.bodyHtml ?? null,
        fromAddress:from,toAddresses:[],receivedAt:email.receivedAt,
        messageIdHeader:email.messageIdHeader ?? null,inReplyTo:email.inReplyTo ?? null,
        references:email.references ?? undefined,attachments:email.attachments ?? undefined},
      select:{id:true},
    });
    await writeAuditRecord(tx,{tenantId:scope.tenantId,actorUserId:null,moduleKey:"sponsoring",
      entityType:"SponsorOrganisation",entityId:thread.targetId,action:"EMAIL_RECEIVED",
      afterJson:{threadId:scope.threadId,communicationEntityId:id,status:"RECEIVED"}});
    return {ok:true,kind:"PERSISTED",messageId:id,...scope};
  },{isolationLevel:"Serializable"});
  try {return await persist(false)}
  catch(error){
    if(error && typeof error==="object" && "code" in error && error.code==="P2002")return persist(true);
    throw error;
  }
}
