/**
 * app/(admin)/dashboard/infoboard/page.tsx
 *
 * Infoboard management workspace — INFOBOARD-V2
 *
 * Route: /dashboard/infoboard
 *
 * Architecture:
 *   - Server component. Auth + tenant from session.
 *   - Lists all tenant Infoboards from DB.
 *   - Client component (InboardOverview) handles create/delete/duplicate.
 *   - No hard-coded Display 1 / Display 2 concept.
 */

import { notFound, redirect } from "next/navigation";
import { hasPermission } from "@/lib/permissions/has-permission";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import {
  INFOBOARD_READ_PERMISSIONS,
  INFOBOARD_WRITE_PERMISSIONS,
} from "@/lib/permissions/content-view-permissions";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { createEffectivePermissionResolver } from "@/lib/permissions/services/effective-permission-resolver";
import { prisma } from "@/lib/db/prisma";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { PageShell } from "@/components/ui/page";
import { ListPagePattern } from "@/components/ui/patterns";
import { listInfoboards, countInfoboards } from "@/lib/infoboard/queries";
import { InboardOverview } from "@/components/infoboard/v2/InboardOverview";

import { FirstBoard } from "@/components/infoboard/preview/FirstBoard";
import { StudioWorkspace } from "@/components/infoboard/preview/StudioWorkspace";
import { sessionCanWriteInfoboard } from "@/lib/permissions/content-view-access";

export default async function InfoboardAdminPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await requireAnyPermission([...INFOBOARD_READ_PERMISSIONS]);

  const canManageInfoboard = INFOBOARD_WRITE_PERMISSIONS.some((permission) =>
    hasPermission(session, permission),
  );
  if (!canManageInfoboard) {
    redirect("/dashboard/infoboard/preview");
  }

  const tenantContext = await getActiveTenant();
  if (!tenantContext) notFound();

  const resolver = createEffectivePermissionResolver(prisma);
  const canDelete = await resolver.hasTenantDeletionAuthority({
    userId: session.user.id,
    permission: PERMISSIONS.INFOBOARD_DELETE,
    tenantId: tenantContext.id,
  });

  const [boards, counts] = await Promise.all([
    listInfoboards(tenantContext.id),
    countInfoboards(tenantContext.id),
  ]);

  const firstBoard = boards.length === 0 && counts.total === 0 &&
    hasPermission(session, PERMISSIONS.INFOBOARD_MANAGE);

  const manager = (
        <InboardOverview
          boards={boards}
          totalCount={counts.total}
          activeCount={counts.active}
          draftCount={counts.draft}
          disabledCount={counts.disabled}
          canDelete={canDelete}
        />
  );

  return (
    <PageShell fullWidth>
      <ListPagePattern
        eyebrow="Veröffentlichen"
        title="Infoboards"
        description={firstBoard ? "Starte mit einem Tagesplan für deinen Verein." : "Prüfe das Programm und verwalte die Anzeigen deines Vereins."}
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Infoboards" },
        ]}
      >
        {firstBoard ? (
          <FirstBoard key={tenantContext.id} club={tenantContext.name}
            logo={tenantContext.logoUrl} color={tenantContext.primaryColor}
            sport={tenantContext.sportCategory} light={tenantContext.infoboardDisplayTheme === "LIGHT"} />
        ) : tenantContext.timezone ? (
          <StudioWorkspace
            fallbackSlug={boards.find(b=>b.templateType==="TAGESUEBERSICHT" && b.status!=="DISABLED")?.slug}
            searchParams={searchParams}
            tenant={{ ...tenantContext, timezone: tenantContext.timezone }}
            canManageStudio={sessionCanWriteInfoboard(session)}
            management={manager}
          />
        ) : manager}
      </ListPagePattern>
    </PageShell>
  );
}
