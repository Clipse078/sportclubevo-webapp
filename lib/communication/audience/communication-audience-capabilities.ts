import { canReadCommunicationContactDetails, readLiveCommunicationContactDetails } from "./contact-access";
import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";
import type { CommunicationContextRef } from "@/lib/communication/platform/communication-context";
import { resolveLiveDirectMessageScope } from "@/lib/communication/direct/live-direct-scope";
import { tenantPermissionsIncludeZielgruppenManage } from "@/lib/communication/zielgruppen/route-access";
import { clubDomainCapabilities } from "@/lib/permissions/domain-access-policy";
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
      targetGroups: club, roles: allowed, persons: allowed, externalContacts: club && await readLiveCommunicationContactDetails(input.tenantId,input.userId),
    };
  }

  const inactive = {
    wholeOrganisation: false, orgUnits: false, teams: false, targetGroups: false,
    roles: false, persons: false, externalContacts: false,
  };
  if (input.context.kind !== "ORGANISATION" || input.context.tenantId !== input.tenantId) return inactive;
  const tenant = await prisma.tenant.findFirst({where:{id:input.tenantId,status:"ACTIVE"},select:{key:true}});
  if (!tenant) return inactive;
  const effective = await readFreshRecordSources(prisma,{tenantId:input.tenantId,tenantKey:tenant.key,userId:input.userId});
  if (!effective) return inactive;

  if (input.discoverContext === "TARGET_GROUP_MANAGEMENT") {
    const canManage = !effective.denied.has(PERMISSIONS.COMMUNICATION_ZIELGRUPPEN_MANAGE) &&
      tenantPermissionsIncludeZielgruppenManage([...effective.tenant,...effective.platform]);
    return {
      wholeOrganisation: false,
      orgUnits: canManage,
      teams: canManage,
      targetGroups: false,
      roles: canManage,
      persons: canManage,
      externalContacts: canManage && canReadCommunicationContactDetails(effective),
    };
  }

  const canSend = clubDomainCapabilities(effective,effective.legacyDomainAdmin).canSend;
  return {
    wholeOrganisation: canSend,
    orgUnits: canSend,
    teams: canSend,
    targetGroups: canSend,
    roles: canSend,
    persons: canSend,
    externalContacts: canSend && canReadCommunicationContactDetails(effective),
  };
}

/** If rights narrowed during a private read, do not return its earlier data. */
export function audienceCapabilitiesNarrowed(before: CommunicationAudienceCapabilities, after: CommunicationAudienceCapabilities): boolean {
  return (Object.keys(before) as Array<keyof CommunicationAudienceCapabilities>).some(key => before[key] && !after[key]);
}

export const audienceSearchCapability = {
  person: "persons", team: "teams", orgUnit: "orgUnits", role: "roles",
  targetGroup: "targetGroups", external: "externalContacts",
} as const;
