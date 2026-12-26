import Link from "next/link";
import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";
import { notFound } from "next/navigation";
import { ArrowLeft, CheckCircle2, XCircle } from "lucide-react";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { FCA_BOARD_MODULE_READ_KEYS, FCA_BOARD_MODULE_READ_LABELS, missingBoardModuleManageKeys, missingBoardModuleReadKeys } from "@/lib/roles/board-module-access-policy";
import { getActiveTenant, requireActiveTenantId } from "@/lib/tenants/active-tenant";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import { TENANT_ROLES_VIEW, TENANT_ROLES_ASSIGN, canSeeRoleMemberIdentities } from "@/lib/roles/access";
import { getTenantPermissionCatalog, getTenantRoleDetail } from "@/lib/roles/tenant-queries";
import { createEffectivePermissionResolver } from "@/lib/permissions/services/effective-permission-resolver";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { prisma } from "@/lib/db/prisma";
import RoleScopeBadge from "@/components/admin/roles/RoleScopeBadge";
import ProtectedRoleBadge from "@/components/admin/roles/ProtectedRoleBadge";
import RoleDeleteButton from "@/components/admin/roles/RoleDeleteButton";
import AdminStatusPill from "@/components/admin/shared/AdminStatusPill";
import TenantRoleDetailsForm from "@/components/admin/roles/TenantRoleDetailsForm";
import TenantRolePermissionEditor from "@/components/admin/roles/TenantRolePermissionEditor";
import { SCE_DENSE_OPERATIONAL_PAGE_ROOT_CLASS } from "@/lib/design-system/sce-density-border-micro-ux";

type PageProps = { params: Promise<{ id: string }> };

export default async function TenantRoleDetailPage({ params }: PageProps) {
  const tenantId = await requireActiveTenantId();
  const session = await requireAnyPermission(TENANT_ROLES_VIEW, tenantId);

  const rights = await getRequestEffectivePermissions(session.user.effectiveUserId ?? session.user.id, tenantId);
  const canManage = rights.tenant.includes(PERMISSIONS.ROLES_MANAGE);
  const canAssign = TENANT_ROLES_ASSIGN.some(key => rights.tenant.includes(key));
  const canSeeMembers = canSeeRoleMemberIdentities(rights.tenant);
  const { id } = await params;
  const [role, moduleGroups] = await Promise.all([
    getTenantRoleDetail(tenantId, id, canSeeMembers),
    getTenantPermissionCatalog(),
  ]);

  if (!role) notFound();
  const isBoardRole = role.name === "Vorstandsmitglied" || role.name === "Vereinsleitung (Pilot)";
  const boardGaps = isBoardRole && (await getActiveTenant())?.key === "fc-allschwil"
    ? missingBoardModuleReadKeys(role.permissions.map(p => p.key)) : null;

  const boardManageGaps = boardGaps === null ? null : missingBoardModuleManageKeys(role.permissions.map(p => p.key));

  // Resolve permanent-delete authority (only for non-system roles)
  let canDelete = false;
  if (canManage && !role.isSystem) {
    const resolver = createEffectivePermissionResolver(prisma);
    canDelete = await resolver.hasTenantDeletionAuthority({
      userId: session.user.effectiveUserId ?? session.user.id,
      permission: PERMISSIONS.ROLES_DELETE,
      tenantId,
    });
  }

  return (
    <div className={`${SCE_DENSE_OPERATIONAL_PAGE_ROOT_CLASS} space-y-8`} data-testid="roles-detail-page-root">
      <div>
        <Link
          href="/dashboard/administration/roles"
          className="mb-4 inline-flex items-center gap-1.5 text-[0.8rem] font-medium text-[var(--text-2)] hover:text-[var(--foreground)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Alle Rollen
        </Link>

        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[var(--radius-xl)] bg-[var(--blue-light)]">
              <ProductDomainSceIcon name="roles-access" size={24} className="h-6 w-6 text-[var(--blue)]" />
            </div>
            <div>
              <h3 className="text-2xl font-bold tracking-tight text-[var(--blue)]">{role.name}</h3>
              {role.description && <p className="mt-1 text-sm text-[var(--text-2)] [overflow-wrap:anywhere]">{role.description}</p>}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <RoleScopeBadge scope="TENANT" />
            {role.isSystem && <ProtectedRoleBadge />}
            {role.isArchived ? (
              <AdminStatusPill label="Archiviert" tone="muted" />
            ) : (
              <AdminStatusPill label="Aktiv" tone="success" />
            )}
            {canDelete ? (
              <RoleDeleteButton
                roleId={role.id}
                roleName={role.name}
                roleKey={role.key}
              />
            ) : null}
          </div>
        </div>
      </div>

      {boardGaps !== null && <section aria-label="VL-Modulzugriff" className="rounded-xl border border-[var(--border)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-semibold text-sm">VL-Modulzugriff</h4>
          <AdminStatusPill label={`${FCA_BOARD_MODULE_READ_KEYS.length - boardGaps.length}/${FCA_BOARD_MODULE_READ_KEYS.length} Leserechte`} tone={boardGaps.length ? "warning" : "success"} />
        </div>
        {boardGaps.length > 0 ? <p className="mt-2 text-sm text-[var(--muted)]">Zugriff prüfen: {boardGaps.map(key => FCA_BOARD_MODULE_READ_LABELS[key] ?? key).join(" · ")}.</p> : <p className="mt-2 text-sm text-[var(--muted)]">Alle freigegebenen VL-Leserechte sind in dieser Rolle enthalten.</p>}
        {boardManageGaps !== null && <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-sm">Sponsoring verwalten</span>
          <AdminStatusPill label={boardManageGaps.length ? "Fehlt" : "Aktiv"} tone={boardManageGaps.length ? "warning" : "success"} />
        </div>}
      </section>}

      <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1fr)_380px] [&>*]:min-w-0">
        <div className="space-y-6">
          {canManage && <div className="sce-detail-section">
            <div className="sce-detail-section-header">
              <p className="text-sm font-semibold text-[var(--foreground)]">Rollendetails</p>
            </div>
            <div className="sce-detail-section-body">
              <TenantRoleDetailsForm
                roleId={role.id}
                initialName={role.name}
                initialUpdatedAt={role.updatedAt.toISOString()}
                initialPermissionKeys={role.permissions.map(p => p.key)}
                initialDescription={role.description}
                isArchived={role.isArchived}
                isSystem={role.isSystem}
              />
            </div>
          </div>}

          <div>
            <TenantRolePermissionEditor
              key={role.id}
              roleId={role.id}
              roleName={role.name}
              isArchived={role.isArchived}
              moduleGroups={moduleGroups}
              initialAssignedKeys={role.permissions.map((p) => p.key)}
              lockedKeys={role.lockedPermissionKeys}
              readOnly={!canManage}
            />
          </div>
        </div>

        <div className="space-y-6">
          <div className="sce-detail-section">
            <div className="sce-detail-section-header">
              <div className="flex items-center gap-2">
                <ProductDomainSceIcon name="people" size={16} className="h-4 w-4 text-[var(--muted)]" />
                <p className="text-sm font-semibold text-[var(--foreground)]">Zugewiesene Benutzer</p>
              </div>
              <span className="shrink-0 rounded-full bg-[var(--surface-3)] px-2.5 py-1 text-[0.72rem] font-semibold tabular-nums text-[var(--text-2)]">
                {role.assignedUserCount}
              </span>
            </div>
            <div className="sce-detail-section-body">
              {!canSeeMembers ? (
                <p className="text-sm text-[var(--muted)]">Personendetails sind für diese Rolle nicht freigegeben.</p>
              ) : role.assignedUsers.length === 0 ? (
                <p className="py-4 text-center text-[0.82rem] text-[var(--muted)]">
                  Keine Benutzer zugewiesen.
                </p>
              ) : (
                <div className="divide-y divide-[var(--border)]">
                  {role.assignedUsers.map((user) => (
                    <div key={user.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                      <div className="min-w-0">
                        <p className="min-w-0 [overflow-wrap:anywhere] text-sm font-medium text-[var(--foreground)]">
                          {user.firstName} {user.lastName}
                        </p>
                        <p className="min-w-0 [overflow-wrap:anywhere] text-[0.75rem] text-[var(--muted)]">{user.email}</p>
                      </div>
                      {user.membershipIsActive ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" aria-label="Aktives Mitglied" />
                      ) : (
                        <XCircle className="h-4 w-4 shrink-0 text-[var(--muted)]" aria-label="Inaktive Mitgliedschaft" />
                      )}
                    </div>
                  ))}
                </div>
              )}
              {canAssign && <Link
                href="/dashboard/administration/roles/assignments"
                className="mt-3 inline-flex items-center gap-1.5 text-[0.78rem] font-medium text-[var(--blue)] hover:underline"
              >
                Zuweisungen verwalten
              </Link>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
