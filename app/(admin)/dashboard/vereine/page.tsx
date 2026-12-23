import { notFound } from "next/navigation";
import ClubCreateTrigger from "@/components/admin/club-directory/ClubCreateTrigger";

import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { hasPermission } from "@/lib/permissions/has-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import ClubDirectorySearchableList from "@/components/admin/club-directory/ClubDirectorySearchableList";
import { ListPagePattern } from "@/components/ui/patterns";
import { PageShell } from "@/components/ui/page";
import {
  parseClubDirectoryProviderFilter,
  parseClubDirectoryTeamsFilter,
} from "@/lib/club-directory/directory-view-filters";
import { VEREINE_PAGE_CONTENT_WIDTH_CLASS } from "@/lib/club-directory/vereine-page-layout";
import { cn } from "@/lib/cn";

type PageProps = {
  searchParams: Promise<{ view?: string; provider?: string; teams?: string; q?: string }>;
};

export default async function VereinePage({ searchParams }: PageProps) {
  const session = await requireAnyPermission([PERMISSIONS.ORG_VIEW, PERMISSIONS.ORG_MANAGE]);
  const canManage = hasPermission(session, PERMISSIONS.ORG_MANAGE);
  const tenant = await getActiveTenant();
  if (!tenant) notFound();

  const { view, provider, teams, q } = await searchParams;
  const showArchived = view === "archived";
  const providerFilter = parseClubDirectoryProviderFilter(provider);
  const teamsFilter = parseClubDirectoryTeamsFilter(teams);

  return (
    <PageShell fullWidth>
      <ListPagePattern
        className={cn("w-full", VEREINE_PAGE_CONTENT_WIDTH_CLASS)}
        eyebrow="Organisation"
        title="Vereine"
        description="Externe Vereine, Teams und Anbieter-Verknüpfungen."
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Vereine" }]}
        headerActions={canManage ? <ClubCreateTrigger /> : undefined}
      >
        <ClubDirectorySearchableList
          canManage={canManage}
          showArchived={showArchived}
          providerFilter={providerFilter}
          teamsFilter={teamsFilter}
          initialQuery={q ?? ""}
        />
      </ListPagePattern>
    </PageShell>
  );
}
