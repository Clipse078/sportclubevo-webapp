import { prisma } from "@/lib/db/prisma";
import { resolveSponsorAudienceAuthorization } from "@/lib/sponsoring/sponsor-authorization";

type Context = { tenantId: string; tenantKey: string; userId: string };

const noAccess = () => ({
  canPlanSponsorCampaign: false as boolean,
  organisations: [] as {
    id: string; name: string; categoryId: string | null;
    contacts: { id: string; displayName: string; isPrimary: boolean }[];
  }[],
});

/** Callers first require their workspace write rights (campaign send or template manage); this independent check prevents
 * ordinary communication access from discovering sponsor contacts. No email,
 * linked person or unrelated tenant contact is needed to choose an audience. */
export async function loadCampaignSponsorOptions(input: Context, selectedOrgIds?: string[]) {
  if (!(await resolveSponsorAudienceAuthorization(input)).canSelectSponsorAudience) return noAccess();
  const rows = await prisma.sponsorOrganisation.findMany({
    where: {
      tenantId: input.tenantId, status: "ACTIVE",
      ...(selectedOrgIds ? { id: { in: selectedOrgIds } } : {}),
    },
    select: {
      id: true, name: true, categoryId: true,
      contacts: {
        where: { tenantId: input.tenantId, isActive: true },
        select: { id: true, firstName: true, lastName: true, isPrimary: true },
        orderBy: [{ isPrimary: "desc" }, { lastName: "asc" }, { id: "asc" }],
      },
    },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    take: 200,
  });
  // Fresh check after retrieval. A permission change while loading must not
  // expose the rows through serialized page properties or a cached response.
  if (!(await resolveSponsorAudienceAuthorization(input)).canSelectSponsorAudience) return noAccess();
  return {
    canPlanSponsorCampaign: true,
    organisations: rows.map((org) => ({
      id: org.id, name: org.name, categoryId: org.categoryId,
      contacts: org.contacts.map((c) => ({
        id: c.id, displayName: `${c.firstName} ${c.lastName}`.trim(), isPrimary: c.isPrimary,
      })),
    })),
  };
}

export function validSponsorPreselection(
  options: Awaited<ReturnType<typeof loadCampaignSponsorOptions>>,
  organisationIds: readonly string[],
  contactIds: readonly string[],
): boolean {
  if (!organisationIds.length || !options.canPlanSponsorCampaign) return false;
  const selected = options.organisations.filter((org) => organisationIds.includes(org.id));
  return organisationIds.every((id) => selected.some((org) => org.id === id))
    && contactIds.every((id) => selected.some((org) => org.contacts.some((contact) => contact.id === id)));
}
