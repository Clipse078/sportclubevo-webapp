import "server-only";
import type { CommunicationTargetType, Prisma } from "@prisma/client";
import { normalizeStrictInternetMessageId } from "@/lib/email/reply-headers";
import { normalizeCommunicationRecipientEmail } from "./known-email-candidates";
import { CommunicationServiceError } from "./errors";
import { containsReplyRoute } from "./record-route-privacy";

type Scope = { tenantId: string; targetId: string; targetType: CommunicationTargetType };
type MessageReader = Pick<Prisma.TransactionClient, "communicationMessage">;
export type RecordReplySource = { parent: string; sender: string; threadId: string };

export const isNativeReplySourceId = (value: unknown): value is string =>
  typeof value === "string" && /^record-inbound-[a-f0-9]{64}$/.test(value);

// No inherited References chains, display names or reply capabilities in
// outbound headers. Only one strict canonical parent is ever used.
export function safeRecordParent(value: unknown): string | null {
  const parent = normalizeStrictInternetMessageId(value);
  return parent && !/reply(?:\+|%2b)/i.test(parent) && !containsReplyRoute(parent) ? parent : null;
}

/** Called after actor authorization. A direct reply must resolve to one
 * provider receipt on this record. A repeated Internet Message-ID cannot
 * reliably distinguish two different messages, so reject that ambiguity. */
export async function readRecordReplySource(db: MessageReader, scope: Scope, id: string): Promise<RecordReplySource | null> {
  if (!isNativeReplySourceId(id) || scope.targetType !== "SPONSOR_ORGANISATION") return null;
  const where = {
    tenantId: scope.tenantId, channel: "EMAIL", direction: "INBOUND", status: "RECEIVED",
    provider: "resend", providerMessageId: {not:null}, providerEventId: {not:null},
    thread: { tenantId: scope.tenantId, targetType: scope.targetType, targetId: scope.targetId },
  } satisfies Prisma.CommunicationMessageWhereInput;
  const row = await db.communicationMessage.findFirst({
    where: { ...where, id },
    select: { fromAddress:true, messageIdHeader:true, threadId:true },
  });
  const sender = normalizeCommunicationRecipientEmail(row?.fromAddress);
  const parent = safeRecordParent(row?.messageIdHeader);
  if (!row?.threadId || !sender || sender !== row.fromAddress || !parent ||
      (row.messageIdHeader !== parent && row.messageIdHeader !== parent.slice(1,-1))) return null;
  const matching = await db.communicationMessage.findMany({
    where: { ...where, threadId: row.threadId, messageIdHeader: { in: [parent, parent.slice(1,-1)] } },
    take: 2, select: { id: true },
  });
  return matching.length === 1 && matching[0]?.id === id ? {parent, sender, threadId:row.threadId} : null;
}

export async function requireRecordReplySource(db: MessageReader, scope: Scope,
  id: string | undefined, recipients: readonly string[]) {
  if (id === undefined) return null;
  const source = recipients.length === 1 ? await readRecordReplySource(db,scope,id) : null;
  if (!source || source.sender !== recipients[0]) {
    throw new CommunicationServiceError("INVALID_INPUT", "Diese Antwort ist nicht mehr möglich. Bitte den Verlauf neu laden.");
  }
  return source;
}

type Snapshot = {inReplyTo?:string|null; references?:unknown};
export function matchesRecordParent(row: Snapshot, parent: string | null) {
  return parent === null ? row.inReplyTo == null && row.references == null :
    row.inReplyTo === parent && safeRecordParent(parent) === parent &&
      Array.isArray(row.references) && row.references.length === 1 && row.references[0] === parent;
}

export function recordParentWhere(parent: string | null): Prisma.CommunicationMessageWhereInput {
  return parent === null ? {inReplyTo:null} : {inReplyTo:parent, references:{equals:[parent]}};
}
