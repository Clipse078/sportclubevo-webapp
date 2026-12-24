import "server-only";
import { createHash } from "node:crypto";
import { prisma } from "@/lib/db/prisma";
import { MAX_COMMUNICATION_ATTACHMENTS_PER_MESSAGE } from "../attachment-constants";
import { recordBatchPrefix, MAX_RECORD_DELIVERY_RECIPIENTS } from "../record-delivery-plan";
import { summarizeRecordBatch } from "../record-delivery-batch";
import { isNativeReplySourceId } from "../record-reply-source";
import { hasSponsorRecordSendAuthority } from "./sponsor-record-delivery-guard";
import { lookupSponsorRecordDelivery } from "./sponsor-record-delivery-reservation";
import { resolveScope, type RenderIdentity } from "./sponsor-record-session";

const unavailable = {kind:"UNAVAILABLE"} as const;
const denied = {kind:"REJECTED",accessDenied:true} as const;
const fields = new Set(["draftId","statusReceipt","total","replyToMessageId"]);

/** A tab storage namespace, never an authority or a database identifier. */
export function sponsorRecoveryNamespace(expected: RenderIdentity, sponsorId: string) {
  return createHash("sha256").update(JSON.stringify([
    "sce-sponsor-status-v1",expected.tenantId,expected.actorUserId,sponsorId,
  ])).digest("hex");
}

/**
 * A separate server-only read path for an interrupted tab. No command,
 * provider, reserve, resend or content parameter. Reconstruct the input from
 * existing rows, then repeat the ordinary exact review and evidence lookup.
 * The first transaction alone cannot establish acceptance.
 */
export async function recoverSponsorRecordStatus(
  expected: RenderIdentity, sponsorId: string, raw: unknown, reviewKey: Uint8Array,
) {
  try {
    if (!raw || typeof raw!=="object" || Array.isArray(raw) ||
        Object.keys(raw).some(k=>!fields.has(k)) ||
        !(reviewKey instanceof Uint8Array) || reviewKey.length<32) return unavailable;
    const {draftId,statusReceipt,total,replyToMessageId} = raw as Record<string,unknown>;
    if (typeof draftId!=="string" || !/^[A-Za-z0-9_-]{16,128}$/.test(draftId) ||
        typeof statusReceipt!=="string" || !/^s1\.\d{13}\.[a-f0-9]{64}$/.test(statusReceipt) ||
        Number(statusReceipt.slice(3,16))<=Date.now() ||
        typeof total!=="number" || !Number.isSafeInteger(total) || total<1 || total>MAX_RECORD_DELIVERY_RECIPIENTS ||
        (replyToMessageId!==undefined && (total!==1 || !isNativeReplySourceId(replyToMessageId)))) return unavailable;
    const scope = await resolveScope(expected,sponsorId);
    if (!scope) return denied;
    const {tenantId,tenantKey,actorUserId,targetId} = scope;
    const targetType = "SPONSOR_ORGANISATION" as const;
    const prefix = recordBatchPrefix({...scope,targetType,idempotencyKey:draftId});
    const snapshot = await prisma.$transaction(async tx=>{
      if (!await hasSponsorRecordSendAuthority(tx,scope)) return denied;
      const active = await tx.sponsorOrganisation.findFirst({
        where:{id:targetId,tenantId,status:"ACTIVE"},select:{id:true},
      });
      if (active?.id!==targetId) return denied;
      const where = {
        tenantId,createdByUserId:actorUserId,direction:"OUTBOUND",channel:"EMAIL",provider:"resend",
        thread:{tenantId,targetType,targetId},
      } as const;
      const recipients = await tx.communicationMessage.findMany({
        where:{...where,id:{startsWith:prefix}},take:total+1,orderBy:{id:"asc"},
        select:{id:true,toAddresses:true},
      });
      if (recipients.length!==total) return unavailable;
      const selectedEmails: string[] = [];
      for (const [index,row] of recipients.entries()) {
        if (row.id!==prefix+String(index).padStart(2,"0") ||
            !Array.isArray(row.toAddresses) || row.toAddresses.length!==1 ||
            typeof row.toAddresses[0]!=="string") return unavailable;
        selectedEmails.push(row.toAddresses[0]);
      }
      // One copy of the text suffices for reconstruction. The original lookup
      // compares every recipient's immutable payload and current clean files.
      const first = await tx.communicationMessage.findFirst({
        where:{...where,id:prefix+"00"},
        select:{subject:true,bodyText:true,attachmentLinks:{
          orderBy:{sortOrder:"asc"},take:MAX_COMMUNICATION_ATTACHMENTS_PER_MESSAGE+1,select:{attachmentId:true},
        }},
      });
      if (!first?.subject || !first.bodyText) return unavailable;
      return {kind:"SNAPSHOT" as const,request:{
        tenantId,tenantKey,actorUserId,sponsorOrganisationId:targetId,idempotencyKey:draftId,
        selectedEmails,subject:first.subject,bodyText:first.bodyText,
        attachmentIds:first.attachmentLinks.map(link=>link.attachmentId),
        ...(typeof replyToMessageId==="string"?{replyToMessageId}:{}),
      }};
    },{isolationLevel:"Serializable"});
    if (snapshot.kind!=="SNAPSHOT") return snapshot;
    const batch = await lookupSponsorRecordDelivery(snapshot.request,{key:reviewKey,token:statusReceipt});
    if (batch.kind!=="RESERVED" || batch.attempts.length!==total) return unavailable;
    return {kind:"STATUS_ONLY" as const,...summarizeRecordBatch(batch)};
  } catch {
    return unavailable;
  }
}
