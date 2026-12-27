import { PERMISSIONS, type PermissionKey } from "@/lib/permissions/permissions";
import { TENANT_ADMINISTRATION_PERMISSIONS } from "@/lib/permissions/tenant-administration";

export const INBOX_VIEW_PERMISSIONS: PermissionKey[] = [
  PERMISSIONS.COMMUNICATION_INBOX_VIEW,
  PERMISSIONS.COMMUNICATION_INBOX_MANAGE,
  PERMISSIONS.COMMUNICATION_INBOX_REPLY,
  PERMISSIONS.COMMUNICATION_INBOX_SETTINGS,
  ...TENANT_ADMINISTRATION_PERMISSIONS,
];

export const INBOX_MANAGE_PERMISSIONS: PermissionKey[] = [
  PERMISSIONS.COMMUNICATION_INBOX_MANAGE,
  ...TENANT_ADMINISTRATION_PERMISSIONS,
];

export const INBOX_REPLY_PERMISSIONS: PermissionKey[] = [
  PERMISSIONS.COMMUNICATION_INBOX_REPLY,
  PERMISSIONS.COMMUNICATION_INBOX_MANAGE,
  ...TENANT_ADMINISTRATION_PERMISSIONS,
];

export const INBOX_SETTINGS_PERMISSIONS: PermissionKey[] = [
  PERMISSIONS.COMMUNICATION_INBOX_SETTINGS,
  ...TENANT_ADMINISTRATION_PERMISSIONS,
];

export function tenantPermissionsIncludeInboxView(tenantPermissions: readonly string[]): boolean {
  return INBOX_VIEW_PERMISSIONS.some((key) => tenantPermissions.includes(key));
}

/** Settings are sensitive and distinct from ordinary inbox reading. Explicit
 * individual denial must not be restored by a legacy club admin route key. */
export function canViewInboxMailboxSettings(snapshot: {
  tenant: readonly string[];
  denied: ReadonlySet<string>;
}): boolean {
  return !snapshot.denied.has(PERMISSIONS.COMMUNICATION_INBOX_SETTINGS)
    && INBOX_SETTINGS_PERMISSIONS.some(key => snapshot.tenant.includes(key));
}

/** A separate explicit denial remains binding even for an existing manager
 * or tenant administrator. Independent reply grants remain independent of
 * manage; view implications are retained for existing granted operations. */
export function inboxOperationCapabilities(snapshot: {
  tenant: readonly string[];
  denied: ReadonlySet<string>;
}) {
  const canView = tenantPermissionsIncludeInboxView(snapshot.tenant);
  const manageDenied = snapshot.denied.has(PERMISSIONS.COMMUNICATION_INBOX_MANAGE);
  const replyDenied = snapshot.denied.has(PERMISSIONS.COMMUNICATION_INBOX_REPLY);
  const canManage = canView && !manageDenied &&
    INBOX_MANAGE_PERMISSIONS.some(key => snapshot.tenant.includes(key));
  const canReply = canView && !replyDenied &&
    INBOX_REPLY_PERMISSIONS.some(key => snapshot.tenant.includes(key));
  return { canView, canManage, canReply, manageDenied, replyDenied };
}
