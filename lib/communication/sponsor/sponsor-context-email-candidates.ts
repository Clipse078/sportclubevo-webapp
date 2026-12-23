import { prisma } from "@/lib/db/prisma";
import { assertTenantId, CommunicationServiceError } from "@/lib/communication/errors";
import {
  collectKnownEmailCandidates,
  type KnownEmailCandidate,
} from "@/lib/communication/known-email-candidates";
import { requireSponsorAudienceSelect } from "@/lib/sponsoring/sponsor-authorization";

export type SponsorContextEmailSource =
  | { kind: "COMPANY"; label: string }
  | { kind: "BILLING"; label: string }
  | { kind: "CONTACT"; label: string; contactId: string; linkedPerson: boolean; commercialEmailOptOut: boolean };

const CONTACT_PAGE_SIZE = 100;

/**
 * Sponsor adapter for the shared communication engine. No transport,
 * writes, new grants or inbox access implied. Every request is actor- and
 * tenant-scoped. These are known addresses, NOT approved send recipients.
 * A later dispatch adapter must re-resolve and check purpose/preferences,
 * active lifecycle, sender and explicit selection; duplicate origins must
 * not be used to bypass a contact's opt-out or safeguarding policy.
 */
export async function resolveSponsorContextEmailCandidates(input: {
  tenantId: string;
  tenantKey: string;
  userId: string;
  sponsorOrganisationId: string;
  afterContactId?: string;
}): Promise<{
  status: "ACTIVE" | "INACTIVE";
  recipients: KnownEmailCandidate<SponsorContextEmailSource>[];
  nextContactCursor: string | null;
  canManageSponsorData: boolean;
}> {
  const tenantId = assertTenantId(input.tenantId);
  const auth = await requireSponsorAudienceSelect({
    tenantId, tenantKey: input.tenantKey, userId: input.userId,
  });
  const sponsor = await prisma.sponsorOrganisation.findFirst({
    where: { tenantId, id: input.sponsorOrganisationId },
    // Narrow projection deliberately excludes optional publication columns.
    select: { id: true, status: true, name: true, companyEmail: true, invoiceEmail: true },
  });
  if (!sponsor) {
    throw new CommunicationServiceError("TARGET_NOT_FOUND", "Sponsor nicht gefunden.");
  }
  if (sponsor.status !== "ACTIVE") {
    return {
      status: "INACTIVE",
      recipients: [],
      nextContactCursor: null,
      canManageSponsorData: auth.canManageSponsorData,
    };
  }

  const contacts = await prisma.sponsorContact.findMany({
    where: {
      tenantId,
      sponsorOrganisationId: sponsor.id,
      sponsorOrganisation: { tenantId, status: "ACTIVE" },
      isActive: true,
      // Never derive a private person address from a linked record. Exclude
      // inactive/foreign linked people, even when the contact remains active.
      OR: [{ personId: null }, { person: { is: { tenantId, isActive: true } } }],
      ...(input.afterContactId ? { id: { gt: input.afterContactId } } : {}),
    },
    orderBy: { id: "asc" },
    take: CONTACT_PAGE_SIZE + 1,
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      personId: true,
      communicationPreferences: {
        where: { tenantId, category: "SPONSOR_COMMERCIAL", channel: "EMAIL", explicitState: "DISABLED" },
        select: { id: true },
        take: 1,
      },
    },
  });
  const page = contacts.slice(0, CONTACT_PAGE_SIZE);
  const entries: { email: string | null; source: SponsorContextEmailSource }[] = [
    { email: sponsor.companyEmail, source: { kind: "COMPANY", label: "Firmen-E-Mail" } },
    { email: sponsor.invoiceEmail, source: { kind: "BILLING", label: "Rechnungs-E-Mail" } },
    ...page.map((contact) => ({
      email: contact.email,
      source: {
        kind: "CONTACT" as const,
        label: `${contact.firstName} ${contact.lastName}`.trim() || "Kontaktperson",
        contactId: contact.id,
        linkedPerson: contact.personId !== null,
        commercialEmailOptOut: contact.communicationPreferences.length > 0,
      },
    })),
  ];
  return {
    status: "ACTIVE",
    recipients: collectKnownEmailCandidates(entries),
    nextContactCursor: contacts.length > CONTACT_PAGE_SIZE ? page[page.length - 1]!.id : null,
    canManageSponsorData: auth.canManageSponsorData,
  };
}
