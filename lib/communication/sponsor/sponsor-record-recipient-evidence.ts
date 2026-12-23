import type { Prisma } from "@prisma/client";
import { collectKnownEmailCandidates } from "@/lib/communication/known-email-candidates";
import type { SponsorContextEmailSource } from "@/lib/communication/sponsor/sponsor-context-email-candidates";
import { validateSponsorContextRecipientSelection } from "@/lib/communication/sponsor/sponsor-context-recipient-selection";

const MAX_CONTACT_EVIDENCE = 500;

/** Same bounded complete recipient evidence for review and transactional claim. */
export async function readSponsorRecordRecipientEvidence(
  db: Pick<Prisma.TransactionClient, "sponsorOrganisation">,
  input: { tenantId: string; targetId: string },
) {
  // One consistent relation query; do not use the paginated display projection
  // as eligibility evidence. Include ALL active linked contacts, even when
  // the linked person cannot be displayed: another duplicate origin must not
  // bypass the canonical person/guardian policy.
  const sponsor = await db.sponsorOrganisation.findFirst({
    where: { tenantId: input.tenantId, id: input.targetId, status: "ACTIVE" },
    select: {
      id: true, companyEmail: true, invoiceEmail: true,
      contacts: {
        where: { tenantId: input.tenantId, isActive: true },
        orderBy: { id: "asc" }, take: MAX_CONTACT_EVIDENCE + 1,
        select: {
          id: true, firstName: true, lastName: true, email: true, personId: true,
          communicationPreferences: {
            where: { tenantId: input.tenantId, category: "SPONSOR_COMMERCIAL", channel: "EMAIL", explicitState: "DISABLED" },
            select: { id: true }, take: 1,
          },
        },
      },
    },
  });
  if (!sponsor) return null;
  const entries: { email: string | null; source: SponsorContextEmailSource }[] = [
    { email: sponsor.companyEmail, source: { kind: "COMPANY", label: "Firmen-E-Mail" } },
    { email: sponsor.invoiceEmail, source: { kind: "BILLING", label: "Rechnungs-E-Mail" } },
    ...sponsor.contacts.map(contact => ({
      email: contact.email,
      source: {
        kind: "CONTACT" as const, label: `${contact.firstName} ${contact.lastName}`.trim() || "Kontaktperson",
        contactId: contact.id, linkedPerson: contact.personId !== null,
        commercialEmailOptOut: contact.communicationPreferences.length > 0,
      },
    })),
  ];
  return {
    targetId: sponsor.id,
    completeServerCandidateEvidence: sponsor.contacts.length <= MAX_CONTACT_EVIDENCE,
    candidates: collectKnownEmailCandidates(entries),
  };
}
export async function resolveSponsorRecordRecipients(
  db: Pick<Prisma.TransactionClient, "sponsorOrganisation">,
  input: { tenantId: string; targetId: string; selectedEmails: readonly string[] },
) {
  const evidence = await readSponsorRecordRecipientEvidence(db, input);
  if (!evidence) return null;
  return {
    targetId: evidence.targetId,
    selection: validateSponsorContextRecipientSelection({ ...evidence, selectedEmails: input.selectedEmails }),
  };
}
