import { prisma } from "@/lib/db/prisma";
import type { Prisma } from "@prisma/client";

// The read-only eligibility surface does not initialize registration writers,
// audit or mutation-side dependency graphs on a cold request.
const eligibleOrgUnitArgs = (tenantId:string) => ({
  where:{tenantId,status:"ACTIVE"},
  orderBy:[{level:"asc"},{sortOrder:"asc"},{name:"asc"}],
  select:{id:true,name:true,key:true,type:true,status:true},
} satisfies Prisma.OrgUnitFindManyArgs);

export async function getEligibleOrgUnitsForTeamSeason(tenantId:string) {
  return prisma.orgUnit.findMany(eligibleOrgUnitArgs(tenantId));
}

/** Read the safe category label from the same eligible org-unit query. */
export async function getRegistrationEligibleOrgUnits(tenantId:string) {
  const args=eligibleOrgUnitArgs(tenantId);
  const rows=await prisma.orgUnit.findMany({
    ...args,
    select:{...args.select,defaultMembershipCategory:{select:{name:true,tenantId:true,archivedAt:true}}},
  });
  return rows.map(({defaultMembershipCategory:category,...unit})=>({
    ...unit,
    defaultMembershipName:category?.tenantId===tenantId&&!category.archivedAt?category.name:null,
  }));
}

/** All seasons with lifecycle state, most recent first. */
export async function getRegistrationEligibleSeasons() {
  const { getSeasonLifecycleStatus } = await import("@/lib/seasons/season-logic");
  const { getSeasonLifecycleStatusLabel } = await import("@/lib/seasons/status");

  const seasons = await prisma.season.findMany({
    orderBy: [{ startDate: "desc" }],
    select: {
      id: true,
      key: true,
      name: true,
      isActive: true,
      startDate: true,
      endDate: true,
    },
  });

  return seasons.map((season) => {
    const lifecycleStatus =
      getSeasonLifecycleStatus({
        startDate: season.startDate,
        endDate: season.endDate,
      }) ?? "PLANNING";

    return {
      ...season,
      lifecycleStatus,
      lifecycleStatusLabel: getSeasonLifecycleStatusLabel(lifecycleStatus),
    };
  });
}

/** Active permanent team identities in the requested tenant. */
export async function getExistingTeamsForTenant(
  tenantId: string,
): Promise<Array<{ id: string; name: string; slug: string }>> {
  return prisma.team.findMany({
    where: { tenantId, isActive: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { id: true, name: true, slug: true },
  });
}

/** Only unclaimed federation mappings of the requested tenant. */
export async function getUnmappedFederationTeams(tenantId: string): Promise<
  Array<{
    id: string;
    provider: string;
    externalTeamId: number;
    externalSeasonId: number;
    providerTeamName: string | null;
    providerLeagueName: string | null;
    providerIsActive: boolean;
  }>
> {
  return prisma.teamExternalMapping.findMany({
    where: {
      tenantId,
      teamSeasonId: null,
    },
    orderBy: [{ providerTeamName: "asc" }],
    select: {
      id: true,
      provider: true,
      externalTeamId: true,
      externalSeasonId: true,
      providerTeamName: true,
      providerLeagueName: true,
      providerIsActive: true,
    },
  });
}

