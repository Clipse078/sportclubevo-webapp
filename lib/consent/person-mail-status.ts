import type { PrismaClient } from "@prisma/client";

export type PersonConsentMailStatus =
  | { kind: "sent"; sentAt: Date | null; uncertain: boolean }
  | { kind: "not-sent" | "uncertain" | "unavailable" };

/** Read-only handoff evidence for an already-authorized person profile.
 * Tenant and invitation subject are both scoped. No contact, encrypted
 * envelope, provider identifier, current email, provider API or writes. */
export async function readPersonConsentMailStatus(
  db: Pick<PrismaClient, "consentInvitationDelivery">,
  tenantId: string,
  personId: string,
): Promise<PersonConsentMailStatus> {
  if (!tenantId || !personId) return { kind: "unavailable" };
  const scope = { tenantId, invitation: { tenantId, subjectPersonId: personId } };
  try {
    const [sent, uncertain] = await Promise.all([
      db.consentInvitationDelivery.findFirst({
        where: { ...scope, state: "SENT", providerMessageId: { not: null } },
        orderBy: [{ sentAt: { sort: "desc", nulls: "last" } }, { id: "desc" }],
        select: { sentAt: true },
      }),
      db.consentInvitationDelivery.findFirst({
        where: { ...scope, OR: [
          { state: "SENT", providerMessageId: null },
          { state: { not: "SENT" }, OR: [
            { state: { in: ["SENDING", "UNCERTAIN"] } },
            { attempts: { gt: 0 } },
          ] },
        ] },
        select: { id: true },
      }),
    ]);
    if (!sent) return { kind: uncertain ? "uncertain" : "not-sent" };
    return { kind: "sent", sentAt: sent.sentAt, uncertain: Boolean(uncertain) };
  } catch {
    return { kind: "unavailable" };
  }
}
