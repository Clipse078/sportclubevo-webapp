import { notFound } from "next/navigation";
import { PageShell } from "@/components/ui/page";
import { ListPagePattern } from "@/components/ui/patterns";
import { SponsorOrganisationWorkspace } from "@/components/admin/sponsoring/SponsorOrganisationWorkspace";
import { SponsorOrganisationInternalComments } from "@/components/admin/sponsoring/SponsorOrganisationInternalComments";
import {
  getSponsorOrganisationDetail,
  listActiveSponsorCategories,
} from "@/lib/sponsoring/sponsor-organisation-service";
import { listSponsorContractsForOrganisation } from "@/lib/sponsoring/sponsor-contract-service";
import { requireSponsorRouteAccess } from "@/lib/sponsoring/sponsor-route-access";

export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ id: string }> };

export default async function SponsorOrganisationPage(props: PageProps) {
  const access = await requireSponsorRouteAccess();
  const { id } = await props.params;

  const [organisation, categories, contracts] = await Promise.all([
    getSponsorOrganisationDetail(access.tenant.id, id),
    access.authorization.canManageSponsorData
      ? listActiveSponsorCategories(access.tenant.id)
      : Promise.resolve([]),
    listSponsorContractsForOrganisation(access.tenant.id, id),
  ]);

  if (!organisation || contracts === null) {
    notFound();
  }

  return (
    <PageShell fullWidth>
      <ListPagePattern
        eyebrow="Sponsoring"
        title={organisation.name}
        className="[&_h1]:text-3xl! [&_h1]:font-bold [&_h1]:leading-tight! [&_h1]:tracking-tight [&_h1]:[overflow-wrap:anywhere] sm:[&_h1]:text-4xl!"
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Sponsoring", href: "/dashboard/sponsoring" },
          { label: organisation.name },
        ]}
      >
        <SponsorOrganisationWorkspace
          locale={access.tenant.locale}
          contracts={contracts}
          organisation={{
            id: organisation.id,
            name: organisation.name,
            status: organisation.status,
            notes: organisation.notes,
            logoUrl: organisation.logoUrl,
            categoryId: organisation.categoryId,
            category: organisation.category,
            contacts: organisation.contacts.map((contact) => ({
              id: contact.id,
              firstName: contact.firstName,
              lastName: contact.lastName,
              email: contact.email,
              phone: contact.phone,
              isActive: contact.isActive,
              isPrimary: contact.isPrimary,
            })),
          }}
          categories={categories}
          canManage={access.authorization.canManageSponsorData}
        />
        <SponsorOrganisationInternalComments
          tenantSlug={access.tenant.key}
          sponsorOrganisationId={organisation.id}
          canManage={access.authorization.canManageSponsorData}
          currentUserId={access.userId}
        />
      </ListPagePattern>
    </PageShell>
  );
}