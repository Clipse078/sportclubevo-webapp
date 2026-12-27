import { PERMISSIONS, type PermissionKey } from "@/lib/permissions/permissions";
import { TENANT_ADMINISTRATION_PERMISSIONS } from "@/lib/permissions/tenant-administration";

/** Send direct messages within sender communication scope (club or team send rights). */
export const DIRECT_MESSAGE_SEND_ROUTE_PERMISSIONS: PermissionKey[] = [
  PERMISSIONS.COMMUNICATION_CLUB_SEND,
  PERMISSIONS.COMMUNICATION_TEAM_SEND,
  ...TENANT_ADMINISTRATION_PERMISSIONS,
];

export function tenantPermissionsIncludeDirectMessageSend(
  tenantPermissions: readonly string[],
): boolean {
  return DIRECT_MESSAGE_SEND_ROUTE_PERMISSIONS.some((key) => tenantPermissions.includes(key));
}

export type DirectMessageScope = "NONE" | "SCOPED" | "CLUB";

/** Keep the existing club-administration fallback, unless club send was
 * individually denied. A separately granted team-send remains team-scoped. */
export function directMessageScope(snapshot: {
  tenant: readonly string[];
  denied: ReadonlySet<string>;
}): DirectMessageScope {
  if (!snapshot.denied.has(PERMISSIONS.COMMUNICATION_CLUB_SEND) &&
      (snapshot.tenant.includes(PERMISSIONS.COMMUNICATION_CLUB_SEND) ||
        TENANT_ADMINISTRATION_PERMISSIONS.some(key => snapshot.tenant.includes(key)))) return "CLUB";
  if (!snapshot.denied.has(PERMISSIONS.COMMUNICATION_TEAM_SEND) &&
      snapshot.tenant.includes(PERMISSIONS.COMMUNICATION_TEAM_SEND)) return "SCOPED";
  return "NONE";
}
