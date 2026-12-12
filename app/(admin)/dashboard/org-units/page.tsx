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

type PageProps = { searchParams: Promise<{ view?: string }> };

export default async function OrgUnitsPage({ searchParams }: PageProps) {
  await requireAnyPermission([PERMISSIONS.ORG_VIEW, PERMISSIONS.ORG_MANAGE]);
  const tenant = await getActiveTenant();
  if (!tenant) notFound();

  const { view } = await searchParams;
  const canManage = (await resolveRequestAnyPermission([PERMISSIONS.ORG_MANAGE], tenant.id)).kind === "granted";
  const showArchived = canManage && view === "archived";

  const [orgUnits, archivedOrgUnits, logoUrl] = await Promise.all([
    getOrgUnits(tenant.id),
    canManage ? getArchivedOrgUnits(tenant.id) : Promise.resolve([]),
    getTenantClubCrestUrlCached(tenant.id),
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
        <OrgUnitBuilderWorkspace
          key={view === "list" || showArchived ? "list" : "canvas"}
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
