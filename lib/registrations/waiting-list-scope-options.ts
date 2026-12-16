/**
 * lib/registrations/waiting-list-scope-options.ts
 *
 * REG-WAIT-01D — Tenant-scoped OrgUnit / TeamSeason options for waiting-list UX.
 */

import { moduleReadClient, prisma } from "@/lib/db/prisma";
import { trainingSeriesTeamSeasonEligibilityWhere } from "@/lib/training/team-season-eligibility";
import { readRegistrationTenant } from "./read-tenant";
import type { OrgUnitOption, TeamSeasonOption } from "./workflow-types";

export async function getWaitingListScopeOptionsForTenant(tenantSlug: string): Promise<{
  orgUnits: OrgUnitOption[];
  teamSeasons: TeamSeasonOption[];
}> {
  const tenant = await readRegistrationTenant(tenantSlug);

  const [orgUnits, teamSeasonRows] = await Promise.all([
    prisma.orgUnit.findMany({
      where: {
        OR: [{ tenantId: tenant.id }, { tenantId: null }],
        status: "ACTIVE",
      },
      orderBy: [{ level: "asc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        key: true,
        type: true,
        level: true,
      },
    }),
    moduleReadClient().teamSeason.findMany({
      where: trainingSeriesTeamSeasonEligibilityWhere(tenant.id),
      select: {
        id: true,
        teamId: true,
        team: { select: { name: true } },
        season: { select: { name: true } },
      },
      orderBy: [{ team: { category: "asc" } }, { team: { sortOrder: "asc" } }, { team: { name: "asc" } }],
    }),
  ]);

  return {
    orgUnits,
    teamSeasons: teamSeasonRows.map((row) => ({
      id: row.id,
      teamId: row.teamId,
      teamName: row.team.name,
      seasonName: row.season.name,
    })),
  };
}
