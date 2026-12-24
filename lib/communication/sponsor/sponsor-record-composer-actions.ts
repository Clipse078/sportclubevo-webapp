"use server";

import { MAX_COMMUNICATION_ATTACHMENTS_PER_MESSAGE } from "@/lib/communication/attachment-constants";
import { RECORD_MESSAGE_PAGE_SIZE, recordPageRevision, recordAttachmentScope } from "@/lib/communication/record-message-history";
import type { Prisma } from "@prisma/client";
import { isNativeReplySourceId, readRecordReplySource } from "@/lib/communication/record-reply-source";
import { auth } from "@/auth";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { prisma } from "@/lib/db/prisma";
import { MAX_EMAIL_BODY_LENGTH, MAX_EMAIL_SUBJECT_LENGTH } from "@/lib/communication/constants";
import { SPONSOR_CONTEXT_MAX_EXPLICIT_RECIPIENTS } from "@/lib/communication/sponsor/sponsor-context-recipient-selection";
import { hasSponsorRecordSendAuthority, hasSponsorRecordViewAuthority } from "@/lib/communication/sponsor/sponsor-record-delivery-guard";
import { readSponsorRecordRecipientEvidence } from "@/lib/communication/sponsor/sponsor-record-recipient-evidence";
import { reviewSponsorRecordMessage } from "@/lib/communication/sponsor/sponsor-record-message-review";
import { containsReplyRoute, hideReplyRoute } from "../record-route-privacy";

const denied = { ok: false as const, accessDenied: true as const, message: "Keine Berechtigung für Nachrichten auf diesem Profil." };
const unavailable = { ok: false as const, message: "Nachrichtenprüfung nicht verfügbar. Bitte erneut versuchen." };
const unavailableReply = { ok: false as const, message: "Diese Nachricht kann nicht sicher zugeordnet werden. Bitte eine neue Nachricht verfassen." };
const invalid = { ok: false as const, message: "Bitte Empfänger, Betreff und Nachricht prüfen." };
const safeId = (raw: unknown): raw is string => typeof raw === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(raw);

// The rendering identity only narrows a new request. It can never supply
// authority. Reject an old tab after an account or active club change.
type RenderIdentity = {tenantId: string; actorUserId: string};
async function resolveScope(expected: RenderIdentity, rawSponsorId: unknown) {
  if (!safeId(rawSponsorId) || !safeId(expected?.tenantId) || !safeId(expected?.actorUserId)) return null;
  const session = await auth();
  const user = session?.user;
  if (!user?.id || user.isImpersonating || (user.effectiveUserId && user.effectiveUserId !== user.id)) return null;
  if (user.id !== expected.actorUserId || user.activeTenantId !== expected.tenantId) return null;
  const actorUserId = user.id;
  const tenant = await getActiveTenant();
  if (!tenant || user.activeTenantId !== tenant.id) return null;
  return { tenantId: tenant.id, tenantKey: tenant.key, actorUserId, targetId: rawSponsorId };
}

async function replySender(tx: Prisma.TransactionClient, scope: {tenantId:string; targetId:string}, id: string) {
  const source = await readRecordReplySource(tx, {...scope, targetType:"SPONSOR_ORGANISATION"}, id);
  return source?.sender ?? null;
}

/** On-demand approved candidate list. No provider, no writes or mailbox access. */
export async function loadSponsorMessageRecipientsAction(expected: RenderIdentity, sponsorId: unknown, replyToMessageId?: unknown) {
  if (replyToMessageId !== undefined && !isNativeReplySourceId(replyToMessageId)) return invalid;
  try {
    const scope = await resolveScope(expected, sponsorId);
    if (!scope) return denied;
    return await prisma.$transaction(async tx => {
      if (!await hasSponsorRecordSendAuthority(tx, scope)) return denied;
      const evidence = await readSponsorRecordRecipientEvidence(tx, scope);
      if (!evidence || evidence.targetId !== scope.targetId) return denied;
      if (!evidence.completeServerCandidateEvidence) {
        return { ok: false as const, message: "Zu viele Kontakte für eine sichere Auswahl. Bitte Kontaktliste prüfen." };
      }
      const sender = replyToMessageId === undefined ? null : await replySender(tx, scope, replyToMessageId);
      if (replyToMessageId !== undefined && !sender) return unavailableReply;
      // Never expose linked-person or opted-out addresses even if another
      // duplicate company/billing source exists. Names come from scoped
      // eligible sponsor contacts, never a separate Person record.
      const eligible = evidence.candidates.filter(candidate => !containsReplyRoute(candidate.email) && !candidate.sources.some(source =>
        source.kind === "CONTACT" && (source.linkedPerson || source.commercialEmailOptOut)));
      return {
        ok: true as const,
        candidates: eligible.filter(candidate => !sender || candidate.email === sender).map(candidate => ({ email: candidate.email,
          labels: [...new Set(candidate.sources.map(source => hideReplyRoute(source.label)))] })),
        excludedCount: sender ? 0 : evidence.candidates.length - eligible.length,
      };
    }, { isolationLevel: "Serializable" });
  } catch {
    // Never serialize DB errors, user data or internal role details.
    return unavailable;
  }
}

/** Text-only draft review. Not a send authorization, persistence or provider operation. */
export async function reviewSponsorMessageAction(expected: RenderIdentity, raw: unknown) {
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
    if (containsReplyRoute(input.subject) || containsReplyRoute(input.bodyText)) {
      return {ok:false as const, message:"Bitte die private Antwortadresse aus Betreff und Nachricht entfernen."};
    }
    const selectedEmails = input.selectedEmails;
    if (replyToMessageId !== undefined && (!isNativeReplySourceId(replyToMessageId) || selectedEmails.length !== 1)) return invalid;
    const scope = await resolveScope(expected, input.sponsorId);
    if (!scope) return denied;
    // Recheck exact role in a fresh transaction before reading any recipients.
    const failure = await prisma.$transaction(async tx => {
      if (!await hasSponsorRecordSendAuthority(tx, scope)) return denied;
      if (replyToMessageId === undefined) return null;
      const sender = await replySender(tx, scope, replyToMessageId);
      return sender && sender === selectedEmails[0] ? null : unavailableReply;
    }, {isolationLevel:"Serializable"});
    if (failure) return failure;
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
export async function reviewSponsorRecordDraftAction(expected: RenderIdentity, sponsorId: unknown, draft: unknown) {
  if (!draft || typeof draft !== "object" || Array.isArray(draft) ||
      Object.keys(draft).some(key => !["selectedEmails","subject","bodyText","replyToMessageId"].includes(key))) return invalid;
  return reviewSponsorMessageAction(expected, { ...draft, sponsorId });
}

/** Compare only the latest authorized page. The caller's snapshot is not a cursor
 * or authority. Do not serialize new IDs, message data, addresses or counts. */
export async function checkSponsorMessagesAction(expected: RenderIdentity & { composer?: boolean }, sponsorId: unknown, revision: unknown):
  Promise<"changed" | "unchanged" | "stopped" | "retry"> {
  if (typeof revision !== "string" || !/^[ft]-[0-9a-f]{64}$/.test(revision)) return "stopped";
  const includeFiles = revision.startsWith("f-");
  try {
    const scope = await resolveScope(expected, sponsorId);
    if (!scope) return "stopped";
    return await prisma.$transaction(async tx => {
      // A tab with a composer also holds recipient details. Check the
      // stronger permission while mounted, even after a downgrade to reader.
      // This flag can only narrow the status probe. Every draft action
      // separately checks the live session and write role.
      const needsComposer = expected.composer === true;
      const authorized = needsComposer ? hasSponsorRecordSendAuthority : hasSponsorRecordViewAuthority;
      if (!await authorized(tx, scope)) return "stopped" as const;
      const { tenantId, targetId } = scope;
      const sponsor = await tx.sponsorOrganisation.findFirst({
        where: { id: targetId, tenantId, ...(needsComposer ? {status:"ACTIVE" as const} : {}) }, select: { id: true },
      });
      if (sponsor?.id !== targetId) return "stopped" as const;
      const latest = {
        where: { tenantId, channel: "EMAIL", status: { not: "DRAFT" },
          thread: { tenantId, targetType: "SPONSOR_ORGANISATION", targetId } },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: RECORD_MESSAGE_PAGE_SIZE,
      } satisfies Prisma.CommunicationMessageFindManyArgs;
      // Keep both projections explicit so Prisma preserves the nested file type.
      const rows = includeFiles
        ? await tx.communicationMessage.findMany({
            ...latest,
            select: {
              id: true, status: true,
              attachmentLinks: {
                ...recordAttachmentScope(tenantId),
                take: MAX_COMMUNICATION_ATTACHMENTS_PER_MESSAGE + 1,
                select: { attachment: { select: { id: true, lifecycleStatus: true, scanStatus: true } } },
              },
            },
          })
        : await tx.communicationMessage.findMany({...latest, select: { id: true, status: true }});
      return recordPageRevision(rows, includeFiles) !== revision ? "changed" as const : "unchanged" as const;
    }, { isolationLevel: "RepeatableRead" });
  } catch {
    return "retry";
  }
}
