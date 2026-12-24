import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { normalizeCommunicationRecipientEmail } from "@/lib/communication/known-email-candidates";
import type { CommunicationThreadRecord } from "@/lib/communication/thread-service";
import { isRecordDeliveryAttemptId } from "./record-delivery-plan";
import { normalizeRecipientReplyMailbox, parseRecipientReplyAddress } from "@/lib/communication/recipient-reply-address";
export { newRecipientReplyAddress, parseRecipientReplyAddress } from "@/lib/communication/recipient-reply-address";

export async function resolveRecipientReplyThread(input: {
  address: string; fromAddress: string | null; provider: string;
}, db: Pick<Prisma.TransactionClient, "communicationMessage"|"sponsorOrganisation"> = prisma): Promise<Pick<CommunicationThreadRecord,"id"|"tenantId"|"targetType"|"targetId"> | null> {
  if (input.provider !== "resend" || !input.fromAddress) return null;
  const route = parseRecipientReplyAddress([input.address]);
  if (route.kind !== "CAPABILITY" || route.address !== input.address) return null;
  const sender = normalizeRecipientReplyMailbox(input.fromAddress);
  if (!sender) return null;
  const matches = await db.communicationMessage.findMany({
    // Check uniqueness before eligibility. A draft, another tenant, or an
    // unrelated historical row with the same route must cause ambiguity.
    // Fetch neither body nor subject nor the legacy thread reply secret.
    where: { replyToAddress: route.address },
    select: {
      id: true, tenantId: true, threadId: true, toAddresses: true,
      direction: true, channel: true, status: true, provider: true,
      providerMessageId: true, sentAt: true,
      thread: { select: { id: true, tenantId: true, targetType: true, targetId: true } },
    },
    take: 2,
  });
  // Never guess if a capability is duplicated, the delivery was not recorded,
  // or multiple recipients were included in the originating message.
  if (matches.length !== 1) return null;
  const row = matches[0];
  if (!isRecordDeliveryAttemptId(row.id) || row.provider !== "resend" ||
      row.direction !== "OUTBOUND" || row.channel !== "EMAIL" ||
      (row.status !== "SENT" && row.status !== "DELIVERED") ||
      !row.sentAt || !row.providerMessageId || !/^[A-Za-z0-9_-]{1,128}$/.test(row.providerMessageId) ||
      row.thread.tenantId !== row.tenantId || row.thread.id !== row.threadId ||
      row.thread.targetType !== "SPONSOR_ORGANISATION" ||
      !Array.isArray(row.toAddresses) || row.toAddresses.length !== 1 ||
      typeof row.toAddresses[0] !== "string" ||
      normalizeCommunicationRecipientEmail(row.toAddresses[0]) !== sender) return null;
  const sponsor = await db.sponsorOrganisation.findFirst({
    where: { id: row.thread.targetId, tenantId: row.tenantId, tenant: {status:"ACTIVE"} },
    select: { id: true },
  });
  return sponsor?.id === row.thread.targetId ? row.thread : null;
}

