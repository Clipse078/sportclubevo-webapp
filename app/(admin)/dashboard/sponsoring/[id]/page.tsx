import { resolveCampaignAuthorization } from "@/lib/communication/campaign/campaign-authorization";
import Link from "next/link";
import { Suspense } from "react";
import { SponsorContextCommunication, type SponsorCommunicationSearch } from "@/components/admin/sponsoring/SponsorContextCommunication";
import { readSponsorBillingAddress } from "@/lib/sponsoring/sponsor-billing-details";
import { loadSponsorPricesAction } from "@/lib/sponsoring/engagements/sponsor-products";
import { EngagementDesk } from "@/components/admin/sponsoring/EngagementDesk";
import { readDeals } from "@/lib/sponsoring/engagements/read";
import { today } from "@/lib/finance/invoicing/model";
import { eventChoices } from "@/lib/sponsoring/engagements/read";
import { notFound } from "next/navigation";
import { PageShell } from "@/components/ui/page";
import { ListPagePattern } from "@/components/ui/patterns";
import { SponsorChannelVisibility } from "@/components/admin/sponsoring/SponsorChannelVisibility";
import { SponsorLifecycleActions } from "@/components/admin/sponsoring/SponsorLifecycleActions";
import { SponsorOrganisationWorkspace } from "@/components/admin/sponsoring/SponsorOrganisationWorkspace";
import { SponsorOrganisationInternalComments } from "@/components/admin/sponsoring/SponsorOrganisationInternalComments";
import {
  getSponsorOrganisationDetail,
  listActiveSponsorCategories,
  listSponsorLabelsForTenant,
  listSponsorLabelColorsForTenant,
} from "@/lib/sponsoring/sponsor-organisation-service";
import { listSponsorContractsForOrganisation } from "@/lib/sponsoring/sponsor-contract-service";
import { requireSponsorRouteAccess } from "@/lib/sponsoring/sponsor-route-access";

export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ id: string }>; searchParams?: Promise<SponsorCommunicationSearch> };

export default async function SponsorOrganisationPage(props: PageProps) {
  const access = await requireSponsorRouteAccess();
  const { id } = await props.params;
  const search = await props.searchParams;

  const [organisation, categories, contracts, labelOptions, labelColors] = await Promise.all([
    getSponsorOrganisationDetail(access.tenant.id, id),
    access.authorization.canManageSponsorData
      ? listActiveSponsorCategories(access.tenant.id)
      : Promise.resolve([]),
    listSponsorContractsForOrganisation(access.tenant.id, id),
    access.authorization.canManageSponsorData ? listSponsorLabelsForTenant(access.tenant.id) : Promise.resolve([]),
    listSponsorLabelColorsForTenant(access.tenant.id),
  ]);

  if (!organisation || contracts === null) {
    notFound();
  }

  const canManage = access.authorization.canManageSponsorData;
  // Only start manager-specific reads after the authorised sponsor exists.
  // Campaign access and billing summary are independent; retain the schema
  // availability check before loading the event catalogue.
  const [canCampaign, { deals, events }] = await Promise.all([
    canManage
      ? resolveCampaignAuthorization({ tenantId: access.tenant.id, tenantKey: access.tenant.key, userId: access.userId }).then(result => result.canSend)
      : Promise.resolve(false),
    (async () => {
      const deals = canManage ? await readDeals(access.tenant.id, id) : null;
      const events = deals ? await eventChoices(access.tenant.id) : [];
      return { deals, events };
    })(),
  ]);
  return (
    <PageShell fullWidth>
      <ListPagePattern
        eyebrow="Sponsoring"
        title={organisation.name}
        className="sce-premium-workspace [&_h1]:text-3xl! [&_h1]:font-bold [&_h1]:leading-tight! [&_h1]:tracking-tight [&_h1]:[overflow-wrap:anywhere] sm:[&_h1]:text-4xl!"
        headerActions={access.authorization.canManageSponsorData ? <SponsorLifecycleActions key={organisation.id+organisation.status+organisation.name} id={organisation.id} name={organisation.name} status={organisation.status} canChangeStatus={access.canChangeSponsorStatus} canDelete={access.canDeleteSponsorData} /> : undefined}
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Sponsoring", href: "/dashboard/sponsoring" },
          { label: organisation.name },
        ]}
      >
        <nav aria-label="Sponsorprofil-Bereiche" className="sce-premium-jumpnav mb-3 flex min-w-0 flex-wrap gap-1 rounded-xl border border-[var(--border)] p-1">
          <a href="#sponsor-overview">Stammdaten</a>
          <a href="#sponsor-contacts">Kontakte &amp; Verträge</a>
          {deals && <a href="#sponsor-engagements">Engagements &amp; Rechnungen</a>}
          <a href="#sponsor-comments">Interne Kommentare</a>
          <a href="#context-email-history">Kommunikation</a>
        </nav>
        {process.env.VERCEL_ENV==="preview" && access.authorization.canManageSponsorData && <Link className="fca-button-secondary mb-4" href="/dashboard/sponsoring?demo=abrechnung">Abrechnung mit Beispieldaten testen</Link>}
        <SponsorChannelVisibility key={organisation.id+String(organisation.infoboardVisible)+String(organisation.websiteVisible)+organisation.status+String(organisation.channelVisibilityAvailable)} available={organisation.channelVisibilityAvailable} id={organisation.id} infoboard={organisation.infoboardVisible} website={organisation.websiteVisible} legacyDisplay={organisation._count.engagements>0} active={organisation.status==="ACTIVE"} canManage={access.canChangeSponsorStatus}/>
        <SponsorOrganisationWorkspace
          key={JSON.stringify([access.tenant.id, access.userId, organisation.id, access.authorization.canManageSponsorData])}
          revision={organisation.updatedAt.toISOString()}
          locale={access.tenant.locale}
          contracts={contracts}
          organisation={{
            id: organisation.id,
            name: organisation.name,
            status: organisation.status,
            notes: organisation.notes,
            websiteUrl: organisation.websiteUrl,
            companyStreet: organisation.companyStreet,
            companyPostalCode: organisation.companyPostalCode,
            companyCity: organisation.companyCity,
            companyCountry: organisation.companyCountry,
            companyPhone: organisation.companyPhone,
            companyEmail: organisation.companyEmail,
            invoiceAddress: organisation.invoiceAddress,
            invoiceAddressSameAsCompany: organisation.invoiceAddressSameAsCompany,
            invoiceBillingAddress: readSponsorBillingAddress(organisation),
            invoiceEmail: organisation.invoiceEmail,
            labels: organisation.labels,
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
          labelOptions={labelOptions}
          labelColors={labelColors}
          canManage={access.authorization.canManageSponsorData}
        />
        {deals && <div id="sponsor-engagements" className="scroll-mt-24 min-w-0"><EngagementDesk
          key={JSON.stringify([access.tenant.id,access.userId,id,organisation.status,access.canChangeSponsorStatus])}
          profile={{tenantId:access.tenant.id,actorUserId:access.userId,sponsorId:id}}
          loadPricesAction={access.canChangeSponsorStatus && organisation.status === "ACTIVE"
            ? loadSponsorPricesAction.bind(null, access.tenant.id, id, access.userId) : undefined}
          canCampaign={canCampaign} deals={deals} sponsorId={id} contact={organisation.contacts.find(c=>c.isPrimary&&c.isActive)?.email??undefined} events={events} contracts={contracts} day={today()} manage={organisation.status==="ACTIVE"} /></div>}
        <div id="sponsor-comments" className="scroll-mt-24 min-w-0">
        <SponsorOrganisationInternalComments
          tenantSlug={access.tenant.key}
          sponsorOrganisationId={organisation.id}
          canManage={access.authorization.canManageSponsorData}
          currentUserId={access.userId}
        />
        </div>
        <Suspense fallback={<section id="context-email-history" className="scroll-mt-24 min-w-0 rounded-xl border border-[var(--border)] p-4" role="status">Nachrichten werden geladen …</section>}>
          <SponsorContextCommunication tenantId={access.tenant.id} tenantKey={access.tenant.key} sponsorId={organisation.id} search={search} />
        </Suspense>
      </ListPagePattern>
    </PageShell>
  );
}
