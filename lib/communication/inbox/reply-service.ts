import { resolvedPublicationPurposeBlock } from "@/lib/communication/preferences/resolved-publication-purpose";
import {
  CommunicationCenterMessageDirection,
  CommunicationCenterMessageStatus,
} from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { getRuntimeEnvironment } from "@/lib/env";
import { assertCurrentInboxReplyPermission } from "@/lib/communication/inbox/reply-permission";

import { inboxConversationVisibility } from "@/lib/communication/inbox/conversation-scope";
import { assertReplyIdempotencyOwner } from "@/lib/communication/inbox/reply-idempotency";
import { normalizeCommunicationRecipientEmail } from "@/lib/communication/known-email-candidates";
import { CommunicationCenterError } from "@/lib/communication/inbox/errors";
import { evaluatePlatformEmailReadiness } from "@/lib/communication/platform-email/email-readiness-service";
import { resolveTenantEmailSender } from "@/lib/communication/email-sender-service";
import { sendOutboundEmail, OutboundEmailTransportError } from "@/lib/email/outbound-email-transport";
import { plainTextToSafeHtml } from "@/lib/communication/outbound-email-service";
import { normalizeEmailAddress, normalizeInternetMessageId } from "@/lib/communication/inbox/message-id";
import { buildReplyReferences } from "@/lib/communication/inbox/threading-service";
import { recordCommunicationCenterAudit } from "@/lib/communication/inbox/inbox-audit";
import { reactivateCommunicationCenterConversationToInboxOnReply } from "@/lib/communication/inbox/mailbox-organization-service";
import { assertConversationAllowsReplies } from "@/lib/communication/direct/direct-message-service";
import {
  attachSelectionToCommunicationCenterMessage,
  loadCommunicationCenterMessageAttachmentsForDelivery,
} from "@/lib/communication/attachment-service";
import type { MailAttachment } from "@/lib/email/mailer";

export type ReplyToConversationResult = {
  messageId: string;
  status: CommunicationCenterMessageStatus;
  providerMessageId: string | null;
  deliveryError: string | null;
};

/** A status check cannot reserve a reply or call the email provider. */
export async function getCommunicationCenterReplyAttemptStatus(input: {
  tenantId: string;
  conversationId: string;
  actorUserId: string;
  idempotencyKey: string;
}): Promise<{ status: "NOT_RECORDED" } | Pick<ReplyToConversationResult, "messageId" | "status">> {
  await assertCurrentInboxReplyPermission(input.tenantId, input.actorUserId);
  const message = await prisma.communicationCenterMessage.findFirst({
    where: {
      tenantId: input.tenantId,
      conversationId: input.conversationId,
      createdByUserId: input.actorUserId,
      direction: CommunicationCenterMessageDirection.OUTBOUND,
      outboundIdempotencyKey: input.idempotencyKey,
      conversation: inboxConversationVisibility({ tenantId: input.tenantId, userId: input.actorUserId }),
    },
    select: { id: true, status: true },
  });
  return message ? { messageId: message.id, status: message.status } : { status: "NOT_RECORDED" };
}

function buildOutboundMessageId(): string {
  const token = `${Date.now()}.${Math.random().toString(36).slice(2, 10)}`;
  return `<comm-center.${token}@sportclubevo.local>`;
}

function changedReplyTarget() {
  return new CommunicationCenterError(
    "REPLY_TARGET_CHANGED",
    "Bitte die aktuelle Bezugsnachricht und den Empfänger erneut prüfen.",
  );
}

async function assertReviewedEmailReplyTarget(input: {
  tenantId: string; conversationId: string; actorUserId: string;
  mailboxId: string; senderAddress: string; inboundId: string; recipientAddress: string;
  linkedRoot: { id: string; updatedAt: Date } | null;
}) {
  const { tenantId, conversationId, actorUserId, mailboxId, linkedRoot } = input;
  const [conversation] = await Promise.all([
    prisma.communicationCenterConversation.findFirst({
      where: {
        id: conversationId, tenantId, channel: "EMAIL", mailboxId, repliesAllowed: true,
        mailboxOrganization: { not: "TRASHED" }, mailbox: { tenantId, status: "ACTIVE" },
        platformCommunicationId: linkedRoot?.id ?? null,
        ...(linkedRoot ? { platformCommunication: { tenantId, repliesAllowed: true, updatedAt: linkedRoot.updatedAt } } : {}),
      },
      select: {
        mailbox: { select: { emailAddress: true } },
        messages: {
          where: { tenantId, direction: CommunicationCenterMessageDirection.INBOUND },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 1,
          select: { id: true, mailboxId: true, fromAddress: true },
        },
      },
    }),
    assertCurrentInboxReplyPermission(tenantId, actorUserId),
  ]);
  const latest = conversation?.messages[0];
  if (!latest || latest.id !== input.inboundId || latest.mailboxId !== mailboxId ||
      normalizeEmailAddress(conversation?.mailbox?.emailAddress) !== input.senderAddress ||
      normalizeCommunicationRecipientEmail(latest.fromAddress) !== input.recipientAddress) {
    throw changedReplyTarget();
  }
}

export async function replyToCommunicationCenterConversation(input: {
  tenantId: string;
  conversationId: string;
  actorUserId: string;
  bodyText: string;
  idempotencyKey: string;
  includePersonalSignature?: boolean;
  attachmentIds?: readonly string[];
  expectedInboundMessageId?: string;
}): Promise<ReplyToConversationResult> {
  await assertCurrentInboxReplyPermission(input.tenantId, input.actorUserId);
  const attachmentIds = [...new Set((input.attachmentIds ?? []).filter(Boolean))];
  let bodyText = input.bodyText.trim();
  if (!bodyText && attachmentIds.length === 0) {
    throw new CommunicationCenterError("INVALID_INPUT", "Nachrichtentext ist erforderlich.");
  }
  const conversation = await prisma.communicationCenterConversation.findFirst({
    where: {
      ...inboxConversationVisibility({ tenantId: input.tenantId, userId: input.actorUserId }),
      id: input.conversationId,
    },
    include: {
      mailbox: { select: { tenantId: true, emailAddress: true } },
      // The latest message may be our own outgoing reply. Only an actual
      // inbound message can supply the existing inbound-thread reply target.
      messages: {
        where: { tenantId: input.tenantId, direction: CommunicationCenterMessageDirection.INBOUND },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 1,
        select: { id: true, mailboxId: true, direction: true, fromAddress: true, messageIdHeader: true, references: true },
      },
    },
  });
  if (!conversation) {
    throw new CommunicationCenterError("NOT_FOUND", "Konversation nicht gefunden.");
  }

  async function findExistingReply() {
    const existing = await prisma.communicationCenterMessage.findFirst({
      where: {
        tenantId: input.tenantId,
        outboundIdempotencyKey: input.idempotencyKey,
      },
    });
    if (!existing) return null;
    assertReplyIdempotencyOwner(existing, input);
    return {
      messageId: existing.id,
      status: existing.status,
      providerMessageId: existing.providerMessageId,
      deliveryError: existing.deliveryError,
    };
  }

  const existing = await findExistingReply();
  if (existing) return existing;

  if (getRuntimeEnvironment().isAcceptance) {
    throw new CommunicationCenterError("OUTBOUND_DISABLED", "Versand auf STAGE gesperrt.");
  }
  const replyPolicy = await assertConversationAllowsReplies({
    tenantId: input.tenantId,
    conversationId: conversation.id,
  });
  if (!replyPolicy.repliesAllowed) {
    throw new CommunicationCenterError("REPLIES_DISABLED", "Antworten sind für diese Nachricht deaktiviert.");
  }
  if (replyPolicy.channel !== conversation.channel) throw changedReplyTarget();
  if (conversation.channel === "EMAIL" && (conversation.mailboxOrganization === "TRASHED" ||
      !input.expectedInboundMessageId || conversation.messages[0]?.id !== input.expectedInboundMessageId)) {
    throw changedReplyTarget();
  }

  const { applyPersonalSignatureToOutbound, personalSignatureFreezeJson } = await import(
    "@/lib/communication/personal-signature/personal-signature-service"
  );
  const { renderEmailBodyHtmlFromFreeze } = await import(
    "@/lib/communication/personal-signature/signature-email-delivery"
  );
  const { loadSignatureCidMailAttachments } = await import(
    "@/lib/communication/personal-signature/signature-email-delivery"
  );
  let signatureFreeze: Awaited<ReturnType<typeof applyPersonalSignatureToOutbound>>["freeze"] = null;
  try {
    const applied = await applyPersonalSignatureToOutbound({
      tenantId: input.tenantId,
      userId: input.actorUserId,
      messageBody: bodyText,
      includePersonalSignature: input.includePersonalSignature,
    });
    bodyText = applied.bodyText;
    signatureFreeze = applied.freeze;
  } catch (error) {
    if (error instanceof Error && error.message === "BODY_WITH_SIGNATURE_TOO_LONG") {
      throw new CommunicationCenterError("INVALID_INPUT", "Nachricht ist zu lang.");
    }
    throw error;
  }

  if (replyPolicy.channel === "SCE") {
    const { replyToSceDirectConversation } = await import(
      "@/lib/communication/direct/direct-reply-service"
    );
    const sceResult = await replyToSceDirectConversation({ ...input, bodyText });
    return {
      messageId: sceResult.messageId,
      status: sceResult.status,
      providerMessageId: null,
      deliveryError: null,
    };
  }

  const lastInbound = conversation.messages[0];
  const recipientAddress = normalizeCommunicationRecipientEmail(lastInbound?.fromAddress);
  if (!lastInbound || lastInbound.direction !== CommunicationCenterMessageDirection.INBOUND || !recipientAddress) {
    throw new CommunicationCenterError("INVALID_STATE", "Kein Empfänger für Antwort gefunden.");
  }
  if (!conversation.mailboxId || conversation.mailbox?.tenantId !== input.tenantId ||
      lastInbound.mailboxId !== conversation.mailboxId) {
    throw new CommunicationCenterError("INVALID_STATE", "Die Nachricht gehört nicht zu diesem Postfach.");
  }

  const linkedCommunication = conversation.platformCommunicationId
    ? await prisma.platformCommunication.findFirst({
        where: {
          id: conversation.platformCommunicationId,
          tenantId: input.tenantId,
        },
        select: {
          id: true,
          updatedAt: true,
          emailSenderIdentityId: true,
          emailSenderDisplayNameSnapshot: true,
          emailSenderAddressSnapshot: true,
          emailSenderSource: true,
          orchestrationMetaJson: true,
          audienceSpecJson: true,
        },
      })
    : null;

  if (conversation.platformCommunicationId && !linkedCommunication) throw changedReplyTarget();
  const blockedPurpose = await resolvedPublicationPurposeBlock(input.tenantId, linkedCommunication?.orchestrationMetaJson, linkedCommunication?.audienceSpecJson);
  if (blockedPurpose) throw new CommunicationCenterError("REPLIES_DISABLED", blockedPurpose.message);

  const explicitSenderId =
    linkedCommunication?.emailSenderIdentityId ??
    (linkedCommunication?.orchestrationMetaJson &&
    typeof linkedCommunication.orchestrationMetaJson === "object"
      ? (linkedCommunication.orchestrationMetaJson as Record<string, unknown>).emailSenderIdentityId
      : null);

  const readiness = await evaluatePlatformEmailReadiness(input.tenantId, {
    senderIdentityId: typeof explicitSenderId === "string" ? explicitSenderId : null,
  });
  if (!readiness.ready) {
    throw new CommunicationCenterError(
      "EMAIL_NOT_READY",
      readiness.reasons[0] ?? "E-Mail-Versand ist nicht bereit.",
    );
  }

  const { resolveDeliveryEmailSender } = await import(
    "@/lib/communication/sender-identity/delivery-email-sender-service"
  );
  const deliverySender = linkedCommunication
    ? await resolveDeliveryEmailSender({
        tenantId: input.tenantId,
        emailSenderIdentityId: linkedCommunication.emailSenderIdentityId,
        emailSenderDisplayNameSnapshot: linkedCommunication.emailSenderDisplayNameSnapshot,
        emailSenderAddressSnapshot: linkedCommunication.emailSenderAddressSnapshot,
        emailSenderSource: linkedCommunication.emailSenderSource,
      })
    : null;

  const sender =
    deliverySender?.ok === true
      ? {
          displayName: deliverySender.sender.displayName,
          emailAddress: deliverySender.sender.emailAddress,
          formattedFrom: deliverySender.sender.formattedFrom,
        }
      : await resolveTenantEmailSender(input.tenantId);
  const mailboxAddress = conversation.mailbox
    ? normalizeEmailAddress(conversation.mailbox.emailAddress)
    : null;
  const senderAddress = normalizeEmailAddress(sender.emailAddress);
  if (!mailboxAddress || !senderAddress || mailboxAddress !== senderAddress) {
    throw new CommunicationCenterError(
      "SENDER_MAILBOX_MISMATCH",
      "Absender-Konfiguration stimmt nicht mit dem Postfach überein.",
    );
  }

  const inReplyTo =
    normalizeInternetMessageId(lastInbound.messageIdHeader) ??
    normalizeInternetMessageId(conversation.threadRootMessageId);
  const references = buildReplyReferences(
    Array.isArray(lastInbound.references)
      ? (lastInbound.references as string[])
      : [],
    inReplyTo,
  );
  const outboundMessageId = buildOutboundMessageId();
  const subject = conversation.subject?.startsWith("Re:")
    ? conversation.subject
    : `Re: ${conversation.subject ?? "(Kein Betreff)"}`;

  await assertCurrentInboxReplyPermission(input.tenantId, input.actorUserId);
  await reactivateCommunicationCenterConversationToInboxOnReply({
    tenantId: input.tenantId,
    conversationId: conversation.id,
  });

  const htmlBody =
    signatureFreeze != null
      ? renderEmailBodyHtmlFromFreeze({
          messageBodyText: signatureFreeze.messageBodyText,
          signaturePlainText: signatureFreeze.plainTextFallback,
          freeze: signatureFreeze,
        })
      : plainTextToSafeHtml(bodyText || " ");

  const conversationId = conversation.id;
  const mailboxId = conversation.mailboxId;
  function reserveReply() {
    return prisma.communicationCenterMessage.create({
      data: {
        tenantId: input.tenantId,
        conversationId,
        mailboxId,
        direction: CommunicationCenterMessageDirection.OUTBOUND,
        status: CommunicationCenterMessageStatus.SENDING,
        messageIdHeader: outboundMessageId,
        inReplyTo,
        references,
        fromAddress: senderAddress,
        fromDisplayName: sender.displayName,
        toAddresses: [recipientAddress],
        subject,
        bodyText: bodyText || " ",
        bodyHtmlSanitized: htmlBody,
        personalSignatureFreezeJson: personalSignatureFreezeJson(signatureFreeze),
        outboundIdempotencyKey: input.idempotencyKey,
        createdByUserId: input.actorUserId,
      },
    });
  }

  let draft: Awaited<ReturnType<typeof reserveReply>>;
  try {
    draft = await reserveReply();
  } catch (error) {
    // The unique key also serializes two requests which both missed the initial lookup.
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
      const concurrent = await findExistingReply();
      if (concurrent) return concurrent;
    }
    throw error;
  }

  const auditReply = (
    action: string,
    metadata: Record<string, unknown> = {},
    outcome?: "SUCCESS" | "FAILURE",
  ) =>
    recordCommunicationCenterAudit({
      tenantId: input.tenantId,
      actorUserId: input.actorUserId,
      action,
      outcome,
      targetType: "CommunicationCenterConversation",
      targetId: conversation.id,
      metadata: { messageId: draft.id, ...metadata },
    });

  let providerMessageId: string;
  let transportStarted = false;
  try {
    if (attachmentIds.length > 0) {
      await attachSelectionToCommunicationCenterMessage({
        tenantId: input.tenantId,
        actorUserId: input.actorUserId,
        messageId: draft.id,
        attachmentIds,
      });
    }

    await auditReply("communication.inbox.reply.initiated");

    let mailAttachments: MailAttachment[] | undefined;
    if (attachmentIds.length > 0) {
      try {
        const loaded = await loadCommunicationCenterMessageAttachmentsForDelivery({
          tenantId: input.tenantId,
          messageId: draft.id,
        });
        mailAttachments = loaded.map((item) => ({
          filename: item.filename,
          content: item.content,
          contentType: item.contentType,
        }));
      } catch {
        throw new CommunicationCenterError(
          "ATTACHMENT_UNAVAILABLE",
          "Ein Anhang konnte nicht für den Versand geladen werden.",
        );
      }
    }

    if (signatureFreeze) {
      try {
        const inline = await loadSignatureCidMailAttachments({
          tenantId: input.tenantId,
          freeze: signatureFreeze,
        });
        mailAttachments = [...(mailAttachments ?? []), ...inline];
      } catch {
        throw new CommunicationCenterError(
          "ATTACHMENT_UNAVAILABLE",
          "Signatur-Logo konnte nicht für den Versand geladen werden.",
        );
      }
    }

    await assertReviewedEmailReplyTarget({
      tenantId: input.tenantId, actorUserId: input.actorUserId, conversationId, mailboxId,
      senderAddress, inboundId: lastInbound.id, recipientAddress, linkedRoot: linkedCommunication,
    });
    transportStarted = true;
    const transport = await sendOutboundEmail({
      from: sender.formattedFrom,
      requireExactFrom: true,
      replyThread: { inReplyTo, references },
      to: recipientAddress,
      subject,
      text: bodyText || " ",
      html: htmlBody,
      idempotencyKey: input.idempotencyKey,
      attachments: mailAttachments,
    });

    providerMessageId = transport.messageId;
  } catch (error) {
    const transportCode = error instanceof OutboundEmailTransportError ? error.code : null;
    // Configuration and attachment validation happen before any provider request.
    const knownPreflightFailure = transportCode === "NOT_CONFIGURED" || transportCode === "ATTACHMENT_TOO_LARGE";
    if (transportStarted && !knownPreflightFailure) {
      // A timeout or dropped connection may follow provider acceptance.
      await auditReply("communication.inbox.reply.unconfirmed", {
        code: transportCode ?? "TRANSPORT_UNCONFIRMED",
      }, "FAILURE");
      return {
        messageId: draft.id,
        status: CommunicationCenterMessageStatus.SENDING,
        providerMessageId: null,
        deliveryError: null,
      };
    }

    const deliveryError = transportCode ??
      (error instanceof CommunicationCenterError ? error.code : "REPLY_PREPARATION_FAILED");
    await prisma.communicationCenterMessage.update({
      where: { id: draft.id, tenantId: input.tenantId, conversationId: conversation.id },
      data: { status: CommunicationCenterMessageStatus.FAILED, deliveryError },
    });
    await auditReply("communication.inbox.reply.failed", { code: deliveryError }, "FAILURE");
    return {
      messageId: draft.id,
      status: CommunicationCenterMessageStatus.FAILED,
      providerMessageId: null,
      deliveryError,
    };
  }

  const sentAt = new Date();
  try {
    await prisma.communicationCenterMessage.update({
      where: { id: draft.id, tenantId: input.tenantId, conversationId: conversation.id },
      data: {
        status: CommunicationCenterMessageStatus.SENT,
        sentAt,
        providerMessageId,
        deliveryError: null,
      },
    });
  } catch {
    await auditReply("communication.inbox.reply.accepted_unrecorded", { providerMessageId }, "FAILURE");
    return {
      messageId: draft.id,
      status: CommunicationCenterMessageStatus.SENDING,
      providerMessageId: null,
      deliveryError: null,
    };
  }

  try {
    await prisma.communicationCenterConversation.update({
      where: { id: conversation.id, tenantId: input.tenantId },
      data: { lastMessageAt: sentAt, previewText: bodyText.slice(0, 280) },
    });
  } catch {
    // The message remains sent even if refreshing its conversation preview fails.
    await auditReply("communication.inbox.reply.preview_update_failed", {}, "FAILURE");
  }
  await auditReply("communication.inbox.reply.sent");

  return {
    messageId: draft.id,
    status: CommunicationCenterMessageStatus.SENT,
    providerMessageId,
    deliveryError: null,
  };
}
