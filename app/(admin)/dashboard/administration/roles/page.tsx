import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { requireActiveTenantId } from "@/lib/tenants/active-tenant";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { TENANT_ROLES_VIEW } from "@/lib/roles/access";
import {
  getActorDelegatableTenantPermissionKeys,
  getTenantPermissionCatalog,
  getTenantRolesOverview,
} from "@/lib/roles/tenant-queries";
import TenantRolesOverviewDenseTable from "@/components/admin/roles/TenantRolesOverviewDenseTable";
import CreateTenantRoleTrigger from "@/components/admin/roles/CreateTenantRoleTrigger";
import { SceEmptyState } from "@/components/sce/feedback/SceEmptyState";
import { SCE_DENSE_OPERATIONAL_PAGE_ROOT_CLASS } from "@/lib/design-system/sce-density-border-micro-ux";
import { SCE_WORKSPACE_HEADER_ACTIONS_CLASS } from "@/lib/design-system/sce-responsive-accessibility-micro-ux";

export default async function TenantRolesOverviewPage() {
  const tenantId = await requireActiveTenantId();
  const session = await requireAnyPermission(TENANT_ROLES_VIEW, tenantId);
  const rights = await getRequestEffectivePermissions(session.user.effectiveUserId ?? session.user.id, tenantId);
  const canManage = rights.tenant.includes(PERMISSIONS.ROLES_MANAGE);

  const [roles, moduleGroups, actorDelegatablePermissionKeys] = await Promise.all([
    getTenantRolesOverview(tenantId),
    canManage ? getTenantPermissionCatalog() : Promise.resolve([]),
    canManage ? getActorDelegatableTenantPermissionKeys(tenantId, session.user.id) : Promise.resolve([]),
  ]);

  return (
    <div className={SCE_DENSE_OPERATIONAL_PAGE_ROOT_CLASS} data-testid="roles-overview-page-root">
      {canManage && roles.length > 0 ? <div className={SCE_WORKSPACE_HEADER_ACTIONS_CLASS}>
        <CreateTenantRoleTrigger
          moduleGroups={moduleGroups}
          actorDelegatablePermissionKeys={actorDelegatablePermissionKeys}
        />
      </div> : null}

      {roles.length === 0 ? (
        <SceEmptyState
          variant="FIRST_USE"
          layout="compact-stacked"
          icon={<ProductDomainSceIcon name="roles-access" size={24} />}
          title="Keine Rollen vorhanden"
          description={canManage ? "Erstelle die erste Rolle für diesen Verein." : "Für diesen Verein sind noch keine Rollen vorhanden."}
          primaryAction={canManage ? (
            <CreateTenantRoleTrigger
              moduleGroups={moduleGroups}
              actorDelegatablePermissionKeys={actorDelegatablePermissionKeys}
              inlineOnly
            />
          ) : undefined}
          data-testid="roles-empty-first-use"
        />
      ) : (
        <TenantRolesOverviewDenseTable roles={roles} />
      )}
    </div>
  );
}
