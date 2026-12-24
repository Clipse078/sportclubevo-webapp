import "server-only";
import { CommunicationServiceError } from "./errors";
import { parseRecipientReplyAddress } from "./recipient-reply-address";
import { matchesRecordParent } from "./record-reply-source";

type ReceiptRow = {
  id: string; threadId: string; status: string; replyToAddress: string | null;
  sentAt: Date | null; providerMessageId: string | null;
  providerEventId: string | null; messageIdHeader: string | null;
  inReplyTo: string | null; references: unknown;
};

export function isRecordProviderReceipt(id: unknown): id is string {
  return typeof id === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(id);
}

/** Caller has already checked the complete ordered reservation and live access.
 * Inspection reports uncertainty. A new claim additionally needs a confirmed
 * prefix and an untouched draft suffix, even for a single-attempt caller. */
export function verifyBatchEvidence(rows: readonly ReceiptRow[], parent: string | null,
  expectedThread?: string, claimId?: string) {
  const confirmed = new Set<string>();
  const routes = new Set<string>();
  const thread = expectedThread ?? rows[0]?.threadId;
  const index = claimId === undefined ? -1 : rows.findIndex(row => row.id === claimId);
  const invalid = () => new CommunicationServiceError("INVALID_INPUT",
    "Die Nachrichtenfolge ist nicht eindeutig. Bitte den Versandstatus prüfen.");
  if (!thread || (claimId !== undefined && index < 0)) throw invalid();
  for (const [i,row] of rows.entries()) {
    const route = parseRecipientReplyAddress([row.replyToAddress ?? ""]);
    if (row.threadId !== thread || !matchesRecordParent(row,parent) ||
        route.kind !== "CAPABILITY" || route.address !== row.replyToAddress || routes.has(route.address)) throw invalid();
    routes.add(route.address);
    const accepted = row.status === "SENT" || row.status === "DELIVERED";
    if (index >= 0 && (i < index ? !accepted : row.status !== "DRAFT")) throw invalid();
    if (accepted) {
      if (!row.sentAt || !Number.isFinite(row.sentAt.getTime()) || !isRecordProviderReceipt(row.providerMessageId) ||
          confirmed.has(row.providerMessageId)) throw invalid();
      confirmed.add(row.providerMessageId);
    } else if (row.status === "DRAFT" && (row.providerMessageId != null || row.providerEventId != null ||
        row.messageIdHeader != null || row.sentAt != null)) throw invalid();
  }
  return confirmed;
}
