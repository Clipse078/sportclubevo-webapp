import "server-only";
import { dispatchNewRecordBatch, summarizeRecordBatch } from "../record-delivery-batch";
import type { RecordDeliveryTransport, RecordDocumentDelivery } from "../record-delivery-dispatch";
import { dispatchReservedSponsorRecordAttempt } from "./sponsor-record-delivery-dispatch";
import {
  lookupSponsorRecordDelivery,
  reserveSponsorRecordDelivery,
  type SponsorDeliveryRequest,
} from "./sponsor-record-delivery-reservation";

// Snapshot the explicit choice before any asynchronous review or transport.
// Authentication and all adapter dependencies must be resolved by a trusted caller.
function snapshot(request: SponsorDeliveryRequest) {
  return {
    ...request,
    selectedEmails: [...request.selectedEmails],
    attachmentIds: [...request.attachmentIds],
  };
}

/** Server-only pilot. Deliberately not exposed as a server action or wired to a mailer. */
export async function deliverSponsorRecordBatch(
  request: SponsorDeliveryRequest,
  delivery: { intent: "SEND"; transport: RecordDeliveryTransport; documents?: RecordDocumentDelivery },
) {
  const input = snapshot(request);
  const { intent, transport, documents } = delivery;
  if (intent !== "SEND" || typeof transport !== "function" ||
      (input.attachmentIds.length && (typeof documents?.sendWithDocuments !== "function" ||
        typeof documents.storage?.download !== "function"))) return { kind: "REJECTED" as const };
  const batch = await reserveSponsorRecordDelivery(input);
  if (batch.kind !== "RESERVED") return { kind: "REJECTED" as const };
  return dispatchNewRecordBatch(batch, attemptId =>
    dispatchReservedSponsorRecordAttempt({ ...input, attemptId }, transport, documents));
}

/** Revalidate the exact audience and content without any delivery dependencies. */
export async function inspectSponsorRecordBatch(request: SponsorDeliveryRequest) {
  const batch = await lookupSponsorRecordDelivery(snapshot(request));
  if (batch.kind !== "RESERVED") return { kind: "UNAVAILABLE" as const };
  return { kind: "STATUS_ONLY" as const, ...summarizeRecordBatch(batch) };
}
