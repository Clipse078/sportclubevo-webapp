import { resolveCampaignAuthorization } from "@/lib/communication/campaign/campaign-authorization";
import { BillingExample } from "@/components/admin/sponsoring/BillingExample";
import { SponsorMetadataExample } from "@/components/admin/sponsoring/SponsorMetadataExample";
import {schedule,totals} from "@/lib/sponsoring/engagements/periods";
import {money} from "@/lib/finance/invoicing/model";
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
import { listSponsorOrganisationsForTenant, listSponsorLabelColorsForTenant } from "@/lib/sponsoring/sponsor-organisation-service";

export const dynamic = "force-dynamic";

export default async function SponsoringPage(props:{searchParams?:Promise<{demo?:string;view?:string;channel?:string;sponsor?:string}>}={}) {
  if((await props.searchParams)?.view==="studio"){
    const StudioPage=(await import("@/components/admin/sponsoring/StudioPage")).default;
    return <StudioPage searchParams={props.searchParams!}/>;
  }
  const access = await requireSponsorRouteAccess();
  if (process.env.VERCEL_ENV==="preview" && access.authorization.canManageSponsorData && (await props.searchParams)?.demo==="abrechnung") {
    return <PageShell><ListPagePattern title="Sponsoring · Testablauf" breadcrumbs={[{label:"Sponsoring",href:"/dashboard/sponsoring"},{label:"Simulation"}]}>
      <BillingExample day={today()}/></ListPagePattern></PageShell>;
  }
  if (process.env.VERCEL_ENV==="preview" && access.authorization.canManageSponsorData && (await props.searchParams)?.demo==="stammdaten") {
    return <PageShell><ListPagePattern title="Sponsoring · Stammdaten" breadcrumbs={[{label:"Sponsoring",href:"/dashboard/sponsoring"},{label:"Simulation"}]}>
      <SponsorMetadataExample /></ListPagePattern></PageShell>;
  }
  const canManage = access.authorization.canManageSponsorData;
  // All four reads are independent after route access. Do not load protected
  // billing or campaign data for a read-only sponsor directory.
  const [organisations, labelColors, canCampaign, deals] = await Promise.all([
    listSponsorOrganisationsForTenant(access.tenant.id),
    listSponsorLabelColorsForTenant(access.tenant.id),
    canManage
      ? resolveCampaignAuthorization({ tenantId: access.tenant.id, tenantKey: access.tenant.key, userId: access.userId }).then(result => result.canSend)
      : Promise.resolve(false),
    canManage ? readDeals(access.tenant.id) : Promise.resolve(null),
  ]);
  const ledger=schedule(deals??[],today());
  const grouped=new Map<string,typeof ledger>();
  for(const row of ledger){
    const list=grouped.get(row.d.sponsorId)??[];
    list.push(row);grouped.set(row.d.sponsorId,list);
  }
  return (
    <PageShell fullWidth>
      <ListPagePattern
        title="Sponsoring"
        className="sce-premium-workspace"
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Sponsoring" },
        ]}
        headerActions={
          canManage ? (
            <div className="flex min-w-0 flex-wrap gap-2">{access.canChangeSponsorStatus && <Link className="fca-button-secondary" href="/dashboard/sponsoring?view=studio">Sponsoren-Studio</Link>}<SceActionLink
              href="/dashboard/sponsoring/new"
              variant="primary"
              data-sce-create-flow="page"
            >
              Neuer Sponsor
            </SceActionLink></div>
          ) : undefined
        }
      >
        {process.env.VERCEL_ENV==="preview" && access.authorization.canManageSponsorData && <div className="mb-4 flex flex-wrap gap-2">
          <Link className="fca-button-secondary" href="/dashboard/sponsoring?demo=abrechnung">Abrechnung mit Beispieldaten testen</Link>
          <Link className="fca-button-secondary" href="/dashboard/sponsoring?demo=stammdaten">Stammdaten mit Beispieldaten testen</Link>
        </div>}
        {deals!==null && <details className="sce-premium-surface mb-4 rounded-2xl border border-[var(--border)] px-4"><summary className="cursor-pointer font-semibold py-3 focus-visible:outline-2 focus-visible:outline-offset-2">Abrechnung & Jahresplanung · {deals.length} Engagements</summary><EngagementDesk canCampaign={canCampaign} deals={deals} day={today()} manage /></details>}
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
            labelColors={labelColors}
            sponsors={organisations.map(org => ({
              id: org.id,
              name: org.name,
              billing: grouped.has(org.id) ? (() => {
                const list=grouped.get(org.id)!;
                const sums=totals(list);
                const engagementCount=new Set(list.map(r=>r.d.id)).size;
                return [engagementCount===1?"1 Engagement":engagementCount+" Engagements",money(sums.vereinbart)+" vereinbart",
                  sums.offen?money(sums.offen)+" offen":"",sums.überfällig?money(sums.überfällig)+" überfällig":"",
                  list.some(r=>r.status==="Rückfrage")?"Rückfrage":"",list.some(r=>r.status==="Zu fakturieren")?"Zu fakturieren":""].filter(Boolean).join(" · ");
              })():undefined,
              logoUrl: org.logoUrl,
              active: org.status === "ACTIVE",
              category: org.category?.name ?? null,
              labels: org.labels,
              contacts: org._count.contacts,
            }))}
          />
        )}
      </ListPagePattern>
    </PageShell>
  );
}