import type { CommunicationCenterContextKind, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { mapCommunicationCenterMessageForClient } from "@/lib/communication/inbox/conversation-detail-client-dto";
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
function contextEmailHistoryWhere(scope: ContextEmailHistoryScope): Prisma.CommunicationCenterConversationWhereInput {
  return {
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
}

export async function listAuthorizedContextEmailHistory(scope: ContextEmailHistoryScope, cursor?: string) {
  const where = contextEmailHistoryWhere(scope);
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
          _count: { select: { attachmentLinks: { where: { tenantId: scope.tenantId, attachment: { is: { tenantId: scope.tenantId } } } } } },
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

/** Bounded read-only thread; caller must use the same domain authorization as the list. */
export async function getAuthorizedContextEmailThread(
  scope: ContextEmailHistoryScope, conversationId: string, beforeMessageId?: string,
) {
  const contextWhere = contextEmailHistoryWhere(scope);
  const conversation = await prisma.communicationCenterConversation.findFirst({
    where: { ...contextWhere, id: conversationId },
    select: { id: true, subject: true, status: true, mailboxId: true },
  });
  if (!conversation?.mailboxId) return null;

  const where: Prisma.CommunicationCenterMessageWhereInput = {
    tenantId: scope.tenantId, conversationId: conversation.id,
    mailboxId: conversation.mailboxId,
    direction: { in: ["INBOUND", "OUTBOUND"] },
    conversation: { is: contextWhere },
  };
  if (beforeMessageId) {
    const anchor = await prisma.communicationCenterMessage.findFirst({
      where: { ...where, id: beforeMessageId },
      select: { id: true, createdAt: true },
    });
    if (!anchor) return null;
    where.OR = [
      { createdAt: { lt: anchor.createdAt } },
      { createdAt: anchor.createdAt, id: { lt: anchor.id } },
    ];
  }
  const rows = await prisma.communicationCenterMessage.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: CONTEXT_EMAIL_HISTORY_PAGE_SIZE + 1,
    include: {
      attachmentLinks: {
        where: { tenantId: scope.tenantId, attachment: { is: { tenantId: scope.tenantId } } },
        orderBy: { sortOrder: "asc" },
        include: { attachment: true },
      },
    },
  });
  const page = rows.slice(0, CONTEXT_EMAIL_HISTORY_PAGE_SIZE);
  return {
    id: conversation.id,
    subject: conversation.subject,
    status: conversation.status,
    messages: page.slice().reverse().map(mapCommunicationCenterMessageForClient),
    beforeMessageId: rows.length > CONTEXT_EMAIL_HISTORY_PAGE_SIZE ? page.at(-1)?.id ?? null : null,
  };
}
