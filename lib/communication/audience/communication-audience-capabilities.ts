import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { createEffectivePermissionResolver } from "@/lib/permissions/services/effective-permission-resolver";
import type { CommunicationContextRef } from "@/lib/communication/platform/communication-context";
import { TENANT_ADMINISTRATION_PERMISSIONS } from "@/lib/permissions/tenant-administration";
import { resolveLiveDirectMessageScope } from "@/lib/communication/direct/live-direct-scope";
import { tenantPermissionsIncludeZielgruppenManage } from "@/lib/communication/zielgruppen/route-access";
import type { CommunicationAudienceDiscoverContextParam } from "@/lib/sce/list-selector/selector-authorization-context";

export type CommunicationAudienceCapabilities = {
  wholeOrganisation: boolean;
  orgUnits: boolean;
  teams: boolean;
  targetGroups: boolean;
  roles: boolean;
  persons: boolean;
  externalContacts: boolean;
};

export async function resolveCommunicationAudienceCapabilities(input: {
  tenantId: string;
  userId: string;
  context: CommunicationContextRef;
  discoverContext?: CommunicationAudienceDiscoverContextParam;
}): Promise<CommunicationAudienceCapabilities> {
  if (input.context.kind === "DIRECT") {
    const scope = input.context.tenantId === input.tenantId
      ? await resolveLiveDirectMessageScope(input) : "NONE";
    const club = scope === "CLUB";
    const allowed = scope !== "NONE";
    return {
      wholeOrganisation: club, orgUnits: allowed, teams: allowed,
      targetGroups: club, roles: allowed, persons: allowed, externalContacts: club,
    };
  }

  const resolver = createEffectivePermissionResolver(prisma);
  const { tenant } = await resolver.getEffectivePermissions({
    userId: input.userId,
    tenantId: input.tenantId,
  });

  const has = (key: string) => tenant.includes(key);

  if (input.discoverContext === "TARGET_GROUP_MANAGEMENT") {
    const canManage =
      tenantPermissionsIncludeZielgruppenManage(tenant) ||
      TENANT_ADMINISTRATION_PERMISSIONS.some((key) => has(key));
    return {
      wholeOrganisation: false,
      orgUnits: canManage,
      teams: canManage,
      targetGroups: false,
      roles: canManage,
      persons: canManage,
      externalContacts: canManage,
    };
  }

  const canSend = has(PERMISSIONS.COMMUNICATION_CLUB_SEND);
  return {
    wholeOrganisation: canSend,
    orgUnits: canSend,
    teams: canSend,
    targetGroups: canSend,
    roles: canSend,
    persons: canSend,
    externalContacts: canSend,
  };
}
