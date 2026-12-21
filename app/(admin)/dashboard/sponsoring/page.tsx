import Link from "next/link";
import { EngagementDesk } from "@/components/admin/sponsoring/EngagementDesk";
import { readDeals } from "@/lib/sponsoring/engagements/read";
import { today } from "@/lib/finance/invoicing/model";
import { SponsorDirectory } from "@/components/admin/sponsoring/SponsorDirectory";
import { Building2 } from "lucide-react";
import { SceActionLink } from "@/components/sce/actions/SceActionLink";
import { EmptyState, PageShell } from "@/components/ui/page";
import { ListPagePattern } from "@/components/ui/patterns";
import { requireSponsorRouteAccess } from "@/lib/sponsoring/sponsor-route-access";
import { listSponsorOrganisationsForTenant } from "@/lib/sponsoring/sponsor-organisation-service";

export const dynamic = "force-dynamic";

export default async function SponsoringPage() {
  const access = await requireSponsorRouteAccess();
  const organisations = await listSponsorOrganisationsForTenant(access.tenant.id);
  const canManage = access.authorization.canManageSponsorData;

  const deals = canManage ? await readDeals(access.tenant.id) : null;
  return (
    <PageShell fullWidth>
      <ListPagePattern
        title="Sponsoring"
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Sponsoring" },
        ]}
        headerActions={
          canManage ? (
            <SceActionLink
              href="/dashboard/sponsoring/new"
              variant="primary"
              data-sce-create-flow="page"
            >
              Neuer Sponsor
            </SceActionLink>
          ) : undefined
        }
      >
        {process.env.VERCEL_ENV==="preview" && access.authorization.canManageSponsorData && <Link className="fca-button-secondary mb-4" href="/dashboard/sponsoring/abrechnung-demo">Abrechnung mit Beispieldaten testen</Link>}
        {deals && deals.length>0 && <details className="mb-4"><summary className="cursor-pointer font-semibold py-3">Abrechnung & Jahresplanung · {deals.length} Engagements</summary><EngagementDesk deals={deals} day={today()} manage /></details>}
        {organisations.length === 0 ? (
          <EmptyState
            icon={<Building2 className="h-10 w-10" aria-hidden />}
            heading="Noch keine Sponsoren"
            description="Erfasse die erste Sponsor-Organisation, um Kontakte und Stammdaten zentral zu verwalten."
            action={
              canManage ? (
                <SceActionLink
                  href="/dashboard/sponsoring/new"
                  variant="primary"
                  data-sce-create-flow="page"
                >
                  Ersten Sponsor anlegen
                </SceActionLink>
              ) : undefined
            }
          />
        ) : (
          <SponsorDirectory
            canManage={canManage}
            sponsors={organisations.map(org => ({
              id: org.id,
              name: org.name,
              logoUrl: org.logoUrl,
              active: org.status === "ACTIVE",
              category: org.category?.name ?? null,
              contacts: org._count.contacts,
            }))}
          />
        )}
      </ListPagePattern>
    </PageShell>
  );
}