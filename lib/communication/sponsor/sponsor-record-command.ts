import "server-only";
import { prisma } from "@/lib/db/prisma";
import { CommunicationServiceError } from "../errors";
import { hasSponsorRecordSendAuthority } from "./sponsor-record-delivery-guard";
import { MAX_EMAIL_BODY_LENGTH, MAX_EMAIL_SUBJECT_LENGTH } from "../constants";
import { requireRecordAttachmentIds, MAX_RECORD_DELIVERY_RECIPIENTS } from "../record-delivery-plan";
import { isNativeReplySourceId } from "../record-reply-source";
import { resolveScope, type RenderIdentity } from "./sponsor-record-session";
import { deliverSponsorRecordBatch, inspectSponsorRecordBatch } from "./sponsor-record-delivery-batch";
import { previewSponsorRecordDelivery } from "./sponsor-record-delivery-reservation";

type Delivery = Parameters<typeof deliverSponsorRecordBatch>[1];
type Dependencies = Pick<Delivery, "reviewKey"> & Partial<Pick<Delivery, "documents" | "transport">>;
const rejected = {kind:"REJECTED"} as const;
const denied = {kind:"REJECTED",accessDenied:true} as const;
const fields = new Set(["action","draftId","selectedEmails","subject","bodyText","replyToMessageId","attachmentIds"]);

function parse(raw: unknown) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const input = raw as Record<string,unknown>;
  const {action,draftId,selectedEmails,subject,bodyText,replyToMessageId,attachmentIds,confirmation} = input;
  if ((action !== "PREVIEW" && action !== "SEND" && action !== "STATUS") ||
      Object.keys(input).some(key => !fields.has(key) && !(key === "confirmation" && action === "SEND")) ||
      typeof draftId !== "string" || !/^[a-zA-Z0-9_-]{16,128}$/.test(draftId) ||
      typeof subject !== "string" || subject.length > MAX_EMAIL_SUBJECT_LENGTH ||
      typeof bodyText !== "string" || bodyText.length > MAX_EMAIL_BODY_LENGTH ||
      !Array.isArray(selectedEmails) || !selectedEmails.length || selectedEmails.length > MAX_RECORD_DELIVERY_RECIPIENTS ||
      Array.from(selectedEmails).some(email => typeof email !== "string" || email.length > 320) ||
      (replyToMessageId !== undefined && (!isNativeReplySourceId(replyToMessageId) || selectedEmails.length !== 1)) ||
      (action === "SEND" && (typeof confirmation !== "string" || confirmation.length !== 78))) return null;
  return {
    action, confirmation,
    draft:{idempotencyKey:draftId, subject, bodyText, selectedEmails:[...selectedEmails] as string[],
      attachmentIds:requireRecordAttachmentIds(attachmentIds as string[]),
      ...(typeof replyToMessageId === "string" ? {replyToMessageId} : {})},
  };
}

/**
 * Server-only adapter. Rendering identity narrows auth. The active session,
 * approved record target and server dependencies never come from the body.
 * No exported server action, registered endpoint, environment key or live
 * transport. Tests inject isolated dependencies. Preserve draftId across
 * timeouts and retries. Only an explicit SEND can invoke the batch service.
 */
export async function handleSponsorRecordCommand(
  expected: RenderIdentity, sponsorId: string, raw: unknown, server: Dependencies,
) {
  let sending = false;
  let scope: Awaited<ReturnType<typeof resolveScope>> = null;
  try {
    const command = parse(raw);
    if (!command) return rejected;
    scope = await resolveScope(expected,sponsorId);
    if (!scope) return denied;
    const request = {
      ...command.draft, tenantId:scope.tenantId, tenantKey:scope.tenantKey,
      actorUserId:scope.actorUserId, sponsorOrganisationId:scope.targetId,
    };
    if (command.action === "STATUS") return await inspectSponsorRecordBatch(request);
    const {reviewKey, transport, documents} = server;
    if (command.action === "PREVIEW") {
      const result = await previewSponsorRecordDelivery(request,reviewKey);
      return result.kind === "PREVIEW" ? result : rejected;
    }
    if (command.action !== "SEND" || typeof command.confirmation !== "string" || !transport) return rejected;
    sending = true;
    return await deliverSponsorRecordBatch(request, {
      intent:"SEND", confirmation:command.confirmation, reviewKey, transport, documents,
    });
  } catch (error) {
    if(process.env.VERCEL_ENV==="preview") console.warn("SCE sponsor command rejected",
      error instanceof CommunicationServiceError ? error.code : error instanceof Error ? error.name : "unknown");
    if (scope && error instanceof CommunicationServiceError) {
      if (error.code === "TENANT_FORBIDDEN" || error.code === "TARGET_NOT_FOUND") return denied;
      // A sender or address change can also produce SEND_FORBIDDEN. Only
      // close the entire record after an explicit fresh denial.
      if (error.code === "SEND_FORBIDDEN") {
        const current = scope;
        try {
          const allowed = await prisma.$transaction(tx=>hasSponsorRecordSendAuthority(tx,current),
            {isolationLevel:"Serializable"});
          if (!allowed) return denied;
        } catch { /* A failed check cannot establish access revocation. */ }
      }
    }
    // Unknown database/transport outcomes must never prompt an automatic retry.
    // No raw provider errors, access details or private routing data in responses.
    return sending ? {kind:"UNKNOWN" as const} : rejected;
  }
}
