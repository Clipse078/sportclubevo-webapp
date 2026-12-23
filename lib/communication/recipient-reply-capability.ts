import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { normalizeCommunicationRecipientEmail } from "@/lib/communication/known-email-candidates";
import type { CommunicationThreadRecord } from "@/lib/communication/thread-service";
import { normalizeRecipientReplyMailbox } from "@/lib/communication/recipient-reply-address";
export { newRecipientReplyAddress, parseRecipientReplyAddress } from "@/lib/communication/recipient-reply-address";

export async function resolveRecipientReplyThread(input: {
  address: string; fromAddress: string | null; provider: string;
}, db: Pick<Prisma.TransactionClient, "communicationMessage"|"sponsorOrganisation"> = prisma): Promise<CommunicationThreadRecord | null> {
  if (input.provider !== "resend" || !input.fromAddress) return null;
  const sender = normalizeRecipientReplyMailbox(input.fromAddress);
  if (!sender) return null;
  const matches = await db.communicationMessage.findMany({
    where: {
      replyToAddress: input.address,
      direction: "OUTBOUND",
      channel: "EMAIL",
      status: { in: ["SENT", "DELIVERED"] },
      provider: "resend",
      providerMessageId: { not: null },
      sentAt: { not: null },
      thread: { targetType: "SPONSOR_ORGANISATION", tenant: {status:"ACTIVE"} },
    },
    select: {
      tenantId: true, threadId: true, toAddresses: true,
      thread: {
        select: { id: true, tenantId: true, targetType: true, targetId: true, inboundReplyToken: true, createdByUserId: true, createdAt: true, updatedAt: true },
      },
    },
    take: 2,
  });
  // Never guess if a capability is duplicated, the delivery was not recorded,
  // or multiple recipients were included in the originating message.
  if (matches.length !== 1) return null;
  const row = matches[0];
  if (row.thread.tenantId !== row.tenantId || row.thread.id !== row.threadId ||
      row.thread.targetType !== "SPONSOR_ORGANISATION" ||
      !Array.isArray(row.toAddresses) || row.toAddresses.length !== 1 ||
      typeof row.toAddresses[0] !== "string" ||
      normalizeCommunicationRecipientEmail(row.toAddresses[0]) !== sender) return null;
  const sponsor = await db.sponsorOrganisation.findFirst({
    where: { id: row.thread.targetId, tenantId: row.tenantId },
    select: { id: true },
  });
  return sponsor ? row.thread : null;
}

