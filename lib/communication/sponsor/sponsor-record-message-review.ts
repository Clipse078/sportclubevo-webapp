import "server-only";
import { requireRecordAttachmentIds } from "@/lib/communication/record-delivery-plan";
import { prisma } from "@/lib/db/prisma";
import { assertTenantId, CommunicationServiceError } from "@/lib/communication/errors";
import { MAX_EMAIL_BODY_LENGTH, MAX_EMAIL_SUBJECT_LENGTH } from "@/lib/communication/constants";
import { INBOX_REPLY_PERMISSIONS } from "@/lib/communication/inbox/authorization";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import { requireSponsorAudienceSelect } from "@/lib/sponsoring/sponsor-authorization";
import { validateOutboundAttachmentSelection } from "@/lib/communication/attachment-service";
import { SPONSOR_CONTEXT_MAX_EXPLICIT_RECIPIENTS } from "@/lib/communication/sponsor/sponsor-context-recipient-selection";

import { resolveSponsorRecordRecipients } from "@/lib/communication/sponsor/sponsor-record-recipient-evidence";
import { containsReplyRoute } from "../record-route-privacy";

export type SponsorRecordMessageReviewInput = {
  /** Actor and tenant MUST come from authenticated server context, not request JSON. */
  tenantId: string;
  tenantKey: string;
  actorUserId: string;
  sponsorOrganisationId: string;
  selectedEmails: readonly string[];
  subject: string;
  bodyText: string;
  attachmentIds: readonly string[];
};

function normalizeMessageContent(input: SponsorRecordMessageReviewInput) {
  if (typeof input.subject !== "string" || /[\p{Cc}\p{Cf}]/u.test(input.subject) ||
      typeof input.bodyText !== "string" || /\x00/.test(input.bodyText)) {
    throw new CommunicationServiceError("INVALID_INPUT", "Nachrichteninhalt ist ungültig.");
  }
  const subject = input.subject.trim();
  const bodyText = input.bodyText.replace(/\r\n/g, "\n").trim();
  if (containsReplyRoute(subject) || containsReplyRoute(bodyText) ||
      !subject || subject.length > MAX_EMAIL_SUBJECT_LENGTH ||
      !bodyText || bodyText.length > MAX_EMAIL_BODY_LENGTH) {
    throw new CommunicationServiceError("INVALID_INPUT", "Betreff oder Nachricht fehlt oder ist zu lang.");
  }
  return { subject, bodyText };
}

/**
 * Read-only review for a future record-message dispatch. No writes, no
 * transport, no personal mailbox requirement, no implied permission grant.
 * Does NOT accept client evidence and is NOT a persisted send authorization.
 * A real dispatch must re-run validation at reservation and delivery,
 * confirm sender/reply routing readiness and reserve immutable per-recipient
 * attempts before any provider call.
 */
export async function reviewSponsorRecordMessage(
  input: SponsorRecordMessageReviewInput,
  // Internal reservation and claim callers only: ownership and exact batch associations
  // MUST instead be revalidated inside a serializable transaction. Public
  // text-only review action cannot forward this option.
  options?: { deferAttachmentValidationToReservation: true },
) {
  const tenantId = assertTenantId(input.tenantId);
  const actorUserId = input.actorUserId.trim();
  if (!actorUserId || !input.tenantKey || !input.sponsorOrganisationId) {
    throw new CommunicationServiceError("SEND_FORBIDDEN", "Kein gültiger Vereinskontext.");
  }

  const member = await prisma.tenantMembership.findFirst({
    where: { tenantId, userId: actorUserId, isActive: true,
      tenant: { key: input.tenantKey, status: "ACTIVE" }, user: { isActive: true } },
    select: { id: true },
  });
  if (!member) throw new CommunicationServiceError("TENANT_FORBIDDEN", "Kein aktiver Vereinszugang.");
  const [sponsorAccess, effective] = await Promise.all([
    requireSponsorAudienceSelect({ tenantId, tenantKey: input.tenantKey, userId: actorUserId }),
    getRequestEffectivePermissions(actorUserId, tenantId),
  ]);
  if (!sponsorAccess.canManageSponsorData || !INBOX_REPLY_PERMISSIONS.some(permission =>
      effective.tenant.includes(permission) || effective.platform.includes(permission))) {
    throw new CommunicationServiceError("SEND_FORBIDDEN", "Kein Zugriff auf den Nachrichtenversand.");
  }
  const content = normalizeMessageContent(input);
  if (!Array.isArray(input.selectedEmails) || !input.selectedEmails.length ||
      input.selectedEmails.length > SPONSOR_CONTEXT_MAX_EXPLICIT_RECIPIENTS || !Array.isArray(input.attachmentIds)) {
    throw new CommunicationServiceError("INVALID_INPUT", "Bitte Empfänger und Anhänge prüfen.");
  }

  const evidence = await resolveSponsorRecordRecipients(prisma, {
    tenantId, targetId: input.sponsorOrganisationId, selectedEmails: input.selectedEmails,
  });
  if (!evidence || evidence.targetId !== input.sponsorOrganisationId) throw new CommunicationServiceError("TARGET_NOT_FOUND", "Aktiver Sponsor nicht gefunden.");
  const { selection } = evidence;
  if (selection.kind === "REJECTED") {
    return { kind: "REJECTED" as const, reason: selection.reason };
  }
  const attachmentIds = options?.deferAttachmentValidationToReservation
    ? requireRecordAttachmentIds(input.attachmentIds)
    : await validateOutboundAttachmentSelection({
      tenantId, actorUserId, attachmentIds: [...input.attachmentIds],
    });
  return {
    kind: "REVIEWED" as const, tenantId, targetType: "SPONSOR_ORGANISATION" as const,
    targetId: evidence.targetId, actorUserId, ...content, recipients: selection.recipients, attachmentIds,
  };
}

