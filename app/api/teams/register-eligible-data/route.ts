/**
 * app/api/teams/register-eligible-data/route.ts
 *
 * GET /api/teams/register-eligible-data
 *
 * Returns data needed for the Team registration wizard:
 *   - seasons: all seasons with lifecycle status
 *   - orgUnits: eligible (active, tenant-scoped) org units
 *   - existingTeams: existing active teams in the tenant (for "reuse" flow)
 *   - unmappedFederationTeams: unmapped TeamExternalMapping rows (for Verband step)
 *   - eligibleCompetitions: non-archived competitions for the tenant (for Competition step)
 *
 * Requires: teams.manage permission
 */

import { NextResponse } from "next/server";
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

export async function GET() {
  const access = await requireApiPermission(PERMISSIONS.TEAMS_MANAGE);

  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const tenant = await getTenantFromSession(access.session.user?.activeTenantId);
  if (!tenant) {
    return NextResponse.json(
      { error: "Mandant nicht gefunden." },
      { status: 400 },
    );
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
  return NextResponse.json({
    seasons,
    orgUnits,
    existingTeams,
    unmappedFederationTeams,
    eligibleCompetitions,
    tenantConfig,
    organisationDefaults,
  });
}
