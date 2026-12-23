import { PERMISSIONS, type PermissionKey } from "@/lib/permissions/permissions";

/**
 * Approved additive FC Allschwil VL module-access supplement, not a platform role.
 * Never auto-apply: review active memberships and tenant scope before reconciling
 * existing custom roles. The approved operational grant is deliberately separate from read access.
 * Keep unrelated write, finance, send and administration grants unchanged.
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

/** Owner-approved, tenant-specific operational supplement for VL members. */
export const FCA_BOARD_MODULE_MANAGE_KEYS: readonly PermissionKey[] = [
  PERMISSIONS.SPONSORING_MANAGE,
];

/** Read-only diagnostic; never applies a permission or bypasses overrides. */
export function missingBoardModuleManageKeys(assigned: readonly string[]): PermissionKey[] {
  const existing = new Set(assigned);
  return FCA_BOARD_MODULE_MANAGE_KEYS.filter(key => !existing.has(key));
}

/** Preview only; callers must explicitly authorize a tenant-scoped additive update. */
export function missingBoardModuleReadKeys(assigned: readonly string[]): PermissionKey[] {
  const existing = new Set(assigned);
  return FCA_BOARD_MODULE_READ_KEYS.filter(key => !existing.has(key));
}

/** Display labels for the approved review; the diagnostic never grants access. */
export const FCA_BOARD_MODULE_READ_LABELS: Readonly<Record<string, string>> = {
  [PERMISSIONS.ORG_VIEW]: "Vereinsdaten & Referenzvereine",
  [PERMISSIONS.WEBSITE_VIEW]: "Website",
  [PERMISSIONS.TENANT_DOCUMENTATION_VIEW]: "Dokumentation",
  [PERMISSIONS.COMPETITIONS_VIEW]: "Wettkämpfe",
  [PERMISSIONS.ROLES_VIEW]: "Rollen & Berechtigungen",
  [PERMISSIONS.SEASONS_VIEW]: "Saisons",
  [PERMISSIONS.FACILITIES_VIEW]: "Anlagen & Ressourcen",
  [PERMISSIONS.USERS_VIEW]: "Personen & Zugänge",
  [PERMISSIONS.FIXTURES_VIEW]: "Spielplan",
  [PERMISSIONS.SPONSORING_VIEW]: "Sponsoring",
};
