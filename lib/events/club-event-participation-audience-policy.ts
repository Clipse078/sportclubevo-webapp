import type { Prisma } from "@prisma/client";
import { activeRootedOrgUnitWhere } from "@/lib/org/active-unit-tree";
import { PERMISSIONS } from "@/lib/permissions/permissions";

/** Shared by interactive audience, list, batched counts and invalidation readers.
 * Stale/foreign records must never contribute targets or expose their labels. */
export function clubEventAudiencePersonWhere(tenantId: string): Prisma.PersonWhereInput {
  return { tenantId, isActive: true, tenant: { status: "ACTIVE" } };
}

export function clubEventAudienceTeamWhere(tenantId: string): Prisma.TeamWhereInput {
  return { tenantId, isActive: true, tenant: { status: "ACTIVE" } };
}

export function clubEventAudienceRoleWhere(tenantId: string): Prisma.RoleWhereInput {
  return { tenantId, scope: "TENANT", isArchived: false, isTemplate: false, tenant: { status: "ACTIVE" } };
}

export function clubEventAudienceEventWhere(tenantId: string): Prisma.EventWhereInput {
  return { tenantId, type: "OTHER", tenant: { status: "ACTIVE" } };
}

export function clubEventAudienceEntryWhere(
  tenantId: string,
  eventIds: readonly string[],
  includeArchived = false,
): Prisma.EventParticipationAudienceEntryWhereInput {
  return {
    tenantId,
    eventId: { in: [...eventIds] },
    event: {
      ...clubEventAudienceEventWhere(tenantId),
      ...(!includeArchived ? { status: { not: "ARCHIVED" } } : {}),
    },
    OR: [
      { kind: "PERSON", person: clubEventAudiencePersonWhere(tenantId) },
      { kind: "TEAM", team: clubEventAudienceTeamWhere(tenantId) },
      { kind: "ORG_UNIT", orgUnit: activeRootedOrgUnitWhere(tenantId) },
      { kind: "ROLE", role: clubEventAudienceRoleWhere(tenantId) },
    ],
  };
}

/** Existing event permissions; no new role grants or administrator bypass. */
export function clubEventAudienceCapabilities(sources: {
  tenant: readonly string[];
  platform: readonly string[];
  denied: ReadonlySet<string>;
}) {
  const has = (key: string) => !sources.denied.has(key)
    && (sources.tenant.includes(key) || sources.platform.includes(key));
  const canManage = has(PERMISSIONS.EVENTS_MANAGE);
  return { canView: has(PERMISSIONS.EVENTS_VIEW) || canManage, canManage };
}

export type ClubEventAudienceReference = {
  kind: string;
  personId: string | null;
  teamId: string | null;
  orgUnitId: string | null;
  roleId: string | null;
};

export const clubEventAudienceReferenceSelect = {
  kind: true, personId: true, teamId: true, orgUnitId: true, roleId: true,
} as const satisfies Prisma.EventParticipationAudienceEntrySelect;
