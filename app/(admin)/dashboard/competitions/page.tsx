/**
 * /dashboard/competitions
 *
 * Admin overview of canonical Competition records.
 * Shows all competitions for the active tenant, with search, provider filter,
 * and archived toggle. Provides SFV sync trigger and manual creation for all
 * tenants — no provider required.
 *
 * German UI. Responsive. Server Component with client-side interactions.
 */

import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { createEffectivePermissionResolver } from "@/lib/permissions/services/effective-permission-resolver";
import { prisma } from "@/lib/db/prisma";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import { getActiveRenderMembership } from "@/lib/permissions/active-render-membership";
import { competitionDirectoryFilters } from "@/lib/competitions/directory-filters";
import { getCompetitionDirectoryPage } from "@/lib/competitions/queries";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { PageShell } from "@/components/ui/page";
import { ListPagePattern } from "@/components/ui/patterns";
import CompetitionsListWorkspace from "@/components/admin/competitions/CompetitionsListWorkspace";
import type { CompetitionFilterParams } from "@/lib/competitions/dto";

type CompetitionsPageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function CompetitionsPage({ searchParams }: CompetitionsPageProps) {
  const session = await requireAnyPermission([
    PERMISSIONS.COMPETITIONS_VIEW,
    PERMISSIONS.COMPETITIONS_MANAGE,
  ]);

  const tenant = await getActiveTenant();
  const tenantId = tenant?.id;

  const userId = session.user.effectiveUserId ?? session.user.id;
  if (!tenantId || !await getActiveRenderMembership(prisma, userId, tenantId)) {
    return (
      <PageShell fullWidth>
        <div className="text-red-600 text-sm">Kein Mandanten-Kontext verfügbar.</div>
      </PageShell>
    );
  }

  const params = (await searchParams) ?? {};
  const filters: CompetitionFilterParams = {
    search: first(params.search)?.trim(),
    provider: first(params.provider),
    includeArchived: first(params.includeArchived) === "true",
    ...competitionDirectoryFilters(first(params.externalSeasonId), first(params.competitionType), first(params.gender)),
  };

  const { tenant: local, platform } = await getRequestEffectivePermissions(userId, tenantId);
  const permissions = new Set([...local, ...platform]);
  const canManage = permissions.has(PERMISSIONS.COMPETITIONS_MANAGE);
  if (!canManage && !permissions.has(PERMISSIONS.COMPETITIONS_VIEW)) {
    return <PageShell fullWidth><p role="alert">Kein Zugriff auf Wettkämpfe.</p></PageShell>;
  }
  const actingAsSelf = !session.user.isImpersonating && userId === session.user.id;
  const [directory, canDelete] = await Promise.all([
    getCompetitionDirectoryPage(tenantId, filters, Number(first(params.page))),
    canManage && actingAsSelf && createEffectivePermissionResolver(prisma).hasTenantDeletionAuthority({
      userId, permission: PERMISSIONS.COMPETITIONS_DELETE, tenantId,
    }),
  ]);

  return (
    <PageShell fullWidth>
      <ListPagePattern
        eyebrow="Administration"
        title="Wettkämpfe"
        description="Ligen, Cups und Turnierserien nach Anbieter und Saison."
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Wettkämpfe" },
        ]}
      >
        <CompetitionsListWorkspace
          key={JSON.stringify([tenantId, userId])}
          {...directory}
          canSync={actingAsSelf && canManage && permissions.has(PERMISSIONS.TENANTS_MANAGE)}
          canManage={canManage}
          canDelete={canDelete}
          initialSearch={first(params.search) ?? ""}
          initialProvider={filters.provider ?? ""}
          initialIncludeArchived={filters.includeArchived}
          hasSearchFilter={Boolean(filters.search || filters.provider || filters.externalSeasonId || filters.competitionType || filters.gender || filters.includeArchived)}
        />
      </ListPagePattern>
    </PageShell>
  );
}
