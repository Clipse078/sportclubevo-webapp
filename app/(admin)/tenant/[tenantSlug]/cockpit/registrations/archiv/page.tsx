import { packRegistrations } from "@/lib/registrations/registration-rows";
import RegistrationInbox from "@/components/admin/registrations/RegistrationInbox";
import { hasPermission } from "@/lib/permissions/has-permission";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { listEligibleRegistrationCoordinatorsForTenant } from "@/lib/registrations/coordinator-queries";
import { listRegistrationsForTenant } from "@/lib/registrations/queries";
import { ARCHIVE_STATUSES } from "@/lib/registrations/status";
import { requireTenantContextForSlug } from "@/lib/tenants/active-tenant";
import { prisma } from "@/lib/db/prisma";
import { PageShell } from "@/components/ui/page/PageShell";
import { ListPagePattern } from "@/components/ui/patterns/ListPagePattern";
import RegistrationWorkspaceTabs from "@/components/admin/registrations/RegistrationWorkspaceTabs";

type Props = {
  params: Promise<{
    tenantSlug: string;
  }>;
};

export default async function TenantRegistrationArchivePage({ params }: Props) {
  const { tenantSlug } = await params;

  const tenantContext = await requireTenantContextForSlug(tenantSlug);
  const tenantId = tenantContext.id;

  const session = await requireAnyPermission(
    [PERMISSIONS.REGISTRATIONS_VIEW, PERMISSIONS.REGISTRATIONS_EDIT, PERMISSIONS.REGISTRATIONS_DELETE],
    tenantId,
  );

  const canEdit = hasPermission(session, PERMISSIONS.REGISTRATIONS_EDIT);
  const [registrations, eligibleCoordinators, targetGroups, scopeOptions] = await Promise.all([
    listRegistrationsForTenant(tenantSlug, ARCHIVE_STATUSES),
    listEligibleRegistrationCoordinatorsForTenant(tenantSlug),
    prisma.targetGroup.findMany({
      where: {
        status: "ACTIVE",
        OR: [{ tenantId }, { tenantId: null }],
      },
      orderBy: { name: "asc" },
      select: { id: true, name: true, key: true },
    }),
    canEdit
      ? import("@/lib/registrations/waiting-list-scope-options").then(({ getWaitingListScopeOptionsForTenant }) =>
          getWaitingListScopeOptionsForTenant(tenantSlug))
      : { orgUnits: [], teamSeasons: [] },
  ]);

  const canDelete = hasPermission(session, PERMISSIONS.REGISTRATIONS_DELETE);
  const currentUserId = session.user?.effectiveUserId ?? session.user?.id ?? null;

  return (
    <PageShell fullWidth>
      <ListPagePattern
        eyebrow="Registrierungen"
        title="Archiv"
        description="Abgeschlossene Anmeldungen."
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Registrierungen", href: `/tenant/${tenantSlug}/cockpit/registrations` },
          { label: "Archiv" },
        ]}
        contextTabs={<RegistrationWorkspaceTabs tenantSlug={tenantSlug} />}
      >
      <RegistrationInbox
        tenantSlug={tenantSlug}
        initialRegistrations={packRegistrations(registrations)}
        workspaceMode="archive"
        canEdit={canEdit}
        canDelete={canDelete}
        locale={tenantContext.locale ?? undefined}
        timezone={tenantContext.timezone ?? undefined}
        eligibleCoordinators={eligibleCoordinators}
        targetGroups={targetGroups}
        orgUnits={scopeOptions.orgUnits}
        teamSeasons={scopeOptions.teamSeasons}
        currentUserId={currentUserId}
        suppressPageTitle
      />
      </ListPagePattern>
    </PageShell>
  );
}
