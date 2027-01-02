import { membershipDayForTenant } from "@/lib/people/membership-validation";
import { initialDirectoryFilter, buildDirectoryWindow } from "@/lib/people/directory-window";
import { readPersonDirectoryWindow } from "@/lib/people/directory-window-reader";
import { readPeopleDirectoryPage } from "./directory-actions";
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
  getOrgUnitsForTenant,
  getTeamsForTenant,
  getActiveSeasonForTenant,
} from "@/lib/people/queries";
import { createEffectivePermissionResolver } from "@/lib/permissions/services/effective-permission-resolver";
import { prisma } from "@/lib/db/prisma";
import PersonsPageClient from "@/components/admin/persons/PersonsPageClient";
import { PageShell } from "@/components/ui/page";
import { ListPagePattern } from "@/components/ui/patterns";

export default async function PersonsPage({searchParams}:{searchParams:Promise<{role?:string}>}) {
  const session = await requirePermission(PERMISSIONS.PEOPLE_VIEW);

  const tenantId = await getActiveTenantId();

  const [tenant,params] = await Promise.all([getActiveTenant(),searchParams]);
  const initialRole=params.role==="spieler"||params.role==="trainer_staff"?params.role:"alle";
  const membershipDay = membershipDayForTenant(new Date(), tenant?.timezone);
  // Match the existing contact-only family navigation gate. Resolve once for both
  // reads, before the directory can select or serialize a contact field.
  const contactAccess = tenantId && tenant?.id===tenantId
    ? resolveRequestAnyPermission([PERMISSIONS.PEOPLE_CONTACT_VIEW],tenantId).then(result => result.kind==="granted")
    : Promise.resolve(false);
  const [directory,orgUnits,teams,activeSeason,create,assign] = await Promise.all([
    tenantId && tenant?.id===tenantId ? contactAccess.then(allowed => readPersonDirectoryWindow(tenantId,membershipDay,allowed,initialDirectoryFilter(initialRole))) : buildDirectoryWindow([],initialDirectoryFilter(initialRole)),
    tenantId ? getOrgUnitsForTenant(tenantId) : [],
    tenantId ? getTeamsForTenant(tenantId) : [],
    tenantId ? getActiveSeasonForTenant(tenantId) : null,
    tenantId ? resolveRequestAnyPermission(PERSON_CREATE_PERMISSIONS,tenantId) : null,
    tenantId ? resolveRequestAnyPermission([PERMISSIONS.PEOPLE_MANAGE],tenantId) : null,
  ]);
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

  const canCreate = create?.kind==="granted";
  const canAssign = assign?.kind==="granted";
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
          key={initialRole} initialRole={initialRole}
          persons={[]}
          initialWindow={directory}
          readWindowAction={readPeopleDirectoryPage}
          orgUnits={orgUnitOptions}
          teams={teamOptions}
          activeSeason={activeSeason}
          canDelete={canDelete}
          canCreate={canCreate}
          canAssign={canAssign}
        />
        <ConsentCampaignPanel key={tenantId??"none"}/>
      </ListPagePattern>
    </PageShell>
  );
}
