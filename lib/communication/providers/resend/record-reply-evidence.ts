import { isDirectRecordReply, normalizeRecipientReplyMailbox, parseRecipientReplyAddress } from "@/lib/communication/recipient-reply-address";
import { MAX_COMMUNICATION_ATTACHMENTS_PER_MESSAGE } from "../../attachment-constants";
import { isResendAttachmentProviderId } from "./attachment-cdn-scope";

/** An invalid managed envelope is a review case, never a provider outage. */
export class RecordReplyEvidenceError extends Error {
  constructor() {
    super("Record reply evidence could not be verified.");
  }
}

/** Validate the complete list before the legacy normalizer drops empty IDs.
 * Repeated UUIDs, including case variants, cannot represent distinct files. */
export function validRecordReplyManifest(files: unknown): boolean {
  if (!Array.isArray(files) || files.length > MAX_COMMUNICATION_ATTACHMENTS_PER_MESSAGE) return false;
  const seen = new Set<string>();
  for (const file of files) {
    if (!file || typeof file !== "object" || Array.isArray(file) || !isResendAttachmentProviderId(file.id)) return false;
    const id = file.id.toLowerCase();
    if (seen.has(id)) return false;
    seen.add(id);
  }
  return true;
}

type ReplyEnvelope = {
  id?: string;
  from?: string;
  to?: readonly string[];
  cc?: readonly string[];
  bcc?: readonly string[];
};

type FetchedReplyEnvelope = ReplyEnvelope & {
  headerFrom?: unknown;
  /** Resend receiving API metadata, never an Authentication-Results header. */
  authentication?: { spf?: unknown; dkim?: unknown; dmarc?: unknown } | null;
};

/**
 * Validates the relation between the already signature-verified event and
 * the retrieved received email. Resend's receiving-server DMARC evaluation
 * gives domain-level provenance, NOT proof of a particular person's identity.
 * Capability possession, exact From match and accepted outbound snapshot are
 * also required later. Legacy registration routing is not changed.
 */
export function verifyResendRecordReplyEvidence(
  event: ReplyEnvelope, fetched: FetchedReplyEnvelope, domain = process.env.EMAIL_INBOUND_DOMAIN,
): { kind: "LEGACY" } | { kind: "REJECTED" } | { kind: "VERIFIED"; fromAddress: string; replyAddress: string } {
  // Keep malformed or extra fields visible until after managed routing has
  // been classified. Legacy envelopes continue through their own normalizer.
  const envelopeAddresses = (e: ReplyEnvelope) => [e.to,e.cc,e.bcc].flatMap(
    field => Array.isArray(field) ? field.filter(value => typeof value === "string") :
      typeof field === "string" ? [field] : [],
  );
  const signed = parseRecipientReplyAddress(envelopeAddresses(event), domain);
  const received = parseRecipientReplyAddress(envelopeAddresses(fetched), domain);
  if (signed.kind === "LEGACY" && received.kind === "LEGACY") return { kind: "LEGACY" };
  if (signed.kind !== "CAPABILITY" || received.kind !== "CAPABILITY" || signed.address !== received.address) return { kind: "REJECTED" };
  // The sole capability must be the sole destination on both copies.
  // Empty optional arrays may be omitted. Malformed arrays must not be
  // sanitized into an apparently private conversation.
  const direct = ({to = [], cc = [], bcc = []}: ReplyEnvelope) =>
    isDirectRecordReply({toAddresses:to,ccAddresses:cc,bccAddresses:bcc});
  if (!direct(event) || !direct(fetched)) return { kind: "REJECTED" };
  if (typeof event.id !== "string" || !event.id.trim() || event.id !== event.id.trim() ||
      fetched.id !== event.id || typeof event.from !== "string" || typeof fetched.from !== "string") return { kind: "REJECTED" };
  const from = normalizeRecipientReplyMailbox(event.from);
  if (!from || normalizeRecipientReplyMailbox(fetched.from) !== from ||
      (fetched.headerFrom !== undefined &&
        (typeof fetched.headerFrom !== "string" || normalizeRecipientReplyMailbox(fetched.headerFrom) !== from))) return { kind: "REJECTED" };
  if (fetched.authentication?.dmarc !== "pass" ||
      (fetched.authentication.spf !== "pass" && fetched.authentication.dkim !== "pass")) {
    return { kind: "REJECTED" };
  }
  return { kind: "VERIFIED", fromAddress: from, replyAddress: signed.address };
}
