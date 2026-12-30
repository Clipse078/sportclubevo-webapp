import { clubLabels } from "@/lib/people/directory-labels";
import { membershipDayForTenant } from "@/lib/people/membership-validation";
import { familyEdges } from "@/lib/people/family-edges";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { resolveRequestAnyPermission } from "@/lib/permissions/resolve-request-any-permission";
import {ConsentCampaignPanel} from "@/components/consent/ConsentCampaignPanel";
import {UploadCloud} from "lucide-react";
import Link from "next/link";
import {importAccess} from "@/lib/people/member-import-service";
﻿import { requirePermission } from "@/lib/permissions/require-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { PERSON_CREATE_PERMISSIONS } from "@/lib/people/person-create-authorization";
import { getActiveTenantId } from "@/lib/tenants/active-tenant";
import {
  getPersonDirectoryRows,
  getOrgUnitsForTenant,
  getTeamsForTenant,
  getActiveSeasonForTenant,
} from "@/lib/people/queries";
import { createEffectivePermissionResolver } from "@/lib/permissions/services/effective-permission-resolver";
import { prisma } from "@/lib/db/prisma";
import PersonsPageClient from "@/components/admin/persons/PersonsPageClient";
import { PageShell } from "@/components/ui/page";
import { ListPagePattern } from "@/components/ui/patterns";

export default async function PersonsPage() {
  const session = await requirePermission(PERMISSIONS.PEOPLE_VIEW);

  const tenantId = await getActiveTenantId();

  const [persons, orgUnits, teams, activeSeason, tenant] = await Promise.all([
    tenantId ? getPersonDirectoryRows(tenantId) : Promise.resolve([]),
    tenantId ? getOrgUnitsForTenant(tenantId) : Promise.resolve([]),
    tenantId ? getTeamsForTenant(tenantId) : Promise.resolve([]),
    tenantId ? getActiveSeasonForTenant(tenantId) : Promise.resolve(null),
    getActiveTenant(),
  ]);

  const membershipDay = membershipDayForTenant(new Date(), tenant?.timezone);
  const labels = tenantId ? await clubLabels(tenantId, membershipDay) : undefined;
  const childNames = new Map<string,string[]>();
  if (tenantId && (await resolveRequestAnyPermission([PERMISSIONS.PEOPLE_CONTACT_VIEW],tenantId)).kind==="granted") {
    if (tenant?.id===tenantId) {
      for (const edge of await familyEdges(tenantId,membershipDay)) {
        const names = childNames.get(edge.parentId) ?? [];
        names.push(edge.childName);
        childNames.set(edge.parentId,names);
      }
    }
  }
  const orgUnitOptions = orgUnits.map((ou) => ({ id: ou.id, name: ou.name }));
  const teamOptions = teams.map((t) => ({
    id: t.id,
    name: t.name,
    shortName: t.shortName,
    orgUnitIds: [
      t.orgUnitId ?? "",
      ...t.teamSeasons.flatMap((ts) => ts.orgUnits.map((o) => o.orgUnitId)),
    ].filter(Boolean),
  }));

  const canCreate = Boolean(tenantId && (await resolveRequestAnyPermission(PERSON_CREATE_PERMISSIONS,tenantId)).kind === "granted");
  const canAssign = Boolean(tenantId && (await resolveRequestAnyPermission([PERMISSIONS.PEOPLE_MANAGE],tenantId)).kind === "granted");
  let canDelete = false;
  if (tenantId) {
    const resolver = createEffectivePermissionResolver(prisma);
    canDelete = await resolver.hasTenantDeletionAuthority({
      userId: session.user.id,
      permission: PERMISSIONS.PEOPLE_DELETE,
      tenantId,
    });
  }

  return (
    <PageShell fullWidth>
      <ListPagePattern
        eyebrow="Organisation"
        title="Personen"
        description="Alle Personen des Vereins zentral verwalten und Organisation, Teams und Funktionen zuordnen."
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Personen" },
        ]}
        headerActions={<>
          {await importAccess() && <Link href="/dashboard/mitglieder?import=1" className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-white px-4 py-2 text-sm font-semibold"><UploadCloud size={16} aria-hidden/>Mitglieder importieren</Link>}
          <PersonsPageClient
            persons={[]}
            orgUnits={orgUnitOptions}
            teams={teamOptions}
            activeSeason={activeSeason}
            canCreate={canCreate}
            canAssign={canAssign}
            ctaOnly
          /></>
        }
      >
        <PersonsPageClient
          clubName={tenant?.id===tenantId?tenant?.name:undefined}
          persons={persons.map(p=>({...p,club:labels?.get(p.id),linkedChildren:childNames.get(p.id)}))}
          orgUnits={orgUnitOptions}
          teams={teamOptions}
          activeSeason={activeSeason}
          canDelete={canDelete}
          canCreate={canCreate}
          canAssign={canAssign}
        />
        <ConsentCampaignPanel persons={persons.filter(p=>p.isActive).map(p=>({id:p.id,name:p.name,imageUrl:p.imageUrl}))}/>
      </ListPagePattern>
    </PageShell>
  );
}
