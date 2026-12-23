import { PERMISSIONS, type PermissionKey } from "@/lib/permissions/permissions";

/**
 * Approved additive FC Allschwil VL module-access supplement, not a platform role.
 * Never auto-apply: review active memberships and tenant scope before reconciling
 * existing custom roles. Dedicated managers retain their narrower write grants.
 */
export const FCA_BOARD_MODULE_READ_KEYS: readonly PermissionKey[] = [
  PERMISSIONS.ORG_VIEW,
  PERMISSIONS.WEBSITE_VIEW,
  PERMISSIONS.TENANT_DOCUMENTATION_VIEW,
  PERMISSIONS.COMPETITIONS_VIEW,
  PERMISSIONS.ROLES_VIEW,
  PERMISSIONS.SEASONS_VIEW,
  PERMISSIONS.FACILITIES_VIEW,
  PERMISSIONS.USERS_VIEW,
  PERMISSIONS.FIXTURES_VIEW,
  PERMISSIONS.SPONSORING_VIEW,
];

/** Preview only; callers must explicitly authorize a tenant-scoped additive update. */
export function missingBoardModuleReadKeys(assigned: readonly string[]): PermissionKey[] {
  const existing = new Set(assigned);
  return FCA_BOARD_MODULE_READ_KEYS.filter(key => !existing.has(key));
}
