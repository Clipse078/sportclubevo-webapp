import "server-only";
import { matchesRecordParent, recordParentWhere, requireRecordReplySource } from "./record-reply-source";
import type { CommunicationAttachmentStorage } from "@/lib/communication/attachment-storage";
import { readVerifiedCommunicationAttachment } from "@/lib/communication/attachment-integrity";
import { inspectRecordAttachmentFanout } from "@/lib/communication/record-attachment-fanout";
import { boundDocumentWhere, documentStamp, matchesDocumentStamp, type RecordDocument } from "@/lib/communication/record-document-set";
import { MAX_COMMUNICATION_ATTACHMENTS_PER_MESSAGE } from "@/lib/communication/attachment-constants";
import type { CommunicationTargetType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { CommunicationServiceError } from "@/lib/communication/errors";
import { matchReservedRecordDelivery, RECORD_DELIVERY_ATTEMPT_TAG, type RecordDeliveryPlan } from "@/lib/communication/record-delivery-plan";
import { writeRecordDeliveryConfirmationAudit } from "@/lib/communication/record-delivery-audit";
import { parseRecipientReplyAddress } from "@/lib/communication/recipient-reply-address";

export type RecordDeliveryScope = {
  tenantId: string;
  targetType: CommunicationTargetType;
  targetId: string;
  actorUserId: string;
};

/** Trusted, server-only transport seam. Never expose this envelope or callback in a route. */
export type RecordDeliveryTransport = (message: {
  idempotencyKey: string;
  from: string;
  to: string;
  replyTo: string;
  replyParent?: string;
  subject: string;
  text: string;
  tags: readonly [{name: typeof RECORD_DELIVERY_ATTEMPT_TAG; value: string}];
}) => Promise<{ provider: "resend"; providerMessageId: string }>;

export type RecordDocumentPayload = {filename:string; contentType:string; content:Buffer};
export type RecordDocumentDelivery = {
  storage: CommunicationAttachmentStorage;
  sendWithDocuments: (message: Parameters<RecordDeliveryTransport>[0] & {
    attachments: readonly RecordDocumentPayload[];
  }) => ReturnType<RecordDeliveryTransport>;
};

type StatusResult = { kind: "STATUS_ONLY"; status: string };
type DispatchResult = StatusResult | { kind: "ACCEPTED"; status: "SENT" };

const statusOnly = (status: string): StatusResult => ({ kind: "STATUS_ONLY", status });

function recordScope(scope: RecordDeliveryScope): Prisma.CommunicationMessageWhereInput {
  return {
    tenantId: scope.tenantId, createdByUserId: scope.actorUserId,
    thread: { tenantId: scope.tenantId, targetType: scope.targetType, targetId: scope.targetId },
    direction: "OUTBOUND", channel: "EMAIL", provider: "resend",
  };
}

function isConcurrent(error: unknown) {
  return !!error && typeof error === "object" && "code" in error &&
    (error.code === "P2002" || error.code === "P2034");
}

/**
 * Shared immutable delivery primitive. The caller MUST perform fresh
 * record-specific authorization, recipient and sender review before invoking.
 * Neither this module nor the sponsor adapter is connected to an API or real
 * transport. No auto-resend, including on ambiguous transport/DB failures.
 *
 * The one successful DRAFT -> QUEUED transaction wins the right to call the
 * transport once, outside the transaction. A second claimant sees status only.
 * QUEUED means confirmation unknown, not failure and not permission to retry.
 */
export async function dispatchReviewedRecordDeliveryAttempt(input: {
  scope: RecordDeliveryScope;
  plan: RecordDeliveryPlan;
  attemptId: string;
  replyToMessageId?: string;
  validateTarget: (tx: Prisma.TransactionClient) => Promise<boolean>;
  transport: RecordDeliveryTransport;
  documents?: RecordDocumentDelivery;
}): Promise<DispatchResult> {
  // Keep the envelope bound to the same reviewed actor and recipients across
  // all awaits, even if a caller reuses an object while storage is pending.
  const {attemptId, replyToMessageId, validateTarget, transport} = input;
  const scope = {...input.scope};
  const plan = structuredClone(input.plan);
  const documents = input.documents && {
    storage: input.documents.storage,
    sendWithDocuments: input.documents.sendWithDocuments?.bind(input.documents),
  };
  // A text transport alone can never claim a message with documents.
  // Fail before any claim and never silently drop an attached file.
  if (plan.attachmentIds.length && (!documents?.sendWithDocuments || !documents.storage?.download)) throw new CommunicationServiceError("INVALID_INPUT", "Der gemeinsame Anhangsversand ist noch nicht freigegeben.");
  const attempt = plan.attempts.find(item => item.id === attemptId);
  if (!attempt) throw new CommunicationServiceError("INVALID_INPUT", "Nachrichtenanforderung nicht gefunden.");

  const where = recordScope(scope);
  const immutableWhere = {
    ...where, id: attemptId, subject: plan.subject, bodyText: plan.bodyText,
    fromAddress: plan.formattedFrom, toAddresses: { equals: [attempt.email] },
    bodyHtml: null, providerMessageId: null, providerEventId:null, messageIdHeader:null, sentAt: null,
  } satisfies Prisma.CommunicationMessageWhereInput;
  // Inspect before opening storage, then repeat the full authorization and
  // compare the immutable manifest after all storage I/O, before claiming.
  const inspect = (prepare: boolean, preparedStamp?: string) =>
    prisma.$transaction(async tx => {
      // Revalidate live record authority before reading even status.
      if (!await validateTarget(tx)) {
        throw new CommunicationServiceError("TARGET_NOT_FOUND", "Aktiver Nachrichtenkontext nicht gefunden.");
      }
      const source = await requireRecordReplySource(tx, scope, replyToMessageId, plan.attempts.map(a=>a.email));
      const parent = source?.parent ?? null;
      // Recheck the entire batch snapshot, not arbitrary message IDs or one
      // matching recipient supplied by the client.
      const rows = await tx.communicationMessage.findMany({
        where: {
          tenantId: scope.tenantId,
          thread: { tenantId: scope.tenantId, targetType: scope.targetType, targetId: scope.targetId },
          id: { startsWith: plan.batchPrefix },
        },
        orderBy: { id: "asc" }, take: plan.attempts.length + 1,
        select: {
          id: true, threadId:true, inReplyTo:true, references:true, direction: true, channel: true, status: true, createdByUserId: true,
          subject: true, bodyText: true, fromAddress: true, toAddresses: true, provider: true,
          attachments: true,
          attachmentLinks: { select: {attachmentId:true,sortOrder:true}, orderBy:{sortOrder:"asc"},
            take: MAX_COMMUNICATION_ATTACHMENTS_PER_MESSAGE + 1 },
          replyToAddress: true, providerMessageId: true, providerEventId:true, messageIdHeader:true, sentAt: true,
        },
      });
      const batch = matchReservedRecordDelivery(plan, scope.actorUserId, rows);
      if (batch.kind !== "RESERVED") {
        throw new CommunicationServiceError("INVALID_INPUT", "Die reservierte Nachricht wurde geändert oder nicht gefunden.");
      }
      const row = rows.find(item => item.id === attemptId)!;
      if ((source && source.threadId !== row.threadId) || !matchesRecordParent(row, parent)) {
        throw new CommunicationServiceError("INVALID_INPUT","Die Antwortzuordnung hat sich geändert.");
      }
      if (row.status !== "DRAFT") return statusOnly(row.status);
      const replyAddresses = rows.map(item => item.replyToAddress);
      if (new Set(replyAddresses).size !== rows.length ||
          replyAddresses.some(address => !address || parseRecipientReplyAddress([address]).kind !== "CAPABILITY") ||
          row.providerMessageId !== null || row.providerEventId !== null || row.messageIdHeader !== null || row.sentAt !== null) {
        throw new CommunicationServiceError("INVALID_INPUT", "Antwortzuordnung ist nicht eindeutig.");
      }
      const replyTo = row.replyToAddress!;
      let files: readonly RecordDocument[] = [];
      if (plan.attachmentIds.length) {
        await inspectRecordAttachmentFanout(tx,scope,plan,plan.attachmentIds,"RESERVED",selection=>{files=selection});
      }
      // The new document path requires a positive scan result even when
      // legacy download policy permits PENDING. Do not change legacy reads.
      if (files.some(file=>file.scanStatus !== "CLEAN") ||
          files.length !== plan.attachmentIds.length || rows.some((entry,index)=>
        entry.threadId !== row.threadId || !matchesDocumentStamp(entry.attachments,{
          ...scope,attemptId:entry.id,recipient:plan.attempts[index]!.email,replyTo:entry.replyToAddress!,
        },files))) {
        throw new CommunicationServiceError("INVALID_INPUT","Die reservierten Anhänge wurden geändert.");
      }
      const binding = {...scope,attemptId,recipient:attempt.email,replyTo};
      const stamp = files.length ? documentStamp(binding,files).recordDocumentSetV1 : undefined;
      if (prepare) return {kind:"PREPARED" as const, files, stamp};
      if (stamp !== preparedStamp) throw new CommunicationServiceError("INVALID_INPUT","Bitte Anhänge erneut prüfen.");
      const documentWhere = {...boundDocumentWhere(binding,files), ...recordParentWhere(parent)};
      const update = await tx.communicationMessage.updateMany({
        where: { ...immutableWhere, ...documentWhere, threadId:row.threadId, status: "DRAFT", replyToAddress: replyTo },
        data: { status: "QUEUED" },
      });
      if (update.count !== 1) return statusOnly("UNKNOWN");
      return { kind: "CLAIMED" as const, replyTo, parent, threadId:row.threadId, documentWhere };
    }, { isolationLevel: "Serializable" });
  const attachments: RecordDocumentPayload[] = [];
  let claimed;
  try {
    let preparedStamp: string | undefined;
    if (plan.attachmentIds.length && documents) {
      const prepared = await inspect(true);
      if (prepared.kind === "STATUS_ONLY") return prepared;
      if (prepared.kind !== "PREPARED" || !prepared.stamp) return statusOnly("UNKNOWN");
      preparedStamp = prepared.stamp;
      // Bound the whole document set before any claim, including a slow
      // storage connection. A timeout leaves every file and the draft intact.
      const deadline = Date.now() + 30_000;
      for (const file of prepared.files) {
        const bytes = await readVerifiedCommunicationAttachment(documents.storage, file, deadline - Date.now());
        if (Date.now() >= deadline) return statusOnly("UNKNOWN");
        attachments.push({filename:file.sanitizedFilename,contentType:file.contentType,
          content:Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength)});
      }
    }
    claimed = await inspect(false,preparedStamp);
  } catch (error) {
    if (isConcurrent(error)) return statusOnly("UNKNOWN");
    throw error;
  }
  if (claimed.kind === "STATUS_ONLY") return claimed;
  if (claimed.kind !== "CLAIMED") return statusOnly("UNKNOWN");

  // Provider result is trusted only from the injected, internal transport.
  // No provider invocation happens unless the conditional claim committed.
  // An exception could occur after acceptance: never relabel QUEUED as failed
  // or resubmit. Late confirmations require the authenticated receipt path.
  let accepted: Awaited<ReturnType<RecordDeliveryTransport>> | null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const envelope: Parameters<RecordDeliveryTransport>[0] = {
      idempotencyKey: attempt.id, from: plan.formattedFrom, to: attempt.email,
      replyTo: claimed.replyTo, subject: plan.subject, text: plan.bodyText,
      ...(claimed.parent ? {replyParent: claimed.parent} : {}),
      // Non-PII lookup key; a tag alone is never proof of delivery.
      tags: [{name: RECORD_DELIVERY_ATTEMPT_TAG, value: attempt.id}],
    };
    const deadline = Date.now() + 30_000;
    const timeout = new Promise<null>(resolve => {
      timer = setTimeout(() => resolve(null), 30_000);
    });
    const sending = attachments.length
      ? documents!.sendWithDocuments({...envelope,attachments})
      : transport(envelope);
    accepted = await Promise.race([sending, timeout]);
    if (Date.now() >= deadline) return statusOnly("QUEUED");
  } catch {
    return statusOnly("QUEUED");
  } finally {
    clearTimeout(timer);
  }
  if (accepted?.provider !== "resend" || typeof accepted.providerMessageId !== "string" ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(accepted.providerMessageId)) {
    return statusOnly("QUEUED");
  }
  const providerMessageId = accepted.providerMessageId;
  try {
    const confirmed = await prisma.$transaction(async tx=>{
      const sentAt=new Date();
      const update=await tx.communicationMessage.updateMany({
        where:{...immutableWhere,...claimed.documentWhere,status:"QUEUED",replyToAddress:claimed.replyTo,threadId:claimed.threadId},
        data:{providerMessageId,status:"SENT",sentAt,deliveryError:null},
      });
      if(update.count!==1)return false;
      await writeRecordDeliveryConfirmationAudit(tx,{...scope,threadId:claimed.threadId,
        attemptId,sentAt,confirmation:"PROVIDER_ACCEPTED"});
      return true;
    },{isolationLevel:"Serializable"});
    if(confirmed)return {kind:"ACCEPTED",status:"SENT"};
  } catch {
    // Preserve ambiguity without logging provider data, reply secrets or body.
  }
  return statusOnly("QUEUED");
}

