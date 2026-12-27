import "server-only";
import { communicationIsDraftOnly } from "@/lib/communication/acceptance-draft-policy";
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
  delivery: { intent: "SEND"; confirmation: string; reviewKey: Uint8Array; transport: RecordDeliveryTransport; documents?: RecordDocumentDelivery },
) {
  if(communicationIsDraftOnly())return {kind:"REJECTED" as const};
  const input = snapshot(request);
  const { intent, transport, documents, confirmation, reviewKey } = delivery;
  if (intent !== "SEND" || typeof confirmation !== "string" || !confirmation ||
      !(reviewKey instanceof Uint8Array) || reviewKey.byteLength < 32 || typeof transport !== "function" ||
      (input.attachmentIds.length && (typeof documents?.sendWithDocuments !== "function" ||
        typeof documents.storage?.download !== "function"))) return { kind: "REJECTED" as const };
  const batch = await reserveSponsorRecordDelivery(input, {key: reviewKey, token: confirmation});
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
