import {
  CommunicationCenterChannel,
  CommunicationCenterMessageDirection,
  CommunicationCenterMessageStatus,
  type Prisma,
} from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { parseInboundCenterEmailSource } from "@/lib/communication/inbox/mail-parser";
import type { InboundFetchedMessage } from "@/lib/communication/inbox/connector/types";
import { matchInboundSenderContact } from "@/lib/communication/inbox/contact-matching-service";
import {
  inboundAttachmentRowData,
  persistInboundCenterEmailAttachment,
} from "@/lib/communication/inbound-attachment-persistence";
import { CommunicationAttachmentValidationError } from "@/lib/communication/attachment-validation";
import { normalizeInternetMessageId } from "@/lib/communication/inbox/message-id";

export type IngestInboundMessageResult =
  | { kind: "INGESTED"; conversationId: string; messageId: string }
  | { kind: "DUPLICATE"; conversationId: string; messageId: string }
  | { kind: "FAILED"; retryable: boolean; code: string };

function buildSearchText(input: {
  subject: string | null;
  fromAddress: string;
  fromDisplayName: string | null;
  bodyText: string;
}): string {
  return [input.subject, input.fromDisplayName, input.fromAddress, input.bodyText]
    .filter(Boolean)
    .join("\n")
    .slice(0, 8000);
}

const duplicateSelect = {
  id: true,
  conversationId: true,
  mailboxId: true,
  conversation: { select: { tenantId: true, mailboxId: true, channel: true } },
} satisfies Prisma.CommunicationCenterMessageSelect;

function classifyDuplicate(
  row: Prisma.CommunicationCenterMessageGetPayload<{ select: typeof duplicateSelect }>,
  scope: { tenantId: string; mailboxId: string },
): IngestInboundMessageResult {
  if (row.mailboxId !== scope.mailboxId ||
      row.conversation.tenantId !== scope.tenantId ||
      row.conversation.mailboxId !== scope.mailboxId ||
      row.conversation.channel !== CommunicationCenterChannel.EMAIL) {
    // The old tenant-wide unique Message-ID cannot safely represent a second
    // receiving mailbox. Retain the IMAP receipt for retry after scoped migration;
    // never acknowledge it as a duplicate in another mailbox.
    return { kind: "FAILED", retryable: true, code: "INBOUND_MAILBOX_SCOPE_CONFLICT" };
  }
  return { kind: "DUPLICATE", conversationId: row.conversationId, messageId: row.id };
}

export async function ingestCommunicationCenterImapMessage(input: {
  tenantId: string;
  mailboxId: string;
  folderId: string;
  fetched: InboundFetchedMessage;
}): Promise<IngestInboundMessageResult> {
  try {
    const parsed = await parseInboundCenterEmailSource(input.fetched.rawSource);
    const uidValidity = BigInt(input.fetched.uidValidity);
    const imapUid = BigInt(input.fetched.uid);

    const existingByUid = await prisma.communicationCenterMessage.findFirst({
      where: {
        tenantId: input.tenantId,
        folderId: input.folderId,
        uidValidity,
        imapUid,
      },
      select: duplicateSelect,
    });
    if (existingByUid) return classifyDuplicate(existingByUid, input);

    if (parsed.messageIdHeader) {
      const existingByMessageId = await prisma.communicationCenterMessage.findFirst({
        where: { tenantId: input.tenantId, messageIdHeader: parsed.messageIdHeader },
        select: duplicateSelect,
      });
      if (existingByMessageId) return classifyDuplicate(existingByMessageId, input);
    }

    // IMAP provides no verified sender provenance at this boundary. Do not
    // use References, In-Reply-To or a subject as authority to join a prior
    // conversation. Preserve the raw metadata for triage. A receipt with no
    // Internet Message-ID gets its own deterministic thread key.
    const receiptRoot = `imap-receipt:${input.folderId}:${uidValidity}:${imapUid}`;
    const ownId = normalizeInternetMessageId(parsed.messageIdHeader);
    const threadRootMessageId = ownId ?? receiptRoot;

    const contactMatch = await matchInboundSenderContact(input.tenantId, parsed.fromAddress);

    const result = await prisma.$transaction(async (tx) => {
      const rootCollision = await tx.communicationCenterConversation.findFirst({
        where: { tenantId: input.tenantId, threadRootMessageId },
        select: { id: true },
      });
      // An orphaned or reserved root (including one belonging to another
      // context/mailbox) is not authorization. Keep this receipt separate.
      const conversation = await tx.communicationCenterConversation.create({
        data: {
          tenantId: input.tenantId,
          mailboxId: input.mailboxId,
          channel: CommunicationCenterChannel.EMAIL,
          subject: parsed.subject,
          threadRootMessageId: rootCollision ? receiptRoot : threadRootMessageId,
          previewText: parsed.bodyText.slice(0, 280),
          lastMessageAt: parsed.receivedAt,
          contactMatchStatus: contactMatch.status,
          matchedPersonId: contactMatch.matchedPersonId,
          matchedSponsorContactId: contactMatch.matchedSponsorContactId,
          searchText: buildSearchText(parsed),
        },
      });

      const message = await tx.communicationCenterMessage.create({
        data: {
          tenantId: input.tenantId,
          conversationId: conversation.id,
          mailboxId: input.mailboxId,
          folderId: input.folderId,
          direction: CommunicationCenterMessageDirection.INBOUND,
          status: CommunicationCenterMessageStatus.RECEIVED,
          imapUid,
          uidValidity,
          providerMessageKey: input.fetched.providerMessageKey,
          messageIdHeader: parsed.messageIdHeader,
          inReplyTo: parsed.inReplyTo,
          references: parsed.references,
          fromAddress: parsed.fromAddress,
          fromDisplayName: parsed.fromDisplayName,
          toAddresses: parsed.toAddresses,
          ccAddresses: parsed.ccAddresses,
          subject: parsed.subject,
          bodyText: parsed.bodyText,
          bodyHtmlSanitized: parsed.bodyHtmlSanitized,
          remoteImagesBlocked: true,
          receivedAt: parsed.receivedAt,
        },
      });

      await persistInboundAttachments(tx, {
        tenantId: input.tenantId,
        messageId: message.id,
        attachments: parsed.attachments,
      });

      return { conversationId: conversation.id, messageId: message.id };
    });

    return { kind: "INGESTED", ...result };
  } catch {
    // Parser, provider and database exceptions can contain private message data.
    return { kind: "FAILED", retryable: true, code: "INBOUND_INGEST_FAILED" };
  }
}

async function persistInboundAttachments(
  tx: Prisma.TransactionClient,
  input: {
    tenantId: string;
    messageId: string;
    attachments: Array<{
      filename: string;
      contentType: string;
      sizeBytes: number;
      buffer: Buffer;
    }>;
  },
): Promise<void> {
  let sortOrder = 0;
  for (const attachment of input.attachments) {
    let persisted;
    try {
      persisted = await persistInboundCenterEmailAttachment({
        tenantId: input.tenantId,
        messageId: input.messageId,
        attachment,
        sortOrder,
      });
    } catch (error) {
      if (
        error instanceof CommunicationAttachmentValidationError ||
        (error instanceof Error && error.message === "ATTACHMENT_SKIPPED")
      ) {
        continue;
      }
      throw error;
    }

    const attachmentRow = await tx.communicationAttachment.create({
      data: inboundAttachmentRowData({
        tenantId: input.tenantId,
        originalFilename: attachment.filename,
        persisted,
      }),
    });

    await tx.communicationCenterMessageAttachment.create({
      data: {
        tenantId: input.tenantId,
        messageId: input.messageId,
        attachmentId: attachmentRow.id,
        sortOrder,
      },
    });
    sortOrder += 1;
  }
}

export function isOutboundSentFolderDuplicate(input: {
  tenantId: string;
  messageIdHeader: string | null;
}): boolean {
  return Boolean(normalizeInternetMessageId(input.messageIdHeader));
}
