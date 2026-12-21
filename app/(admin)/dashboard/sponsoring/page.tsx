import { resolveCampaignAuthorization } from "@/lib/communication/campaign/campaign-authorization";
import { BillingExample } from "@/components/admin/sponsoring/BillingExample";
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
import { listSponsorOrganisationsForTenant } from "@/lib/sponsoring/sponsor-organisation-service";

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
  const organisations = await listSponsorOrganisationsForTenant(access.tenant.id);
  const canManage = access.authorization.canManageSponsorData;

  const canCampaign = access.authorization.canManageSponsorData && (await resolveCampaignAuthorization({
    tenantId:access.tenant.id,tenantKey:access.tenant.key,userId:access.userId
  })).canSend;
  const deals = canManage ? await readDeals(access.tenant.id) : null;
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
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Sponsoring" },
        ]}
        headerActions={
          canManage ? (
            <div className="flex min-w-0 flex-wrap gap-2"><Link className="fca-button-secondary" href="/dashboard/sponsoring?view=studio">Sponsoren-Studio</Link><SceActionLink
              href="/dashboard/sponsoring/new"
              variant="primary"
              data-sce-create-flow="page"
            >
              Neuer Sponsor
            </SceActionLink></div>
          ) : undefined
        }
      >
        {process.env.VERCEL_ENV==="preview" && access.authorization.canManageSponsorData && <Link className="fca-button-secondary mb-4" href="/dashboard/sponsoring?demo=abrechnung">Abrechnung mit Beispieldaten testen</Link>}
        {deals && deals.length>0 && <details className="mb-4"><summary className="cursor-pointer font-semibold py-3">Abrechnung & Jahresplanung · {deals.length} Engagements</summary><EngagementDesk canCampaign={canCampaign} deals={deals} day={today()} manage /></details>}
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
              billing: grouped.has(org.id) ? (() => {
                const list=grouped.get(org.id)!;
                const sums=totals(list);
                return [new Set(list.map(r=>r.d.id)).size===1?"1 Engagement":new Set(list.map(r=>r.d.id)).size+" Engagements",money(sums.vereinbart)+" vereinbart",
                  sums.offen?money(sums.offen)+" offen":"",sums.überfällig?money(sums.überfällig)+" überfällig":"",
                  list.some(r=>r.status==="Rückfrage")?"Rückfrage":"",list.some(r=>r.status==="Zu fakturieren")?"Zu fakturieren":""].filter(Boolean).join(" · ");
              })():undefined,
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