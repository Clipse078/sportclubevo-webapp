import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { requireTenantContext } from "@/lib/tenants/active-tenant";
import { authorize } from "./service";

export async function invoiceContext() {
  const session = await requireAnyPermission([PERMISSIONS.FINANCE_VIEW]);
  const tenant = await requireTenantContext();
  const userId = session.user!.id;
  const permissions = await getRequestEffectivePermissions(userId, tenant.id);
  const ctx = {
    tenantId: tenant.id,
    userId,
    permissionKeys: new Set([...permissions.platform, ...permissions.tenant]),
  };
  authorize(ctx);
  return { ctx, tenant };
}
