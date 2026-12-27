import { redirect } from "next/navigation";
import UsersSearchableList from "@/components/admin/users/UsersSearchableList";
import PlatformUserCreateTrigger from "@/components/admin/users/PlatformUserCreateTrigger";
import RoleManagementCard from "@/components/admin/users/RoleManagementCard";
import { PageShell } from "@/components/ui/page";
import { ListPagePattern } from "@/components/ui/patterns";
import { requirePlatformPagePermission } from "@/lib/permissions/require-platform-page-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { getPlatformRolesListData, getUsersListData } from "@/lib/users/queries";

export default async function UsersPage() {
  const session = await requirePlatformPagePermission(PERMISSIONS.USERS_MANAGE);

  // Club Admins with an active tenant context use the tenant People & Access flow.
  if (session.user?.activeTenantId) {
    redirect("/dashboard/admin/people-access");
  }
  const currentUserId = session.user.effectiveUserId ?? session.user.id;
  const users = await getUsersListData();
  // RPERM-05-C1: this platform-only card mutates roles through
  // /api/roles/[id] (PLATFORM-scope guarded) — only ever list PLATFORM
  // roles here, never a tenant role a platform admin cannot actually save.
  const roles = await getPlatformRolesListData();

  return (
    <PageShell fullWidth>
      <ListPagePattern
        eyebrow="Benutzer & Rollen"
        title="Benutzer"
        description="Alle Benutzerkonten im System — Rollen, Status und Zugriffe auf einen Blick."
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Benutzer" },
        ]}
        headerActions={<PlatformUserCreateTrigger />}
      >
      <UsersSearchableList currentUserId={currentUserId} initialUsers={users} />

      <RoleManagementCard initialRoles={roles} />
      </ListPagePattern>
    </PageShell>
  );
}
