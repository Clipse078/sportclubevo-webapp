import { resolvedPublicationPurposeBlock } from "@/lib/communication/preferences/resolved-publication-purpose";
import {
  CommunicationCenterMessageDirection,
  CommunicationCenterMessageStatus,
  PlatformCommunicationKind,
} from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { getRuntimeEnvironment } from "@/lib/env";
import { assertReplyIdempotencyOwner } from "@/lib/communication/inbox/reply-idempotency";
import { assertCurrentInboxReplyPermission } from "@/lib/communication/inbox/reply-permission";
import { CommunicationCenterError } from "@/lib/communication/inbox/errors";

import { assertConversationAllowsReplies } from "@/lib/communication/direct/direct-message-service";
import { recordCommunicationCenterAudit } from "@/lib/communication/inbox/inbox-audit";
import { plainTextToSafeHtml } from "@/lib/communication/outbound-email-service";
import { singleRecipientAudienceSpec } from "@/lib/communication/direct/direct-audience-spec";
import { resolveCommunicationRecipientsForDispatch } from "@/lib/communication/platform/recipient-resolution/resolve-recipients";
import { buildCampaignPublishSnapshotCreateMany } from "@/lib/communication/sponsor/publish-recipient-snapshot-data";
import { resolvePersonIdForUser } from "@/lib/teams/team-document-auth";
import { MAX_TEAM_COMMUNICATION_BODY_LENGTH } from "@/lib/communication/team/team-communication-constants";
export type DirectSceReplyResult = {
  messageId: string;
  status: CommunicationCenterMessageStatus;
};

function changedReplyAudience() {
  return new CommunicationCenterError(
    "REPLY_AUDIENCE_CHANGED",
    "Der Empfängerkreis hat sich geändert. Bitte eine neue Nachricht öffnen.",
  );
}

export async function replyToSceDirectConversation(input: {
  tenantId: string;
  conversationId: string;
  actorUserId: string;
  bodyText: string;
  idempotencyKey: string;
}): Promise<DirectSceReplyResult> {
  if (getRuntimeEnvironment().isAcceptance) {
    throw new CommunicationCenterError("OUTBOUND_DISABLED", "Versand auf STAGE gesperrt.");
  }
  await assertCurrentInboxReplyPermission(input.tenantId, input.actorUserId);
  const bodyText = input.bodyText.trim();
  if (!bodyText) {
    throw new CommunicationCenterError("INVALID_INPUT", "Nachrichtentext ist erforderlich.");
  }
  if (bodyText.length > MAX_TEAM_COMMUNICATION_BODY_LENGTH) {
    throw new CommunicationCenterError("INVALID_INPUT", "Nachricht ist zu lang.");
  }

  const { repliesAllowed, channel } = await assertConversationAllowsReplies({
    tenantId: input.tenantId,
    conversationId: input.conversationId,
  });

  if (repliesAllowed === false || channel !== "SCE") {
    throw new CommunicationCenterError(
      "REPLIES_DISABLED",
      "Antworten sind für diese Nachricht deaktiviert.",
    );
  }

  const participant = await prisma.communicationCenterConversationParticipant.findFirst({
    where: {
      conversationId: input.conversationId,
      userId: input.actorUserId,
      tenantId: input.tenantId,
    },
    select: { id: true },
  });
  if (!participant) {
    throw new CommunicationCenterError("FORBIDDEN", "Kein Zugriff auf diese Konversation.");
  }

  const conversation = await prisma.communicationCenterConversation.findFirst({
    where: { id: input.conversationId, tenantId: input.tenantId },
    select: {
      id: true, matchedPersonId: true, mailboxOrganization: true,
      platformCommunication: { select: {
        id: true, tenantId: true, repliesAllowed: true, createdByUserId: true, senderPersonId: true,
        conversationId: true, subject: true, orchestrationMetaJson: true, audienceSpecJson: true, updatedAt: true,
      } },
    },
  });
  if (!conversation?.platformCommunication || conversation.platformCommunication.tenantId !== input.tenantId ||
      conversation.mailboxOrganization === "TRASHED") {
    throw new CommunicationCenterError("INVALID_STATE", "Konversation ist nicht antwortbar.");
  }

  const root = conversation.platformCommunication;
  if (root.repliesAllowed === false) {
    throw new CommunicationCenterError(
      "REPLIES_DISABLED",
      "Antworten sind für diese Nachricht deaktiviert.",
    );
  }

  async function findExisting() {
    const existing = await prisma.communicationCenterMessage.findFirst({
      where: { tenantId: input.tenantId, outboundIdempotencyKey: input.idempotencyKey },
    });
    if (!existing) return null;
    assertReplyIdempotencyOwner(existing, input);
    return { messageId: existing.id, status: existing.status };
  }
  const existing = await findExisting();
  if (existing) return existing;
  const blockedPurpose = await resolvedPublicationPurposeBlock(input.tenantId, root.orchestrationMetaJson, root.audienceSpecJson);
  if (blockedPurpose) throw new CommunicationCenterError("REPLIES_DISABLED", blockedPurpose.message);

  const matchedPersonId = conversation.matchedPersonId;
  if (!matchedPersonId) {
    throw new CommunicationCenterError("INVALID_STATE", "Empfänger nicht gefunden.");
  }

  const counterpartyPersonId =
    input.actorUserId === root.createdByUserId
      ? matchedPersonId
      : root.senderPersonId;
  if (!counterpartyPersonId) {
    throw new CommunicationCenterError("INVALID_STATE", "Gesprächspartner nicht gefunden.");
  }

  const senderPersonId = await resolvePersonIdForUser(input.actorUserId, input.tenantId);
  const audience = singleRecipientAudienceSpec(counterpartyPersonId);
  const contextRef = { kind: "DIRECT" as const, tenantId: input.tenantId };

  const dispatch = await resolveCommunicationRecipientsForDispatch(
    {
      tenantId: input.tenantId,
      senderActor: { userId: input.actorUserId },
      audience,
      context: contextRef,
      channel: "IN_APP",
      category: "CLUB_OPERATIONAL",
      mode: "DISPATCH",
    },
    root.id,
  );

  const fingerprint = dispatch.core.metadata.audienceFingerprint;
  const publishSnapshots = await buildCampaignPublishSnapshotCreateMany({
    tenantId: input.tenantId,
    communicationId: root.id,
    audience,
    audienceFingerprint: fingerprint,
    resolvedAt: dispatch.core.metadata.resolvedAt,
    deliveryTargets: dispatch.pipeline.deliveryTargets,
    emailChannelEnabled: false,
    emailTransportReady: false,
  });
  const eligibleRecipients = new Set(publishSnapshots.deliveryUserIds.filter(id => id !== input.actorUserId));
  if (!eligibleRecipients.size || publishSnapshots.externalCount > 0) throw changedReplyAudience();

  const sentAt = new Date();
  const { tenantId, actorUserId } = input;
  let message;
  try {
    message = await prisma.$transaction(async tx => {
      await assertCurrentInboxReplyPermission(tenantId, actorUserId, tx);
      const thread = await tx.communicationCenterConversation.findFirst({
        where: {
          id: conversation.id, tenantId, channel: "SCE", repliesAllowed: true, matchedPersonId,
          mailboxOrganization: { not: "TRASHED" },
          platformCommunication: { id: root.id, tenantId, repliesAllowed: true, updatedAt: root.updatedAt },
        },
        select: {
          mailboxOrganization: true,
          participants: { where: { tenantId }, select: { userId: true, user: { select: {
            isActive: true,
            tenantMemberships: { where: { tenantId, isActive: true, tenant: { status: "ACTIVE" } }, select: { id: true }, take: 1 },
          } } } },
        },
      });
      if (!thread?.participants.some(row => row.userId === actorUserId)) {
        throw new CommunicationCenterError("FORBIDDEN", "Antwort nicht erlaubt.");
      }
      const recipients = thread.participants.filter(row => row.userId !== actorUserId);
      if (recipients.length !== eligibleRecipients.size || recipients.some(row => !eligibleRecipients.has(row.userId)) ||
          thread.participants.some(row => !row.user.isActive || !row.user.tenantMemberships.length)) {
        throw changedReplyAudience();
      }

      const replyCommunication = await tx.platformCommunication.create({
        data: {
          tenantId, conversationId: root.conversationId, kind: PlatformCommunicationKind.MESSAGE,
          status: "PUBLISHED", publishedAt: sentAt, audienceFingerprint: fingerprint, contextRef, senderPersonId,
          subject: root.subject, bodyText, audienceSpecJson: audience, repliesAllowed: true,
          replyToCommunicationId: root.id, orchestrationMetaJson: root.orchestrationMetaJson ?? undefined,
          createdByUserId: actorUserId,
        },
        select: { id: true },
      });
      await tx.platformCommunicationRecipientSnapshot.createMany({
        data: publishSnapshots.createManyData.filter(snap => snap.deliveryUserId && eligibleRecipients.has(snap.deliveryUserId))
          .map(snap => ({ ...snap, communicationId: replyCommunication.id })),
        skipDuplicates: true,
      });
      const created = await tx.communicationCenterMessage.create({
        data: {
          tenantId, conversationId: conversation.id, direction: CommunicationCenterMessageDirection.OUTBOUND,
          status: CommunicationCenterMessageStatus.SENT, bodyText, bodyHtmlSanitized: plainTextToSafeHtml(bodyText), sentAt,
          outboundIdempotencyKey: input.idempotencyKey, createdByUserId: actorUserId,
        },
        select: { id: true, status: true },
      });
      await tx.communicationCenterConversation.update({
        where: { id: conversation.id, tenantId },
        data: {
          lastMessageAt: sentAt, previewText: bodyText.slice(0, 280),
          ...(thread.mailboxOrganization === "ARCHIVED" ? { mailboxOrganization: "INBOX" } : {}),
        },
      });
      return created;
    }, { isolationLevel: "Serializable" });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && ["P2002", "P2034"].includes(String(error.code))) {
      await assertCurrentInboxReplyPermission(tenantId, actorUserId);
      const competing = await findExisting();
      if (competing) return competing;
      throw changedReplyAudience();
    }
    throw error;
  }

  await recordCommunicationCenterAudit({
    tenantId: input.tenantId,
    actorUserId: input.actorUserId,
    action: "communication.inbox.reply.sent",
    targetType: "CommunicationCenterConversation",
    targetId: conversation.id,
    metadata: { messageId: message.id, channel: "SCE" },
  });

  return { messageId: message.id, status: message.status };
}
