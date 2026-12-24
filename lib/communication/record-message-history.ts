import type { CommunicationTargetType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { jsonAddressList } from "@/lib/communication/inbox/conversation-detail-client-dto";
import { toPublicCommunicationAttachment } from "@/lib/communication/attachment-public-dto";
import { readLegacyCommunicationAttachments } from "@/lib/communication/attachment-metadata";
import { MAX_COMMUNICATION_ATTACHMENTS_PER_MESSAGE } from "@/lib/communication/attachment-constants";
import { sanitizeWorkspaceFilename } from "@/lib/workspace/upload-types";
import type { InboxConversationMessage, InboxConversationMessageAttachment } from "@/components/admin/communication/inbox/inbox-workspace-types";

export const RECORD_MESSAGE_PAGE_SIZE = 20;

// Clients can quote Reply-To in text, forwarded subject lines or filenames.
// Remove the opaque local part even if the domain was omitted or URL encoded.
function hideReplyRoute(value:string) {
  return value.replace(/reply(?:\+|%2b)sce2-[a-f0-9]{48}(?:(?:@|%40)[a-z0-9.-]+)?/gi,"[Antwortadresse]");
}

/** Show receipt metadata without granting access to provider identifiers, URLs
 * or bytes. Until the provider import binds actual canonical links, these
 * rows are never actionable. Only a bounded metadata projection is returned.
 */
function unimportedRecordAttachments(messageId: string, raw: unknown): InboxConversationMessageAttachment[] {
  if (!Array.isArray(raw)) return [];
  const limit = MAX_COMMUNICATION_ATTACHMENTS_PER_MESSAGE;
  const items = readLegacyCommunicationAttachments(raw.slice(0, limit));
  const seen = new Set<string>();
  const unique = items.filter(item => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
  const result: InboxConversationMessageAttachment[] = unique.map((item, index) => ({
    id: `metadata:${messageId}:${index}`,
    filename: sanitizeWorkspaceFilename(hideReplyRoute(item.filename ?? "Anhang").replace(/\p{Cf}/gu, "")).slice(0, 200),
    contentType: "application/octet-stream",
    sizeBytes: item.size,
    downloadAvailable: false,
    previewAvailable: false,
    unavailableReason: "Datei noch nicht importiert",
  }));
  if (raw.length > limit) result.push({
    id: `metadata:${messageId}:more`, filename: "Weitere Anhangsangaben",
    contentType: "application/octet-stream", sizeBytes: null,
    downloadAvailable: false, previewAvailable: false,
    unavailableReason: "Nicht vollständig importiert",
  });
  return result;
}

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
      fromAddress: true, toAddresses: true, sentAt: true, receivedAt: true, createdAt: true, attachments: true,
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
      id: row.id, direction: row.direction, status: row.status, subject: row.subject == null ? null : hideReplyRoute(row.subject),
      bodyText: row.bodyText == null ? null : hideReplyRoute(row.bodyText), bodyHtmlSanitized: null,
      fromAddress: row.fromAddress == null ? null : hideReplyRoute(row.fromAddress),
      // Incoming To can contain a secret reply capability. The record already
      // provides the recipient context; never serialize the routing address.
      toAddresses: row.direction === "OUTBOUND" ? jsonAddressList(row.toAddresses) : null,
      sentAt: row.sentAt?.toISOString() ?? null, receivedAt: row.receivedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(), deliveryError: null,
      // Canonical linked files remain authoritative. Do not duplicate raw
      // provider metadata alongside successfully linked files.
      attachments: row.attachmentLinks.length ? row.attachmentLinks.map(({ attachment }) => {
        const file = toPublicCommunicationAttachment({ ...attachment, filename: hideReplyRoute(attachment.sanitizedFilename) });
        if (scope.targetType === "SPONSOR_ORGANISATION" && attachment.scanStatus !== "CLEAN") {
          file.downloadAvailable = false;
          file.previewAvailable = false;
          file.unavailableReason = attachment.scanStatus === "PENDING" ? "Sicherheitsprüfung ausstehend" : "Anhang gesperrt";
        }
        return file;
      }) :
        row.direction === "INBOUND" ? unimportedRecordAttachments(row.id, row.attachments) : [],
    })),
  };
}
