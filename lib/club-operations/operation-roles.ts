import "server-only";
import { noTenantDenial, tenantRoleGrant } from "../live-tenant-grant";
import { operatorRoleKey } from "@/lib/permissions/workflow-role-prerequisites";

export function activeAdmin(tenantId: string) {
  return {
    isActive: true,
    tenantMemberships: { some: { tenantId, isActive: true, tenant: { status: "ACTIVE" as const } } },
    ...noTenantDenial(tenantId,[operatorRoleKey]),
    userRoles:{some:tenantRoleGrant(tenantId,operatorRoleKey)}
  };
}
