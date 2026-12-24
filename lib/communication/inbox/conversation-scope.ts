import type { Prisma } from "@prisma/client";

/**
 * Shared visibility boundary for the existing Communication Center.
 * The caller must already have inbox access for this tenant. EMAIL retains
 * the existing shared mailbox policy; SCE messages require participation.
 * Domain-context inboxes must additionally enforce their resource policy.
 */
export function inboxConversationVisibility(input: {
  tenantId: string;
  userId: string;
}): Prisma.CommunicationCenterConversationWhereInput {
  return {
    tenantId: input.tenantId,
    OR: [
      { channel: "EMAIL" },
      { channel: "SCE", participants: { some: { tenantId: input.tenantId, userId: input.userId } } },
    ],
  };
}

/** The continuation predicate must match both descending orderBy keys. */
export function inboxConversationAfter(anchor: {
  id: string;
  lastMessageAt: Date;
}): Prisma.CommunicationCenterConversationWhereInput {
  return {
    OR: [
      { lastMessageAt: { lt: anchor.lastMessageAt } },
      { lastMessageAt: anchor.lastMessageAt, id: { lt: anchor.id } },
    ],
  };
}
