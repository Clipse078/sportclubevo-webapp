import "server-only";
import type { Prisma } from "@prisma/client";
import { recordInboundAttachmentId } from "./record-inbound-identity";
import { matchesRecordUploadScope } from "./record-upload-scope";
import { isResendAttachmentProviderId } from "./providers/resend/attachment-cdn-scope";
import { MAX_RECORD_DELIVERY_RECIPIENTS, isRecordDeliveryAttemptId } from "./record-delivery-plan";
import { isNativeReplySourceId } from "./record-reply-source";

// Record files have their own receipt and privately bound audience. Legacy
// composers and retry paths must never inherit that clearance. This is an
// exclusion predicate only. A marker cannot authorize any user or delivery.
export function isRecordFile(metadata: unknown) {
  return !!metadata && typeof metadata === "object" && (
    "recordUploadV1" in metadata ||
    ("inboundMessageId" in metadata && typeof metadata.inboundMessageId === "string" &&
      metadata.inboundMessageId.startsWith("record-inbound-"))
  );
}

function hasRecordFileParents(metadata: unknown, links: readonly {messageId: string}[]) {
  if (!links.length || links.length > MAX_RECORD_DELIVERY_RECIPIENTS || !metadata || typeof metadata !== "object") return false;
  if ("recordUploadV1" in metadata) {
    if ("inboundMessageId" in metadata || typeof metadata.recordUploadV1 !== "string" ||
        !/^[a-f0-9]{64}$/.test(metadata.recordUploadV1)) return false;
    const first = links[0]!.messageId.slice(0,-2);
    return links.every(link => isRecordDeliveryAttemptId(link.messageId) && link.messageId.slice(0,-2) === first);
  }
  return "inboundMessageId" in metadata && isNativeReplySourceId(metadata.inboundMessageId) &&
    links.length === 1 && links[0]!.messageId === metadata.inboundMessageId;
}

type BoundFile = {
  id:string; tenantId:string; createdByUserId:string|null; sourceType:string;
  sanitizedFilename:string; contentType:string; sizeBytes:number; checksumSha256:string;
  ingestionMetadata:unknown; messageLinks:readonly {messageId:string}[];
};

/** Rebuild the audience or inbound file identity from persisted parents.
 * Never accept IDs from a download request as proof of a message link.
 * Also require the existing per-record read and scan gates at the caller. */
export async function visibleSponsorFileParent(
  db: Pick<Prisma.TransactionClient,"communicationMessage">, file:BoundFile, actorUserId:string,
): Promise<string|null> {
  const {tenantId, ingestionMetadata:meta, messageLinks:links} = file;
  if (!hasRecordFileParents(meta,links) || !meta || typeof meta!=="object") return null;
  const ids=links.map(link=>link.messageId);
  const parents=await db.communicationMessage.findMany({
    where:{tenantId,id:{in:ids},provider:"resend",channel:"EMAIL",
      thread:{tenantId,targetType:"SPONSOR_ORGANISATION",tenant:{status:"ACTIVE"}}},
    take:MAX_RECORD_DELIVERY_RECIPIENTS + 1,
    select:{id:true,threadId:true,createdByUserId:true,direction:true,status:true,
      providerMessageId:true,toAddresses:true,thread:{select:{targetId:true}}},
  });
  const first=parents[0];
  if (!first || parents.length!==ids.length ||
      new Set(parents.map(p=>p.id)).size!==ids.length ||
      parents.some(p=>!ids.includes(p.id)||p.threadId!==first.threadId||p.thread.targetId!==first.thread.targetId)) return null;
  if ("recordUploadV1" in meta) {
    if (file.sourceType!=="UPLOAD" || !file.createdByUserId) return null;
    const addresses:string[]=[];
    for (const row of parents) {
      if (row.direction!=="OUTBOUND" || row.createdByUserId!==file.createdByUserId ||
          !Array.isArray(row.toAddresses) || row.toAddresses.length!==1 || typeof row.toAddresses[0]!=="string") return null;
      addresses.push(row.toAddresses[0]);
    }
    if (!matchesRecordUploadScope(meta,{
      tenantId,actorUserId:file.createdByUserId,targetType:"SPONSOR_ORGANISATION",targetId:first.thread.targetId,
    },addresses,file)) return null;
    // The original read policy permits only the author to see an unclaimed
    // draft. Pick one visible parent for the subsequent live policy check.
    return parents.find(row=>row.status!=="DRAFT" || row.createdByUserId===actorUserId)?.id ?? null;
  }
  return file.sourceType==="INBOUND" && file.createdByUserId===null &&
    first.direction==="INBOUND" && first.status==="RECEIVED" &&
    "provider" in meta && meta.provider==="resend" && "providerAttachmentId" in meta &&
    "providerMessageId" in meta && meta.providerMessageId===first.providerMessageId &&
    isResendAttachmentProviderId(meta.providerMessageId) && isResendAttachmentProviderId(meta.providerAttachmentId) &&
    recordInboundAttachmentId({tenantId,threadId:first.threadId,messageId:first.id},
      meta.providerMessageId,meta.providerAttachmentId)===file.id ? first.id : null;
}
