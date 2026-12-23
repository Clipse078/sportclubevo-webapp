import type { PrismaClient } from "@prisma/client";
import { decryptSentRecipient } from "./invitation-outbox-crypto";
import { readConsentInvitationKeys } from "./invitation-keyring";

export type PersonConsentMailStatus =
  | { kind: "sent"; sentAt: Date | null; recipient: string | null; recipientState: "known" | "legacy" | "unavailable" | "restricted"; uncertain: boolean }
  | { kind: "not-sent" | "uncertain" | "unavailable" };

/** Caller must already have access to the subject profile in this tenant.
 * Only contact-authorized viewers can load or decrypt recipient evidence.
 * These are invitations/reminders for the subject, NOT verification codes or
 * a parent's unrelated invitations. No inference from today's contact record. */
export async function readPersonConsentMailStatus(
  db: Pick<PrismaClient, "consentInvitationDelivery">,
  tenantId: string,
  personId: string,
  canViewContact: boolean,
  env: Record<string, string | undefined> = process.env,
): Promise<PersonConsentMailStatus> {
  if (!tenantId || !personId) return { kind: "unavailable" };
  const scope = { tenantId, invitation: { tenantId, subjectPersonId: personId } };
  try {
    const [sent, uncertain] = await Promise.all([
      db.consentInvitationDelivery.findFirst({
        where: { ...scope, state: "SENT" },
        orderBy: [{ sentAt: { sort: "desc", nulls: "last" } }, { id: "desc" }],
        select: { id: true, invitationId: true, sentAt: true, sentRecipientEnvelope: canViewContact },
      }),
      db.consentInvitationDelivery.findFirst({
        where: { ...scope, state: { not: "SENT" }, OR: [
          { state: { in: ["SENDING", "UNCERTAIN"] } },
          { attempts: { gt: 0 } },
        ] },
        select: { id: true },
      }),
    ]);
    if (!sent) return { kind: uncertain ? "uncertain" : "not-sent" };
    const result: PersonConsentMailStatus = {
      kind: "sent", sentAt: sent.sentAt, recipient: null,
      recipientState: canViewContact ? "legacy" : "restricted", uncertain: Boolean(uncertain),
    };
    if (!canViewContact || !sent.sentRecipientEnvelope) return result;
    try {
      const keys = readConsentInvitationKeys(env);
      result.recipient = decryptSentRecipient(
        { tenantId, deliveryId: sent.id, invitationId: sent.invitationId },
        sent.sentRecipientEnvelope, id => keys?.get(id),
      );
      result.recipientState = "known";
    } catch {
      result.recipientState = "unavailable";
    }
    return result;
  } catch {
    // Fail closed; a database/schema error must never appear as "not sent".
    return { kind: "unavailable" };
  }
}
