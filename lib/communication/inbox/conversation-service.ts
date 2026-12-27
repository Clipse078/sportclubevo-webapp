import {
  CommunicationCenterConversationStatus,
  CommunicationCenterMailboxOrganization,
  CommunicationCenterMessageDirection,
  type Prisma,
} from "@prisma/client";
import { inboxConversationVisibility, inboxConversationAfter } from "@/lib/communication/inbox/conversation-scope";
import type { InboxMailboxView } from "@/lib/communication/inbox/inbox-mailbox-constants";
import { assertNotTrashedForSharedOperationalMutation } from "@/lib/communication/inbox/mailbox-organization-service";
import { prisma } from "@/lib/db/prisma";
import { CommunicationCenterError } from "@/lib/communication/inbox/errors";
import { requestAuditIdentity, writeAuditRecord } from "@/lib/audit/log-action";
import { readLiveInboxOperations } from "@/lib/communication/inbox/reply-permission";
import {
  formatUserDisplayName,
  resolveInboxParticipantEmail,
  resolveInboxParticipantLabel,
} from "@/lib/communication/inbox/inbox-display";
import type { CommunicationCenterConversationDetailRecord } from "@/lib/communication/inbox/conversation-detail-client-dto";

export type InboxConversationFilter =
  | "ALL"
  | "UNREAD"
  | "ASSIGNED_TO_ME"
  | "UNASSIGNED"
  | "EMAIL";

function applyMailboxViewFilter(
  where: Prisma.CommunicationCenterConversationWhereInput,
  mailbox: InboxMailboxView,
): void {
  if (mailbox === "INBOX") {
    where.mailboxOrganization = CommunicationCenterMailboxOrganization.INBOX;
  } else if (mailbox === "ARCHIVE") {
    where.mailboxOrganization = CommunicationCenterMailboxOrganization.ARCHIVED;
  } else if (mailbox === "TRASH") {
    where.mailboxOrganization = CommunicationCenterMailboxOrganization.TRASHED;
  } else if (mailbox === "STARRED") {
    where.mailboxOrganization = {
      not: CommunicationCenterMailboxOrganization.TRASHED,
    };
  }
}

export async function listCommunicationCenterMailboxCounts(input: {
  tenantId: string;
  userId: string;
}): Promise<Record<InboxMailboxView, number>> {
  const visibility = inboxConversationVisibility(input);
  const [inbox, archive, trash, starred] = await Promise.all([
    prisma.communicationCenterConversation.count({
      where: {
        ...visibility,
        mailboxOrganization: CommunicationCenterMailboxOrganization.INBOX,
      },
    }),
    prisma.communicationCenterConversation.count({
      where: {
        ...visibility,
        mailboxOrganization: CommunicationCenterMailboxOrganization.ARCHIVED,
      },
    }),
    prisma.communicationCenterConversation.count({
      where: {
        ...visibility,
        mailboxOrganization: CommunicationCenterMailboxOrganization.TRASHED,
      },
    }),
    prisma.communicationCenterConversation.count({
      where: {
        ...visibility,
        mailboxOrganization: { not: CommunicationCenterMailboxOrganization.TRASHED },
        readStates: { some: { userId: input.userId, starredAt: { not: null } } },
      },
    }),
  ]);
  return { INBOX: inbox, STARRED: starred, ARCHIVE: archive, TRASH: trash };
}

export async function listCommunicationCenterConversations(input: {
  tenantId: string;
  userId: string;
  mailbox?: InboxMailboxView;
  filter: InboxConversationFilter;
  search?: string;
  cursor?: string;
  limit?: number;
}) {
  const limit = Math.min(Math.max(input.limit ?? 30, 1), 100);
  const mailbox = input.mailbox ?? "INBOX";
  const where = inboxConversationVisibility(input);

  applyMailboxViewFilter(where, mailbox);

  const readStateAnd: Prisma.CommunicationCenterConversationWhereInput[] = [];
  if (mailbox === "STARRED") {
    readStateAnd.push({
      readStates: { some: { userId: input.userId, starredAt: { not: null } } },
    });
  }
  if (input.filter === "UNREAD") {
    readStateAnd.push({
      readStates: { none: { userId: input.userId, readAt: { not: null } } },
    });
  }
  if (readStateAnd.length === 1) {
    Object.assign(where, readStateAnd[0]);
  } else if (readStateAnd.length > 1) {
    where.AND = [...(Array.isArray(where.AND) ? where.AND : []), ...readStateAnd];
  }
  if (input.filter === "ASSIGNED_TO_ME") {
    where.assignedToUserId = input.userId;
  }
  if (input.filter === "UNASSIGNED") {
    where.assignedToUserId = null;
  }
  if (input.filter === "EMAIL") {
    where.mailboxId = { not: null };
  }
  if (input.search?.trim()) {
    where.searchText = { contains: input.search.trim(), mode: "insensitive" };
  }
  if (input.cursor) {
    // Cursor IDs are retained for existing clients. Resolve the anchor only
    // within the caller's visibility boundary. Mutable search/read-state
    // filters must not prevent continuing past an otherwise visible anchor.
    const anchor = await prisma.communicationCenterConversation.findFirst({
      where: { ...inboxConversationVisibility(input), id: input.cursor },
      select: { id: true, lastMessageAt: true },
    });
    if (!anchor) return { items: [], nextCursor: null };
    where.AND = [
      ...(Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : []),
      inboxConversationAfter(anchor),
    ];
  }

  const rows = await prisma.communicationCenterConversation.findMany({
    where,
    orderBy: [{ lastMessageAt: "desc" }, { id: "desc" }],
    take: limit + 1,
    include: {
      readStates: { where: { userId: input.userId }, take: 1 },
      matchedPerson: {
        select: { id: true, firstName: true, lastName: true, displayName: true },
      },
      matchedSponsorContact: {
        select: { id: true, firstName: true, lastName: true },
      },
      assignedToUser: {
        select: { id: true, firstName: true, lastName: true },
      },
      messages: {
        where: { direction: CommunicationCenterMessageDirection.INBOUND },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { fromDisplayName: true, fromAddress: true },
      },
    },
  });

  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const nextCursor = hasMore ? items[items.length - 1]?.id ?? null : null;

  return {
    items: items.map((row) => {
      const latestInbound = row.messages[0] ?? null;
      return {
        id: row.id,
        subject: row.subject,
        previewText: row.previewText,
        status: row.status,
        lastMessageAt: row.lastMessageAt,
        assignedToUserId: row.assignedToUserId,
        assignedToDisplayName: row.assignedToUser
          ? formatUserDisplayName(row.assignedToUser)
          : null,
        contactMatchStatus: row.contactMatchStatus,
        matchedPersonId: row.matchedPersonId,
        matchedSponsorContactId: row.matchedSponsorContactId,
        participantLabel: resolveInboxParticipantLabel({
          matchedPerson: row.matchedPerson,
          matchedSponsorContact: row.matchedSponsorContact,
          latestInbound,
        }),
        participantEmail: resolveInboxParticipantEmail({ latestInbound }),
        unread: !row.readStates[0]?.readAt,
        starred: Boolean(row.readStates[0]?.starredAt),
        mailboxOrganization: row.mailboxOrganization,
      };
    }),
    nextCursor,
  };
}

export async function getCommunicationCenterConversationDetail(input: {
  tenantId: string;
  conversationId: string;
  userId: string;
}): Promise<CommunicationCenterConversationDetailRecord> {
  const conversation = await prisma.communicationCenterConversation.findFirst({
    where: {
      id: input.conversationId,
      ...inboxConversationVisibility(input),
    },
    include: {
      messages: {
        where: { tenantId: input.tenantId },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        include: {
          attachmentLinks: {
            where: { tenantId: input.tenantId, attachment: { tenantId: input.tenantId } },
            orderBy: { sortOrder: "asc" },
            include: { attachment: true },
          },
        },
      },
      contextLinks: true,
      readStates: { where: { userId: input.userId }, take: 1 },
      matchedPerson: {
        select: { id: true, firstName: true, lastName: true, displayName: true, email: true },
      },
      matchedSponsorContact: {
        select: { id: true, firstName: true, lastName: true, email: true },
      },
      assignedToUser: {
        select: { id: true, firstName: true, lastName: true },
      },
    },
  });
  if (!conversation) {
    throw new CommunicationCenterError("NOT_FOUND", "Konversation nicht gefunden.");
  }
  return conversation;
}

export async function markCommunicationCenterConversationRead(input: {
  tenantId: string;
  conversationId: string;
  userId: string;
}): Promise<void> {
  const conversation = await prisma.communicationCenterConversation.findFirst({
    where: { ...inboxConversationVisibility(input), id: input.conversationId },
    select: { id: true },
  });
  if (!conversation) {
    throw new CommunicationCenterError("NOT_FOUND", "Konversation nicht gefunden.");
  }

  await prisma.communicationCenterConversationReadState.upsert({
    where: {
      conversationId_userId: {
        conversationId: input.conversationId,
        userId: input.userId,
      },
    },
    create: {
      tenantId: input.tenantId,
      conversationId: input.conversationId,
      userId: input.userId,
      readAt: new Date(),
    },
    update: { readAt: new Date() },
  });
}

type ManageConversationInput = { tenantId: string; conversationId: string; actorUserId: string };

async function withManagedConversation(
  input: ManageConversationInput,
  mutate: (tx: Prisma.TransactionClient, conversation: { id: string; mailboxOrganization: CommunicationCenterMailboxOrganization; assignedToUserId: string | null; status: CommunicationCenterConversationStatus },
    auditIdentity: Awaited<ReturnType<typeof requestAuditIdentity>>) => Promise<void>,
) {
  const auditIdentity = await requestAuditIdentity(input);
  try {
    await prisma.$transaction(async tx => {
      if (!(await readLiveInboxOperations(input.tenantId, input.actorUserId, tx))?.canManage) {
        throw new CommunicationCenterError("FORBIDDEN", "Bearbeitung nicht erlaubt.");
      }
      const conversation = await tx.communicationCenterConversation.findFirst({
        where: { ...inboxConversationVisibility({ tenantId: input.tenantId, userId: input.actorUserId }), id: input.conversationId },
        select: { id: true, mailboxOrganization: true, assignedToUserId: true, status: true },
      });
      if (!conversation) {
        throw new CommunicationCenterError("NOT_FOUND", "Konversation nicht gefunden.");
      }
      assertNotTrashedForSharedOperationalMutation(conversation.mailboxOrganization);
      await mutate(tx, conversation, auditIdentity);
    }, { isolationLevel: "Serializable" });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error &&
        (error.code === "P2034" || error.code === "P2025")) {
      throw new CommunicationCenterError("CONFLICT", "Die Konversation oder Berechtigung wurde geändert. Bitte erneut öffnen.");
    }
    throw error;
  }
}

export async function assignCommunicationCenterConversation(input: ManageConversationInput & {
  assignedToUserId: string | null;
}): Promise<void> {
  await withManagedConversation(input, async (tx, conversation, identity) => {
    if (input.assignedToUserId) {
      // A current active membership is necessary, but not sufficient.
      // The destination must already have effective inbox read and access
      // to this specific conversation. Assignment never creates participation.
      const destination = await readLiveInboxOperations(input.tenantId, input.assignedToUserId, tx);
      if (!destination?.canView) {
        throw new CommunicationCenterError("FORBIDDEN", "Zuweisung an diese Person nicht erlaubt.");
      }
      const targetVisibility = await tx.communicationCenterConversation.findFirst({
        where: { ...inboxConversationVisibility({ tenantId: input.tenantId, userId: input.assignedToUserId }), id: conversation.id },
        select: { id: true },
      });
      if (!targetVisibility) {
        throw new CommunicationCenterError("FORBIDDEN", "Zuweisung an diese Person nicht erlaubt.");
      }
    }

    if (conversation.assignedToUserId === input.assignedToUserId) return;
    await tx.communicationCenterConversation.update({
      where: { ...inboxConversationVisibility({ tenantId: input.tenantId, userId: input.actorUserId }), id: conversation.id, mailboxOrganization: conversation.mailboxOrganization },
      data: {
        assignedToUserId: input.assignedToUserId,
        assignedByUserId: input.assignedToUserId ? input.actorUserId : null,
        assignedAt: input.assignedToUserId ? new Date() : null,
      },
    });
    await writeAuditRecord(tx, {
      ...identity, tenantId: input.tenantId,
      moduleKey: "communication", entityType: "CommunicationCenterConversation", entityId: conversation.id,
      action: "communication.inbox.conversation.assigned",
      beforeJson: { assignedToUserId: conversation.assignedToUserId },
      afterJson: { assignedToUserId: input.assignedToUserId },
    });
  });
}

export async function setCommunicationCenterConversationStatus(input: ManageConversationInput & {
  status: CommunicationCenterConversationStatus;
}): Promise<void> {
  await withManagedConversation(input, async (tx, conversation, identity) => {
    if (conversation.status === input.status) return;
    await tx.communicationCenterConversation.update({
      where: { ...inboxConversationVisibility({ tenantId: input.tenantId, userId: input.actorUserId }), id: conversation.id, mailboxOrganization: conversation.mailboxOrganization },
      data: { status: input.status },
    });
    await writeAuditRecord(tx, {
      ...identity, tenantId: input.tenantId,
      moduleKey: "communication", entityType: "CommunicationCenterConversation", entityId: conversation.id,
      action: input.status === CommunicationCenterConversationStatus.RESOLVED
        ? "communication.inbox.conversation.resolved" : "communication.inbox.conversation.reopened",
      beforeJson: { status: conversation.status },
      afterJson: { status: input.status },
    });
  });
}
