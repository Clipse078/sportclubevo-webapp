import { normalizeCommunicationRecipientEmail } from "@/lib/communication/known-email-candidates";
import { normalizeStrictInternetMessageId } from "@/lib/email/reply-headers";

/**
 * Pure matching contract for future tenant/mailbox-scoped ingress.
 *
 * Only supply outbound rows whose Internet Message-ID was independently
 * reconciled to an accepted provider response and exact single-recipient
 * envelope. Raw headers, a matching From address and a matching subject are
 * not authorization. The authenticated sender must come from a trusted
 * mailbox/provider authentication boundary, never from client input or an
 * arbitrary Authentication-Results header. Current IMAP ingestion has no such
 * evidence contract; do not wire this helper to it until that is established.
 */
export type VerifiedOutboundParent = {
  tenantId: string;
  mailboxId: string;
  conversationId: string;
  messageId: string;
  internetMessageId: string;
  fromAddress: string;
  toAddresses: readonly string[];
  ccAddresses: readonly string[];
};

export type InboundParentEvidence = {
  tenantId: string;
  mailboxId: string;
  mailboxAddress: string;
  sender: string;
  authenticatedSender: string | null;
  toAddresses: readonly string[];
  internetMessageId: string | null;
  inReplyTo: string | null;
  references: readonly string[];
};

export type VerifiedInboundParentResult =
  | { kind: "MATCH"; conversationId: string; messageId: string }
  | { kind: "UNVERIFIED" | "UNMATCHED" | "AMBIGUOUS" };

function actualMessageId(value: unknown) {
  const id = normalizeStrictInternetMessageId(value);
  return id && !/@sportclubevo\.local>$/i.test(id) ? id : null;
}

/** Fail closed. An unrecognized direct parent is not "fixed" by guessing a
 * subject or selecting another record by address. Ambiguous references require
 * manual handling; callers must still enforce exact tenant/mailbox context. */
export function matchVerifiedInboundParent(
  inbound: InboundParentEvidence,
  candidates: readonly VerifiedOutboundParent[],
): VerifiedInboundParentResult {
  const sender = normalizeCommunicationRecipientEmail(inbound.sender);
  const authenticatedSender = normalizeCommunicationRecipientEmail(inbound.authenticatedSender);
  const mailboxAddress = normalizeCommunicationRecipientEmail(inbound.mailboxAddress);
  if (!sender || sender !== authenticatedSender || !mailboxAddress ||
      !inbound.toAddresses.some(address => normalizeCommunicationRecipientEmail(address) === mailboxAddress)) {
    return { kind: "UNVERIFIED" };
  }
  // Bound inputs from a parser/query; never truncate potentially contradictory evidence.
  if (inbound.references.length > 20 || candidates.length > 40) return { kind: "AMBIGUOUS" };
  const own = actualMessageId(inbound.internetMessageId);
  const direct = actualMessageId(inbound.inReplyTo);
  if (!own || (inbound.inReplyTo && !direct) || direct === own) return { kind: "UNVERIFIED" };
  const references = inbound.references.map(actualMessageId);
  if (references.some(ref => !ref || ref === own)) return { kind: "UNVERIFIED" };
  const referencedIds = new Set([...(direct ? [direct] : []), ...references]);
  if (!referencedIds.size) return { kind: "UNMATCHED" };
  const scoped = candidates.filter(row =>
    row.tenantId === inbound.tenantId && row.mailboxId === inbound.mailboxId &&
    referencedIds.has(actualMessageId(row.internetMessageId)),
  );
  // Multiple rows bearing the same exact ID are ambiguous, even when one looks valid.
  if (new Set(scoped.map(row => actualMessageId(row.internetMessageId))).size !== scoped.length) {
    return { kind: "AMBIGUOUS" };
  }
  if (scoped.some(row =>
    normalizeCommunicationRecipientEmail(row.fromAddress) !== mailboxAddress ||
    row.toAddresses.length !== 1 ||
    normalizeCommunicationRecipientEmail(row.toAddresses[0]) !== sender ||
    row.ccAddresses.length !== 0)) return { kind: "AMBIGUOUS" };
  if (new Set(scoped.map(row => row.conversationId)).size > 1) return { kind: "AMBIGUOUS" };
  if (direct) {
    const parent = scoped.find(row => actualMessageId(row.internetMessageId) === direct);
    return parent ? { kind: "MATCH", conversationId: parent.conversationId, messageId: parent.messageId } : { kind: "UNMATCHED" };
  }
  const latest = [...references].reverse().map(ref => scoped.find(row => actualMessageId(row.internetMessageId) === ref)).find(Boolean);
  return latest ? { kind: "MATCH", conversationId: latest.conversationId, messageId: latest.messageId } : { kind: "UNMATCHED" };
}
