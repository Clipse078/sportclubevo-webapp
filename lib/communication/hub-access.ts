import { clubDomainCapabilities, templateDomainCapabilities } from "@/lib/permissions/domain-access-policy";
import type { PermissionKey } from "@/lib/permissions/permissions";
import {
  CLUB_COMMUNICATION_SEND_ROUTE_PERMISSIONS,
  CLUB_COMMUNICATION_VIEW_ROUTE_PERMISSIONS,
} from "@/lib/communication/club/route-access";
import { INBOX_VIEW_PERMISSIONS } from "@/lib/communication/inbox/route-access";
import { PLATFORM_TEMPLATE_VIEW_ROUTE_PERMISSIONS } from "@/lib/communication/templates/route-access";
import { TENANT_ADMINISTRATION_PERMISSIONS } from "@/lib/permissions/tenant-administration";
import { ZIELGRUPPEN_VIEW_ROUTE_PERMISSIONS } from "@/lib/communication/zielgruppen/route-access";

/** Users who may open the Kommunikation module landing page. */
export const COMMUNICATION_HUB_ROUTE_PERMISSIONS: PermissionKey[] = [...new Set([
  ...TENANT_ADMINISTRATION_PERMISSIONS,
  ...INBOX_VIEW_PERMISSIONS,
  ...CLUB_COMMUNICATION_VIEW_ROUTE_PERMISSIONS,
  ...ZIELGRUPPEN_VIEW_ROUTE_PERMISSIONS,
  ...PLATFORM_TEMPLATE_VIEW_ROUTE_PERMISSIONS,
])];

export function tenantPermissionsIncludeAny(
  tenantPermissions: readonly string[],
  keys: readonly PermissionKey[],
): boolean {
  return keys.some((key) => tenantPermissions.includes(key));
}

export type CommunicationHubCapabilityAccess = {
  inbox: boolean;
  mitteilungen: boolean;
  mitteilungenSend: boolean;
  kampagnen: boolean;
  kampagnenSend: boolean;
  zielgruppen: boolean;
  vorlagen: boolean;
  emailSender: boolean;
};

export function resolveCommunicationHubCapabilityAccess(
  tenantPermissions: readonly string[],
): CommunicationHubCapabilityAccess {
  const clubView = tenantPermissionsIncludeAny(
    tenantPermissions,
    CLUB_COMMUNICATION_VIEW_ROUTE_PERMISSIONS,
  );
  const clubSend = tenantPermissionsIncludeAny(
    tenantPermissions,
    CLUB_COMMUNICATION_SEND_ROUTE_PERMISSIONS,
  );

  return {
    inbox: tenantPermissionsIncludeAny(tenantPermissions, INBOX_VIEW_PERMISSIONS),
    mitteilungen: clubView,
    mitteilungenSend: clubSend,
    kampagnen: clubView,
    kampagnenSend: clubSend,
    zielgruppen: tenantPermissionsIncludeAny(
      tenantPermissions,
      ZIELGRUPPEN_VIEW_ROUTE_PERMISSIONS,
    ),
    vorlagen: tenantPermissionsIncludeAny(
      tenantPermissions,
      PLATFORM_TEMPLATE_VIEW_ROUTE_PERMISSIONS,
    ),
    emailSender: tenantPermissionsIncludeAny(
      tenantPermissions,
      TENANT_ADMINISTRATION_PERMISSIONS,
    ),
  };
}

/** Intersection with the same live domain policy used by the destination.
 * Route keys alone are a navigation hint, never authority for these records. */
export function resolveLiveCommunicationHubCapabilityAccess(
  snapshot: { tenant: readonly string[]; denied: ReadonlySet<string>; legacyDomainAdmin: boolean },
): CommunicationHubCapabilityAccess {
  const routes = resolveCommunicationHubCapabilityAccess(snapshot.tenant);
  const club = clubDomainCapabilities(snapshot, snapshot.legacyDomainAdmin);
  const templates = templateDomainCapabilities(snapshot, snapshot.legacyDomainAdmin);
  return {
    ...routes,
    mitteilungen: routes.mitteilungen && club.canView,
    mitteilungenSend: routes.mitteilungenSend && club.canSend,
    kampagnen: routes.kampagnen && club.canView,
    kampagnenSend: routes.kampagnenSend && club.canSend,
    vorlagen: routes.vorlagen && templates.canView,
  };
}
