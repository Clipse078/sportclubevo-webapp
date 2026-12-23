import "server-only";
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
  subject: string;
  text: string;
  tags: readonly [{name: typeof RECORD_DELIVERY_ATTEMPT_TAG; value: string}];
}) => Promise<{ provider: "resend"; providerMessageId: string }>;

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
 * Shared immutable text delivery primitive. The caller MUST perform fresh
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
  validateTarget: (tx: Prisma.TransactionClient) => Promise<boolean>;
  transport: RecordDeliveryTransport;
}): Promise<DispatchResult> {
  const { scope, plan, attemptId } = input;
  // Reservation supports documents but this transport is deliberately text-only.
  // Fail before any claim and never silently drop an attached file.
  if (plan.attachmentIds.length) throw new CommunicationServiceError("INVALID_INPUT", "Der gemeinsame Anhangsversand ist noch nicht freigegeben.");
  const attempt = plan.attempts.find(item => item.id === attemptId);
  if (!attempt) throw new CommunicationServiceError("INVALID_INPUT", "Nachrichtenanforderung nicht gefunden.");

  const where = recordScope(scope);
  const immutableWhere = {
    ...where, id: attemptId, subject: plan.subject, bodyText: plan.bodyText,
    fromAddress: plan.formattedFrom, toAddresses: { equals: [attempt.email] },
    attachmentLinks: { none: {} }, bodyHtml: null, providerMessageId: null, providerEventId:null, messageIdHeader:null, sentAt: null,
  } satisfies Prisma.CommunicationMessageWhereInput;
  let claimed;
  try {
    claimed = await prisma.$transaction(async tx => {
      // Revalidate live record authority before reading even status.
      if (!await input.validateTarget(tx)) {
        throw new CommunicationServiceError("TARGET_NOT_FOUND", "Aktiver Nachrichtenkontext nicht gefunden.");
      }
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
          id: true, threadId:true, direction: true, channel: true, status: true, createdByUserId: true,
          subject: true, bodyText: true, fromAddress: true, toAddresses: true, provider: true,
          attachmentLinks: { select: { id: true }, take: 1 },
          replyToAddress: true, providerMessageId: true, providerEventId:true, messageIdHeader:true, sentAt: true,
        },
      });
      const batch = matchReservedRecordDelivery(plan, scope.actorUserId, rows);
      if (batch.kind !== "RESERVED") {
        throw new CommunicationServiceError("INVALID_INPUT", "Die reservierte Nachricht wurde geändert oder nicht gefunden.");
      }
      const row = rows.find(item => item.id === attemptId)!;
      if (row.status !== "DRAFT") return statusOnly(row.status);
      const replyAddresses = rows.map(item => item.replyToAddress);
      if (new Set(replyAddresses).size !== rows.length ||
          replyAddresses.some(address => !address || parseRecipientReplyAddress([address]).kind !== "CAPABILITY") ||
          row.providerMessageId !== null || row.providerEventId !== null || row.messageIdHeader !== null || row.sentAt !== null) {
        throw new CommunicationServiceError("INVALID_INPUT", "Antwortzuordnung ist nicht eindeutig.");
      }
      const replyTo = row.replyToAddress!;
      const update = await tx.communicationMessage.updateMany({
        where: { ...immutableWhere, status: "DRAFT", replyToAddress: replyTo },
        data: { status: "QUEUED" },
      });
      if (update.count !== 1) return statusOnly("UNKNOWN");
      return { kind: "CLAIMED" as const, replyTo, threadId:row.threadId };
    }, { isolationLevel: "Serializable" });
  } catch (error) {
    if (isConcurrent(error)) return statusOnly("UNKNOWN");
    throw error;
  }
  if (claimed.kind !== "CLAIMED") return claimed;

  // Provider result is trusted only from the injected, internal transport.
  // No provider invocation happens unless the conditional claim committed.
  // An exception could occur after acceptance: never relabel QUEUED as failed
  // or initiate another attempt until authoritative recovery is implemented.
  let accepted;
  try {
    accepted = await input.transport({
      idempotencyKey: attempt.id, from: plan.formattedFrom, to: attempt.email,
      replyTo: claimed.replyTo, subject: plan.subject, text: plan.bodyText,
      // Non-PII lookup key; a tag alone is never proof of delivery.
      tags: [{name: RECORD_DELIVERY_ATTEMPT_TAG, value: attempt.id}],
    });
  } catch {
    return statusOnly("QUEUED");
  }
  if (accepted?.provider !== "resend" || typeof accepted.providerMessageId !== "string" ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(accepted.providerMessageId)) {
    return statusOnly("QUEUED");
  }
  try {
    const confirmed = await prisma.$transaction(async tx=>{
      const sentAt=new Date();
      const update=await tx.communicationMessage.updateMany({
        where:{...immutableWhere,status:"QUEUED",replyToAddress:claimed.replyTo,threadId:claimed.threadId},
        data:{providerMessageId:accepted.providerMessageId,status:"SENT",sentAt,deliveryError:null},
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

