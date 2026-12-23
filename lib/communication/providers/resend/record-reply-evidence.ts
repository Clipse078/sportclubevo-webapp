import { normalizeRecipientReplyMailbox, parseRecipientReplyAddress } from "@/lib/communication/recipient-reply-address";

type ReplyEnvelope = {
  id?: string;
  from?: string;
  to?: readonly string[];
  cc?: readonly string[];
  bcc?: readonly string[];
};

type FetchedReplyEnvelope = ReplyEnvelope & {
  headerFrom?: string | null;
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
  const envelopeAddresses = (e: ReplyEnvelope) => [...(e.to ?? []), ...(e.cc ?? []), ...(e.bcc ?? [])];
  const signed = parseRecipientReplyAddress(envelopeAddresses(event), domain);
  const received = parseRecipientReplyAddress(envelopeAddresses(fetched), domain);
  if (signed.kind === "LEGACY" && received.kind === "LEGACY") return { kind: "LEGACY" };
  if (signed.kind !== "CAPABILITY" || received.kind !== "CAPABILITY" || signed.address !== received.address) return { kind: "REJECTED" };
  // Only the direct routing address on To is the intended record destination.
  const directSigned = parseRecipientReplyAddress(event.to ?? [], domain);
  const directReceived = parseRecipientReplyAddress(fetched.to ?? [], domain);
  if (directSigned.kind !== "CAPABILITY" || directReceived.kind !== "CAPABILITY" ||
      directSigned.address !== signed.address || directReceived.address !== signed.address) return { kind: "REJECTED" };
  if (!event.id || fetched.id !== event.id || typeof event.from !== "string" || typeof fetched.from !== "string") return { kind: "REJECTED" };
  const from = normalizeRecipientReplyMailbox(event.from);
  if (!from || normalizeRecipientReplyMailbox(fetched.from) !== from ||
      (fetched.headerFrom && normalizeRecipientReplyMailbox(fetched.headerFrom) !== from)) return { kind: "REJECTED" };
  if (fetched.authentication?.dmarc !== "pass" ||
      (fetched.authentication.spf !== "pass" && fetched.authentication.dkim !== "pass")) {
    return { kind: "REJECTED" };
  }
  return { kind: "VERIFIED", fromAddress: from, replyAddress: signed.address };
}
