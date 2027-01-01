// Server-side only: preserve the existing live API authority and tenant projection.
import { prisma } from "@/lib/db/prisma";
import { requireApiPermission } from "@/lib/permissions/require-api-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { getTenantFromSession } from "@/lib/tenants/queries";
import { getEligibleOrgUnitsForTeamSeason } from "@/lib/teams/team-season-service";
import {
  getRegistrationEligibleSeasons,
  getExistingTeamsForTenant,
  getUnmappedFederationTeams,
} from "@/lib/teams/team-registration-service";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";
import { ownAccountMembershipScope, isOwnAccountMembershipActive } from "@/lib/auth/active-tenant-membership";
import { activeRootedOrgUnitWhere } from "@/lib/org/active-unit-tree";
import { getEligibleCompetitions } from "@/lib/competitions/queries";

/** Request-local canonical reader for the route and authenticated initial page. */
export async function readTeamRegistrationEligibleData() {
  const access = await requireApiPermission(PERMISSIONS.TEAMS_MANAGE);

  if (!access.ok) {
    return { ok: false as const, error: access.error, status: access.status };
  }

  const tenant = await getTenantFromSession(access.session.user?.activeTenantId);
  if (!tenant) {
    return { ok: false as const, error: "Mandant nicht gefunden.", status: 400 };
  }

  const [seasons, orgUnits, existingTeams, unmappedFederationTeams, eligibleCompetitions, tenantConfig] =
    await Promise.all([
      getRegistrationEligibleSeasons(),
      getEligibleOrgUnitsForTeamSeason(tenant.id),
      getExistingTeamsForTenant(tenant.id),
      getUnmappedFederationTeams(tenant.id),
      getEligibleCompetitions(tenant.id),
      prisma.tenant.findFirst({ where: { id: tenant.id, status: "ACTIVE" }, select: { websiteEnabled: true, sportCategory: true } }),
    ]);

  const ownScope = ownAccountMembershipScope(access.session.user);
  let organisationDefaults: Record<string, string | null> | null = null;
  if (ownScope?.tenantId === tenant.id && await isOwnAccountMembershipActive(prisma, ownScope)) {
    const rights = await readFreshRecordSources(prisma, { tenantId: tenant.id, tenantKey: tenant.key, userId: ownScope.userId });
    if (rights?.tenant.includes(PERMISSIONS.PEOPLE_VIEW) && !rights.denied.has(PERMISSIONS.PEOPLE_VIEW)) {
      const rows = await prisma.orgUnit.findMany({ where: { ...activeRootedOrgUnitWhere(tenant.id), id: { in: orgUnits.map(unit => unit.id) } },
        select: { id: true, defaultMembershipCategory: { select: { name: true, archivedAt: true } } } });
      organisationDefaults = Object.fromEntries(rows.map(row => [row.id, row.defaultMembershipCategory?.archivedAt === null ? row.defaultMembershipCategory.name : null]));
    }
  }
  return { ok: true as const, data: {
    seasons,
    orgUnits,
    existingTeams,
    unmappedFederationTeams,
    eligibleCompetitions,
    tenantConfig,
    organisationDefaults,
  } };
}
