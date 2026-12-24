import { prisma } from "@/lib/db/prisma";
import { normalizeCommunicationRecipientEmail } from "@/lib/communication/known-email-candidates";
import { normalizeStrictInternetMessageId } from "@/lib/email/reply-headers";
import { retrieveResendMessageIdentity, type ResendMessageIdentity } from "@/lib/email/resend-message-identity";

export type ReconcileOutboundIdentityResult = "RECONCILED" | "ALREADY_IDENTIFIED" | "NOT_ELIGIBLE" | "NOT_AVAILABLE" | "MISMATCH" | "CONFLICT";

/**
 * Separate reconciliation of an already accepted recipient-specific outbound
 * Communication Center message. No send/retry or status change occurs here.
 * The caller is an internal worker, not an exposed HTTP route. Scope by stored
 * tenant/message ID; provider response must agree with the immutable envelope.
 *
 * Only our legacy/local placeholder may be replaced. Keep existing tenantwide
 * uniqueness until a reviewed mailbox-scoped migration permits duplicate
 * Message-IDs in separate mailbox copies; never merge on collision.
 */
export async function reconcileAcceptedOutboundMessageIdentity(
  input: { tenantId: string; messageId: string },
  retrieve: (providerMessageId: string) => Promise<ResendMessageIdentity | null> = retrieveResendMessageIdentity,
): Promise<ReconcileOutboundIdentityResult> {
  const message = await prisma.communicationCenterMessage.findFirst({
    where: {
      id: input.messageId, tenantId: input.tenantId, direction: "OUTBOUND", status: "SENT",
      providerMessageId: { not: null }, mailboxId: { not: null },
      mailbox: { is: { tenantId: input.tenantId } },
      conversation: { is: { tenantId: input.tenantId, channel: "EMAIL" } },
    },
    select: {
      id: true, providerMessageId: true, messageIdHeader: true, mailboxId: true,
      fromAddress: true, toAddresses: true, ccAddresses: true, mailbox: { select: { emailAddress: true } },
      conversation: { select: { mailboxId: true } },
    },
  });
  if (!message?.providerMessageId || !message.mailbox || !message.mailboxId || message.conversation.mailboxId !== message.mailboxId) return "NOT_ELIGIBLE";
  const localId = message.messageIdHeader;
  if (!localId || !/^<comm-center\.\d+\.[a-z0-9]+@sportclubevo\.local>$/.test(localId)) return "ALREADY_IDENTIFIED";

  const from = normalizeCommunicationRecipientEmail(message.fromAddress);
  const mailbox = normalizeCommunicationRecipientEmail(message.mailbox.emailAddress);
  const to = Array.isArray(message.toAddresses) && message.toAddresses.length === 1 && typeof message.toAddresses[0] === "string"
    ? normalizeCommunicationRecipientEmail(message.toAddresses[0]) : null;
  if (!from || !to || !mailbox || from !== mailbox || (message.ccAddresses != null && (!Array.isArray(message.ccAddresses) || message.ccAddresses.length !== 0))) return "MISMATCH";

  let identity: ResendMessageIdentity | null;
  try { identity = await retrieve(message.providerMessageId); } catch { return "NOT_AVAILABLE"; }
  if (!identity) return "NOT_AVAILABLE";
  const verifiedId = normalizeStrictInternetMessageId(identity.internetMessageId);
  if (!verifiedId || /@sportclubevo\.local>$/i.test(verifiedId) || identity.providerMessageId !== message.providerMessageId ||
      identity.fromAddress !== from || identity.toAddress !== to) return "MISMATCH";
  const collision = await prisma.communicationCenterMessage.findFirst({
    where: { tenantId: input.tenantId, messageIdHeader: verifiedId, id: { not: message.id } },
    select: { id: true },
  });
  if (collision) return "CONFLICT";
  try {
    const result = await prisma.communicationCenterMessage.updateMany({
      where: {
        id: message.id, tenantId: input.tenantId, mailboxId: message.mailboxId,
        status: "SENT", direction: "OUTBOUND", providerMessageId: message.providerMessageId,
        messageIdHeader: localId,
      },
      data: { messageIdHeader: verifiedId },
    });
    return result.count === 1 ? "RECONCILED" : "CONFLICT";
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") return "CONFLICT";
    throw error;
  }
}
