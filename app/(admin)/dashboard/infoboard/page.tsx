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

export default async function InfoboardAdminPage() {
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

  return (
    <PageShell fullWidth>
      <ListPagePattern
        eyebrow="Spielbetrieb"
        title="Infoboards"
        description="Prüfe die Vorschau und verwalte Inhalte, Layout und Geräte je Infoboard."
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Infoboards" },
        ]}
      >
        <InboardOverview
          boards={boards}
          totalCount={counts.total}
          activeCount={counts.active}
          draftCount={counts.draft}
          disabledCount={counts.disabled}
          canDelete={canDelete}
        />
      </ListPagePattern>
    </PageShell>
  );
}
