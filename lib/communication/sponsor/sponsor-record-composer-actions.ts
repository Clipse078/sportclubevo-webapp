"use server";

import type { Prisma } from "@prisma/client";
import { normalizeCommunicationRecipientEmail } from "@/lib/communication/known-email-candidates";
import { auth } from "@/auth";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { prisma } from "@/lib/db/prisma";
import { MAX_EMAIL_BODY_LENGTH, MAX_EMAIL_SUBJECT_LENGTH } from "@/lib/communication/constants";
import { SPONSOR_CONTEXT_MAX_EXPLICIT_RECIPIENTS } from "@/lib/communication/sponsor/sponsor-context-recipient-selection";
import { hasSponsorRecordSendAuthority } from "@/lib/communication/sponsor/sponsor-record-delivery-guard";
import { readSponsorRecordRecipientEvidence } from "@/lib/communication/sponsor/sponsor-record-recipient-evidence";
import { reviewSponsorRecordMessage } from "@/lib/communication/sponsor/sponsor-record-message-review";

const denied = { ok: false as const, message: "Keine Berechtigung für Nachrichten auf diesem Profil." };
const unavailable = { ok: false as const, message: "Nachrichtenprüfung nicht verfügbar. Bitte erneut versuchen." };
const invalid = { ok: false as const, message: "Bitte Empfänger, Betreff und Nachricht prüfen." };
const safeId = (raw: unknown): raw is string => typeof raw === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(raw);

async function resolveScope(rawSponsorId: unknown) {
  if (!safeId(rawSponsorId)) return null;
  const session = await auth();
  const user = session?.user;
  if (!user?.id || user.isImpersonating || (user.effectiveUserId && user.effectiveUserId !== user.id)) return null;
  const actorUserId = user.id;
  const tenant = await getActiveTenant();
  if (!tenant || user.activeTenantId !== tenant.id) return null;
  return { tenantId: tenant.id, tenantKey: tenant.key, actorUserId, targetId: rawSponsorId };
}

// Only the authenticated record importer creates these ids. Require the
// provider receipt and the exact tenant + sponsor thread on every lookup.
// This is a draft constraint, never a provider send authorization.
const validSource = (id: unknown): id is string =>
  typeof id === "string" && /^record-inbound-[a-f0-9]{64}$/.test(id);
async function replySender(tx: Prisma.TransactionClient, scope: {tenantId:string; targetId:string}, id: string) {
  const source = await tx.communicationMessage.findFirst({
    where: {
      id, tenantId:scope.tenantId, channel:"EMAIL", direction:"INBOUND", status:"RECEIVED",
      provider:"resend", providerMessageId:{not:null}, providerEventId:{not:null},
      thread:{tenantId:scope.tenantId, targetType:"SPONSOR_ORGANISATION", targetId:scope.targetId},
    },
    select:{fromAddress:true},
  });
  const sender = normalizeCommunicationRecipientEmail(source?.fromAddress);
  return sender && sender === source?.fromAddress ? sender : null;
}

/** On-demand approved candidate list. No provider, no writes or mailbox access. */
export async function loadSponsorMessageRecipientsAction(sponsorId: unknown, replyToMessageId?: unknown) {
  if (replyToMessageId !== undefined && !validSource(replyToMessageId)) return invalid;
  try {
    const scope = await resolveScope(sponsorId);
    if (!scope) return denied;
    return await prisma.$transaction(async tx => {
      if (!await hasSponsorRecordSendAuthority(tx, scope)) return denied;
      const evidence = await readSponsorRecordRecipientEvidence(tx, scope);
      if (!evidence || evidence.targetId !== scope.targetId) return denied;
      if (!evidence.completeServerCandidateEvidence) {
        return { ok: false as const, message: "Zu viele Kontakte für eine sichere Auswahl. Bitte Kontaktliste prüfen." };
      }
      const sender = replyToMessageId === undefined ? null : await replySender(tx, scope, replyToMessageId);
      if (replyToMessageId !== undefined && !sender) return denied;
      // Never expose linked-person or opted-out addresses even if another
      // duplicate company/billing source exists. Names come from scoped
      // eligible sponsor contacts, never a separate Person record.
      const eligible = evidence.candidates.filter(candidate => !candidate.sources.some(source =>
        source.kind === "CONTACT" && (source.linkedPerson || source.commercialEmailOptOut)));
      return {
        ok: true as const,
        candidates: eligible.filter(candidate => !sender || candidate.email === sender).map(candidate => ({ email: candidate.email,
          labels: [...new Set(candidate.sources.map(source => source.label))] })),
        excludedCount: sender ? 0 : evidence.candidates.length - eligible.length,
      };
    }, { isolationLevel: "Serializable" });
  } catch {
    // Never serialize DB errors, user data or internal role details.
    return unavailable;
  }
}

/** Text-only draft review. Not a send authorization, persistence or provider operation. */
export async function reviewSponsorMessageAction(raw: unknown) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return invalid;
  const input = raw as Record<string, unknown>;
  const { replyToMessageId } = input;
  if (Object.keys(input).some(key => !["sponsorId","selectedEmails","subject","bodyText","replyToMessageId"].includes(key)) ||
      !safeId(input.sponsorId) || typeof input.subject !== "string" || input.subject.length > MAX_EMAIL_SUBJECT_LENGTH ||
      typeof input.bodyText !== "string" || input.bodyText.length > MAX_EMAIL_BODY_LENGTH ||
      !Array.isArray(input.selectedEmails) || !input.selectedEmails.length ||
      input.selectedEmails.length > SPONSOR_CONTEXT_MAX_EXPLICIT_RECIPIENTS ||
      input.selectedEmails.some(email => typeof email !== "string" || email.length > 320)) return invalid;
  try {
    const selectedEmails = input.selectedEmails;
    if (replyToMessageId !== undefined && (!validSource(replyToMessageId) || selectedEmails.length !== 1)) return invalid;
    const scope = await resolveScope(input.sponsorId);
    if (!scope) return denied;
    // Recheck exact role in a fresh transaction before reading any recipients.
    const permitted = await prisma.$transaction(async tx => {
      if (!await hasSponsorRecordSendAuthority(tx, scope)) return false;
      if (replyToMessageId === undefined) return true;
      const sender = await replySender(tx, scope, replyToMessageId);
      return !!sender && sender === selectedEmails[0];
    }, {isolationLevel:"Serializable"});
    if (!permitted) return denied;
    const reviewed = await reviewSponsorRecordMessage({
      tenantId: scope.tenantId, tenantKey: scope.tenantKey, actorUserId: scope.actorUserId,
      sponsorOrganisationId: scope.targetId, selectedEmails: input.selectedEmails,
      subject: input.subject, bodyText: input.bodyText, attachmentIds: [],
    });
    if (reviewed.kind !== "REVIEWED") {
      return { ok: false as const, message: "Empfängerauswahl ist nicht mehr gültig. Bitte Adressen neu laden." };
    }
    return {
      ok: true as const, recipients: reviewed.recipients.map(recipient => recipient.email),
      subject: reviewed.subject, bodyText: reviewed.bodyText,
    };
  } catch {
    return unavailable;
  }
}

/** Bound record id is still untrusted and is authorized by the same review. */
export async function reviewSponsorRecordDraftAction(sponsorId: unknown, draft: unknown) {
  if (!draft || typeof draft !== "object" || Array.isArray(draft) ||
      Object.keys(draft).some(key => !["selectedEmails","subject","bodyText","replyToMessageId"].includes(key))) return invalid;
  return reviewSponsorMessageAction({ ...draft, sponsorId });
}
