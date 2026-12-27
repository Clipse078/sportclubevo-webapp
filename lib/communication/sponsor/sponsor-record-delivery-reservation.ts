import "server-only";
import { communicationIsDraftOnly, ACCEPTANCE_DRAFT_ONLY_NOTICE } from "@/lib/communication/acceptance-draft-policy";
import { previewRecordDelivery, requireRecordConfirmation, requireRecordStatusReceipt } from "../record-delivery-confirmation";
import { verifyBatchEvidence } from "../record-batch-evidence";
import { requireRecordReplySource, type RecordReplySource } from "@/lib/communication/record-reply-source";
import { documentStamp, matchesDocumentStamp, type RecordDocument } from "@/lib/communication/record-document-set";
import { inspectRecordAttachmentFanout } from "@/lib/communication/record-attachment-fanout";
import { MAX_COMMUNICATION_ATTACHMENTS_PER_MESSAGE } from "@/lib/communication/attachment-constants";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { CommunicationServiceError } from "@/lib/communication/errors";
import { isCurrentRecordSender, resolveVerifiedRecordSender } from "@/lib/communication/record-send-identity";
import { generateInboundReplyToken } from "@/lib/communication/inbound-token";
import { newRecipientReplyAddress } from "@/lib/communication/recipient-reply-address";
import { matchReservedRecordDelivery, planRecordDelivery, requireRecordAttachmentIds, type RecordDeliveryPlan } from "@/lib/communication/record-delivery-plan";
import { reviewSponsorRecordMessage, type SponsorRecordMessageReviewInput } from "@/lib/communication/sponsor/sponsor-record-message-review";

import { canClaimSponsorRecordDelivery } from "@/lib/communication/sponsor/sponsor-record-delivery-guard";

export type SponsorDeliveryRequest = SponsorRecordMessageReviewInput & {
  idempotencyKey: string;
  replyToMessageId?: string;
};

type ReservationScope = {
  tenantId: string; targetType: "SPONSOR_ORGANISATION"; targetId: string; actorUserId: string;
};

function readReservedAttempts(tx: Prisma.TransactionClient, scope: ReservationScope, plan: RecordDeliveryPlan) {
  return tx.communicationMessage.findMany({
    where: {
      tenantId: scope.tenantId,
      thread: { tenantId: scope.tenantId, targetType: scope.targetType, targetId: scope.targetId },
      id: { startsWith: plan.batchPrefix },
    },
    orderBy: { id: "asc" },
    take: plan.attempts.length + 1,
    select: {
      id: true, threadId:true, inReplyTo:true, references:true, direction: true, channel: true, status: true, createdByUserId: true, subject: true,
      bodyText: true, attachments: true, replyToAddress: true, fromAddress: true, toAddresses: true, provider: true,
      providerMessageId: true, providerEventId: true, messageIdHeader: true, sentAt: true,
      attachmentLinks: { select: { attachmentId: true, sortOrder: true }, orderBy: { sortOrder: "asc" }, take: MAX_COMMUNICATION_ATTACHMENTS_PER_MESSAGE + 1 },
    },
  });
}

function safeReplay(result: ReturnType<typeof matchReservedRecordDelivery>) {
  if (result.kind === "CONFLICT") {
    throw new CommunicationServiceError("INVALID_INPUT", "Diese Anforderung gehört bereits zu anderen Nachrichten. Bitte prüfen.");
  }
  return result;
}

function isConcurrentReservation(error: unknown) {
  return !!error && typeof error === "object" && "code" in error &&
    (error.code === "P2002" || error.code === "P2034");
}

/**
 * Independent attachment-capable reservation pilot; not called by an API or UI.
 * Uses the existing canonical record thread/message tables. Each recipient
 * gets an immutable private DRAFT reservation with their own routing secret.
 * A later dispatcher MUST revalidate roles/recipient/sender, atomically
 * claim DRAFT -> QUEUED before calling the provider and never automatically
 * resend an unconfirmed QUEUED attempt. No provider send occurs here.
 *
 * Attachment links are reserved atomically with the newly created batch.
 * Each recipient has a separate immutable document binding for recovery.
 */
async function prepareSponsorBatch(input: SponsorDeliveryRequest) {
  const requestedAttachments = requireRecordAttachmentIds(input.attachmentIds);
  const review = requestedAttachments.length
    ? await reviewSponsorRecordMessage(input, { deferAttachmentValidationToReservation: true })
    : await reviewSponsorRecordMessage(input);
  if (review.kind !== "REVIEWED") return review;
  if (review.attachmentIds.length !== requestedAttachments.length ||
      review.attachmentIds.some((id,index)=>id!==requestedAttachments[index])) {
    throw new CommunicationServiceError("INVALID_INPUT", "Anhangsauswahl hat sich geändert.");
  }
  const sender = await resolveVerifiedRecordSender(review.tenantId);
  const scope: ReservationScope = {
    tenantId: review.tenantId, targetType: review.targetType, targetId: review.targetId, actorUserId: review.actorUserId,
  };
  const plan = planRecordDelivery({ ...scope, idempotencyKey: input.idempotencyKey,
    subject: review.subject, bodyText: review.bodyText, formattedFrom: sender.formattedFrom,
    recipients: review.recipients.map(recipient => recipient.email), attachmentIds: review.attachmentIds,
  });
  const validate = async (tx: Prisma.TransactionClient) => {
    if (!await canClaimSponsorRecordDelivery(tx, { ...scope, tenantKey: input.tenantKey }, plan.attempts.map(attempt => attempt.email))) {
      throw new CommunicationServiceError("SEND_FORBIDDEN", "Berechtigung oder Empfänger haben sich geändert. Bitte erneut prüfen.");
    }
    if (!await isCurrentRecordSender(tx, scope.tenantId, sender)) {
      throw new CommunicationServiceError("SEND_FORBIDDEN", "Der Vereinsabsender hat sich geändert. Bitte erneut prüfen.");
    }
    return requireRecordReplySource(tx, scope, input.replyToMessageId, plan.attempts.map(a=>a.email));
  };

  const evidence = (source: RecordReplySource | null, files: readonly RecordDocument[]) => ({
    plan, tenantKey: input.tenantKey, senderIdentityId: sender.senderIdentityId,
    replyToMessageId: input.replyToMessageId, source, files,
  });
  return {kind:"PREPARED" as const, plan, scope, validate, evidence};
}

/** Read-only. Call only with a server-derived actor, tenant and signing key.
 * Existing attempts must be inspected instead of confirming a second send. */
export async function previewSponsorRecordDelivery(request: SponsorDeliveryRequest, key: Uint8Array) {
  const input = {...request, selectedEmails:[...request.selectedEmails], attachmentIds:[...request.attachmentIds]};
  const prepared = await prepareSponsorBatch(input);
  if (prepared.kind !== "PREPARED") {
    if(process.env.VERCEL_ENV==="preview") console.warn("SCE sponsor selection rejected");
    return prepared;
  }
  const {scope, plan, validate, evidence} = prepared;
  return prisma.$transaction(async tx => {
    if(process.env.VERCEL_ENV==="preview") console.info("SCE sponsor review transaction");
    const source = await validate(tx);
    if ((await readReservedAttempts(tx,scope,plan)).length) {
      throw new CommunicationServiceError("INVALID_INPUT", "Bitte zuerst den Versandstatus prüfen.");
    }
    let files: readonly RecordDocument[] = [];
    await inspectRecordAttachmentFanout(tx,scope,plan,plan.attachmentIds,"NEW",selection=>{files=selection});
    return previewRecordDelivery(evidence(source,files),key);
  }, {isolationLevel:"Serializable"});
}

type Confirmation = {key: Uint8Array; token: string};

async function resolveSponsorBatch(
  request: SponsorDeliveryRequest, mode: "LOOKUP" | "RESERVE", proof?: Confirmation,
) {
  const input = {...request, selectedEmails:[...request.selectedEmails], attachmentIds:[...request.attachmentIds]};
  const prepared = await prepareSponsorBatch(input);
  if (prepared.kind !== "PREPARED") return prepared;
  const {scope, plan, validate, evidence} = prepared;

  async function readReplay(tx: Prisma.TransactionClient, source: RecordReplySource | null) {
    const rows = await readReservedAttempts(tx,scope,plan);
    const result = safeReplay(matchReservedRecordDelivery(plan,scope.actorUserId,rows));
    if (result.kind !== "RESERVED") return result;
    verifyBatchEvidence(rows,source?.parent ?? null,source?.threadId);
    let files: readonly RecordDocument[] = [];
    await inspectRecordAttachmentFanout(tx,scope,plan,plan.attachmentIds,"RESERVED",selection=>{files=selection});
    if (proof) {
      const verify = mode === "LOOKUP" ? requireRecordStatusReceipt : requireRecordConfirmation;
      verify(evidence(source,files),proof.key,proof.token);
    }
    if (rows.some((row,index)=>!matchesDocumentStamp(row.attachments,{
      ...scope,attemptId:row.id,recipient:plan.attempts[index]!.email,replyTo:row.replyToAddress ?? "",
    },files))) throw new CommunicationServiceError("INVALID_INPUT","Die reservierten Anhänge wurden geändert.");
    return { ...result, created: false as const };
  }
  if (mode === "LOOKUP") {
    // No upsert, routing secret creation, claim, audit or transport.
    return prisma.$transaction(async tx => readReplay(tx, await validate(tx)),
      { isolationLevel: "Serializable" });
  }
  // Prepare routing secrets without logging or returning them. No reservation
  // is written if the receiving domain is unavailable.
  const planned = plan.attempts.map(attempt => ({ ...attempt, replyToAddress: newRecipientReplyAddress() }));
  if (planned.some(attempt => !attempt.replyToAddress) || new Set(planned.map(attempt => attempt.replyToAddress)).size !== planned.length) {
    throw new CommunicationServiceError("SEND_FORBIDDEN", "E-Mail-Antworten sind noch nicht konfiguriert.");
  }

  try {
    return await prisma.$transaction(async tx => {
      const source = await validate(tx);
      const previous = await readReplay(tx,source);
      if (previous.kind === "RESERVED") return previous;
      let files: readonly RecordDocument[] = [];
      const { linksToCreate } = await inspectRecordAttachmentFanout(tx,scope,plan,plan.attachmentIds,"NEW",selection=>{files=selection});
      if (proof) requireRecordConfirmation(evidence(source,files),proof.key,proof.token);
      const thread = await tx.communicationThread.upsert({
        where: { tenantId_targetType_targetId: { tenantId: scope.tenantId, targetType: scope.targetType, targetId: scope.targetId } },
        create: { tenantId: scope.tenantId, targetType: scope.targetType, targetId: scope.targetId,
          inboundReplyToken: generateInboundReplyToken(), createdByUserId: scope.actorUserId },
        update: {}, select: {id:true},
      });
      if (source && thread.id !== source.threadId) {
        throw new CommunicationServiceError("INVALID_INPUT","Der Nachrichtenverlauf hat sich geändert.");
      }
      // One transaction reserves every attempt or none of them. Never invoke
      // a provider inside a DB transaction or report delivery on reservation.
      const created = await tx.communicationMessage.createMany({
        data: planned.map(attempt => ({
          id: attempt.id, tenantId: scope.tenantId, threadId: thread.id, createdByUserId: scope.actorUserId,
          direction: "OUTBOUND", channel: "EMAIL", status:"DRAFT", subject: plan.subject, bodyText: plan.bodyText,
          ...(source ? {inReplyTo:source.parent, references:[source.parent]} : {}),
          ...(files.length ? {attachments:documentStamp({
            ...scope,attemptId:attempt.id,recipient:attempt.email,replyTo:attempt.replyToAddress!,
          },files)} : {}),
          provider: "resend", fromAddress: plan.formattedFrom, toAddresses:[attempt.email], replyToAddress:attempt.replyToAddress,
        })),
      });
      if (created.count !== planned.length) throw new CommunicationServiceError("INVALID_INPUT", "Nachrichten konnten nicht vollständig reserviert werden.");
      if (linksToCreate.length) {
        const links = await tx.communicationMessageAttachment.createMany({ data: linksToCreate });
        if (links.count !== linksToCreate.length) throw new CommunicationServiceError("INVALID_INPUT", "Anhänge konnten nicht vollständig reserviert werden.");
      }
      return {kind:"RESERVED" as const, created: true as const, attempts: planned.map(attempt => ({ id:attempt.id, recipient:attempt.email, status:"DRAFT" })) };
    }, {isolationLevel:"Serializable"});
  } catch (error) {
    if (!isConcurrentReservation(error)) throw error;
    // A concurrent identical request may have committed. Re-read only; never
    // replace or append to a different batch, and never retry transport.
    const previous = await prisma.$transaction(async tx => {
      const source = await validate(tx);
      return readReplay(tx,source);
    }, { isolationLevel: "Serializable" });
    if (previous.kind === "RESERVED") return previous;
    throw new CommunicationServiceError("INVALID_INPUT", "Die Nachrichtenreservierung wird geprüft. Bitte erneut laden.");
  }
}


/** A DRAFT alone cannot initiate batch delivery. The batch entry point
 * always supplies the separate proof from the reviewed record. */
export async function reserveSponsorRecordDelivery(input: SponsorDeliveryRequest, proof?: Confirmation) {
  if(communicationIsDraftOnly())throw new CommunicationServiceError("SEND_FORBIDDEN",ACCEPTANCE_DRAFT_ONLY_NOTICE);
  const batch = await resolveSponsorBatch(input, "RESERVE", proof);
  if (batch.kind === "NOT_RESERVED") {
    throw new CommunicationServiceError("INVALID_INPUT", "Nachricht wurde nicht reserviert.");
  }
  return batch;
}

/** Server-only lookup after a lost response. Never creates a missing batch. */
export function lookupSponsorRecordDelivery(input: SponsorDeliveryRequest, statusProof?: Confirmation) {
  return resolveSponsorBatch(input, "LOOKUP", statusProof);
}
