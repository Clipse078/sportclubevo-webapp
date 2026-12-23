import type { CommunicationTargetType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { jsonAddressList } from "@/lib/communication/inbox/conversation-detail-client-dto";
import { toPublicCommunicationAttachment } from "@/lib/communication/attachment-public-dto";
import type { InboxConversationMessage } from "@/components/admin/communication/inbox/inbox-workspace-types";

export const RECORD_MESSAGE_PAGE_SIZE = 20;

/**
 * Shared record timeline for the existing Warteliste/registration message
 * persistence. Domain adapters MUST authorize the concrete record and actor
 * before calling. Never expose a general endpoint accepting arbitrary scope.
 */
export async function listAuthorizedRecordMessageHistory(scope: {
  tenantId: string;
  targetType: CommunicationTargetType;
  targetId: string;
}, beforeMessageId?: string): Promise<{
  messages: InboxConversationMessage[];
  beforeMessageId: string | null;
  invalidCursor: boolean;
}> {
  const where: Prisma.CommunicationMessageWhereInput = {
    tenantId: scope.tenantId,
    thread: { tenantId: scope.tenantId, targetType: scope.targetType, targetId: scope.targetId },
    channel: "EMAIL",
    status: { not: "DRAFT" },
  };
  if (beforeMessageId) {
    const anchor = await prisma.communicationMessage.findFirst({
      where: { ...where, id: beforeMessageId },
      select: { id: true, createdAt: true },
    });
    if (!anchor) return { messages: [], beforeMessageId: null, invalidCursor: true };
    where.OR = [
      { createdAt: { lt: anchor.createdAt } },
      { createdAt: anchor.createdAt, id: { lt: anchor.id } },
    ];
  }
  const rows = await prisma.communicationMessage.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: RECORD_MESSAGE_PAGE_SIZE + 1,
    select: {
      id: true, direction: true, status: true, subject: true, bodyText: true,
      fromAddress: true, toAddresses: true, sentAt: true, receivedAt: true, createdAt: true,
      attachmentLinks: {
        where: { tenantId: scope.tenantId, attachment: { is: { tenantId: scope.tenantId } } },
        orderBy: { sortOrder: "asc" },
        select: { attachment: { select: {
          id: true, sanitizedFilename: true, contentType: true, sizeBytes: true,
          lifecycleStatus: true, scanStatus: true,
        } } },
      },
    },
  });
  const page = rows.slice(0, RECORD_MESSAGE_PAGE_SIZE);
  return {
    invalidCursor: false,
    beforeMessageId: rows.length > RECORD_MESSAGE_PAGE_SIZE ? page.at(-1)?.id ?? null : null,
    messages: page.reverse().map(row => ({
      id: row.id, direction: row.direction, status: row.status, subject: row.subject,
      bodyText: row.bodyText, bodyHtmlSanitized: null, fromAddress: row.fromAddress,
      // Incoming To can contain a secret reply capability. The record already
      // provides the recipient context; never serialize the routing address.
      toAddresses: row.direction === "OUTBOUND" ? jsonAddressList(row.toAddresses) : null,
      sentAt: row.sentAt?.toISOString() ?? null, receivedAt: row.receivedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(), deliveryError: null,
      attachments: row.attachmentLinks.map(({ attachment }) =>
        toPublicCommunicationAttachment({ ...attachment, filename: attachment.sanitizedFilename })),
    })),
  };
}
