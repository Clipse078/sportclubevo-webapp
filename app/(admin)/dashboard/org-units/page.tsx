import { AudiencePreview } from "@/lib/org/AudiencePreview";
import { previewActor,previewAudience } from "@/lib/org/audience-preview";
import { reviewAccess,staffAccess } from "@/lib/org/website-review";
import { WebsiteReviewPanel } from "@/lib/org/WebsiteReviewPanel";
import { buildClubIdentity } from "@/lib/sporting-activity-design/club-identity";
import { getTenantClubCrestUrlCached } from "@/lib/server/request-cache";
import { notFound } from "next/navigation";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { resolveRequestAnyPermission } from "@/lib/permissions/resolve-request-any-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { getOrgUnits, getArchivedOrgUnits } from "@/lib/org/queries";
import { loadOrgUnitBuilderEnrichment } from "@/lib/org/org-unit-builder-enrichment";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { prisma } from "@/lib/db/prisma";
import OrgUnitBuilderWorkspace from "@/components/admin/org/OrgUnitBuilderWorkspace";
import { ListPagePattern } from "@/components/ui/patterns";
import { PageShell } from "@/components/ui/page";

type PageProps = { searchParams: Promise<{ view?: string; season?: string; stale?: string }> };

export default async function OrgUnitsPage({ searchParams }: PageProps) {
  await requireAnyPermission([PERMISSIONS.ORG_VIEW, PERMISSIONS.ORG_MANAGE]);
  const tenant = await getActiveTenant();
  if (!tenant) notFound();

  const { view,season,stale } = await searchParams;
  const canManage = (await resolveRequestAnyPermission([PERMISSIONS.ORG_MANAGE], tenant.id)).kind === "granted";
  const showArchived = canManage && view === "archived";

  if(view==="website"){
    return <PageShell fullWidth><ListPagePattern title="Website & Teams" eyebrow="Vereinsorganisation"
      description="Organigramm und Teamnavigation nach Saison vorbereiten."
      breadcrumbs={[{label:"Dashboard",href:"/dashboard"},{label:"Vereinsorganisation",href:"/dashboard/org-units"},{label:"Website & Teams"}]}>
      <WebsiteReviewPanel season={typeof season==="string"?season:""} stale={stale==="1"}/>
    </ListPagePattern></PageShell>;
  }

  const [orgUnits, archivedOrgUnits, logoUrl, mayReview, staffActor, audienceActor] = await Promise.all([
    getOrgUnits(tenant.id),
    canManage ? getArchivedOrgUnits(tenant.id) : Promise.resolve([]),
    getTenantClubCrestUrlCached(tenant.id),
    canManage && !showArchived ? reviewAccess(tenant.id) : Promise.resolve(false),
    canManage && !showArchived ? staffAccess(tenant.id) : Promise.resolve(false as const),
    !showArchived ? previewActor(tenant.id) : Promise.resolve(null),
  ]);

  const parentOptions = orgUnits.map((u) => ({
    id: u.id,
    key: u.key,
    name: u.name,
    level: u.level,
    type: u.type,
  }));

  const orgUnitIds = orgUnits.map((u) => u.id);
  const [builderEnrichment, tenantRoles] = await Promise.all([
    loadOrgUnitBuilderEnrichment(tenant.id, orgUnitIds),
    prisma.role.findMany({
      where: { tenantId: tenant.id },
      select: { key: true, name: true },
    }),
  ]);
  const roleKeyToName = Object.fromEntries(tenantRoles.map((r) => [r.key, r.name]));

  return (
    <PageShell fullWidth>
      <ListPagePattern
        eyebrow="Organisation"
        title="Vereinsorganisation"
        description="Organisationseinheiten, Teams und Verantwortlichkeiten im Verein übersichtlich verwalten."
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Organisation" },
        ]}
      >
        {mayReview&&<div className="mb-3 flex justify-end"><a href="/dashboard/org-units?view=website" className="fca-button-secondary min-h-11">Website & Teams</a></div>}
        {audienceActor&&<AudiencePreview
          units={orgUnits.filter(u=>u.status==="ACTIVE").map(u=>({id:u.id,name:u.name}))}
          preview={previewAudience.bind(null,tenant.id,audienceActor.id)}/>}
        <OrgUnitBuilderWorkspace
          key={showArchived?"archived":view==="list"?"list":view==="canvas"?"canvas":"overview"}
          staffActor={staffActor || undefined}
          initialCanvas={view==="canvas"}
          club={buildClubIdentity({ id: tenant.id, displayName: tenant.name, logoUrl })}
          initialList={view === "list" || showArchived}
          tenantId={tenant.id}
          orgUnits={orgUnits}
          builderEnrichment={builderEnrichment}
          roleKeyToName={roleKeyToName}
          archivedOrgUnits={archivedOrgUnits}
          showArchived={showArchived}
          canManage={canManage}
          parentOptions={parentOptions}
        />
      </ListPagePattern>
    </PageShell>
  );
}

