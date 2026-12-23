import type { CommunicationCenterContextKind, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { inboxConversationAfter } from "@/lib/communication/inbox/conversation-scope";

export const CONTEXT_EMAIL_HISTORY_PAGE_SIZE = 20;

export type ContextEmailHistoryScope = {
  tenantId: string;
  contextKind: CommunicationCenterContextKind;
  contextId: string;
};

/**
 * Shared read projection on the existing Communication Center. The calling
 * domain adapter MUST authorize the active user for both the concrete record
 * and shared inbox before invoking this function. No API endpoint accepts
 * arbitrary context kinds or passes a client-supplied tenant into this query.
 *
 * Exact explicit association only, never sender/subject/contact matching.
 * Exclude conversations associated with another record of the same kind;
 * mixed-recipient campaign records do not become a contextual mailbox.
 * Keep archived threads, exclude trash and private SCE conversations.
 */
export async function listAuthorizedContextEmailHistory(
  scope: ContextEmailHistoryScope,
  cursor?: string,
) {
  const where: Prisma.CommunicationCenterConversationWhereInput = {
    tenantId: scope.tenantId,
    channel: "EMAIL",
    mailboxId: { not: null },
    mailbox: { is: { tenantId: scope.tenantId } },
    mailboxOrganization: { not: "TRASHED" },
    contextLinks: {
      some: { tenantId: scope.tenantId, contextKind: scope.contextKind, contextId: scope.contextId },
      none: {
        OR: [
          { tenantId: { not: scope.tenantId } },
          { contextKind: scope.contextKind, contextId: { not: scope.contextId } },
        ],
      },
    },
  };

  let after: Prisma.CommunicationCenterConversationWhereInput = {};
  if (cursor) {
    const anchor = await prisma.communicationCenterConversation.findFirst({
      where: { ...where, id: cursor },
      select: { id: true, lastMessageAt: true },
    });
    if (!anchor) return { items: [], nextCursor: null };
    after = inboxConversationAfter(anchor);
  }
  const rows = await prisma.communicationCenterConversation.findMany({
    where: { ...where, ...after },
    orderBy: [{ lastMessageAt: "desc" }, { id: "desc" }],
    take: CONTEXT_EMAIL_HISTORY_PAGE_SIZE + 1,
    select: {
      id: true, subject: true, mailboxId: true, lastMessageAt: true,
      status: true, mailboxOrganization: true,
      mailbox: { select: { emailAddress: true } },
      messages: {
        where: { tenantId: scope.tenantId, direction: { in: ["INBOUND", "OUTBOUND"] } },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 1,
        select: {
          mailboxId: true, direction: true, status: true, fromAddress: true,
          fromDisplayName: true, toAddresses: true, receivedAt: true, sentAt: true,
          _count: { select: { attachmentLinks: true } },
        },
      },
    },
  });
  const items = rows.slice(0, CONTEXT_EMAIL_HISTORY_PAGE_SIZE);
  return {
    items: items.map(({ mailboxId, messages, ...row }) => ({
      ...row,
      latestMessage: messages[0]?.mailboxId === mailboxId ? messages[0] : null,
    })),
    nextCursor: rows.length > CONTEXT_EMAIL_HISTORY_PAGE_SIZE ? items.at(-1)?.id ?? null : null,
  };
}
