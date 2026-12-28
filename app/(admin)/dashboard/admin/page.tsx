import { PageShell } from "@/components/ui/page";
import { ListPagePattern } from "@/components/ui/patterns";
import { AdminHubView } from "@/components/admin/admin-hub/AdminHubView";
import { requireTenantAdministration } from "@/lib/permissions/require-tenant-administration";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import { buildAdminHubGroupsForUser } from "@/lib/nav/admin-hub-catalog";
import type { PermissionKey } from "@/lib/permissions/permissions";

export const dynamic = "force-dynamic";

export default async function AdminHubPage() {
  const session = await requireTenantAdministration();
  const tenantId = session.user.activeTenantId ?? undefined;
  const { platform, tenant } = await getRequestEffectivePermissions(session.user.id, tenantId);
  const permissionKeys = [...new Set([...platform, ...tenant])] as PermissionKey[];
  const user = session.user;
  const isOwnTenantSession = !!tenantId && !user.isImpersonating &&
    (!user.effectiveUserId || user.effectiveUserId === user.id) && (!user.actorUserId || user.actorUserId === user.id);
  const groups = buildAdminHubGroupsForUser(permissionKeys, isOwnTenantSession ? tenant : []);

  return (
    <PageShell>
      <ListPagePattern
        eyebrow="Admin"
        title="Admin"
        description="Vereinsweite Einstellungen, Zugriffe und Administration."
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Admin" },
        ]}
      >
        <AdminHubView groups={groups} />
      </ListPagePattern>
    </PageShell>
  );
}
