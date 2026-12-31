import { prisma } from "@/lib/db/prisma";
import type { Prisma } from "@prisma/client";
import type { Session } from "next-auth";
import { ownAccountActiveMembershipWhere } from "@/lib/auth/active-tenant-membership";
import { seasonEditor } from "./team-season-editor";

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
): Promise<Array<{ id: string; name: string; slug: string; websiteVisible: boolean; infoboardVisible: boolean }>> {
  return prisma.team.findMany({
    where: { tenantId, isActive: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { id: true, name: true, slug: true, websiteVisible: true, infoboardVisible: true },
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


export { teamRegistrationScopeKey } from "./team-registration-scope";

/** Shared data boundary for the live TEAMS_MANAGE-gated route and page.
 * Neither the API nor the server-rendered form accepts caller-provided tenant
 * or membership IDs as authority. Revalidate exact own active membership
 * before any eligibility query; the mutation handler independently revalidates.
 */
export async function readTeamRegistrationEligibility(user: Session["user"], includeOptional=true) {
  const editor=seasonEditor(user);
  if(!editor) return {ok:false as const,status:403,error:"Eigene aktive Mitgliedschaft erforderlich."};
  const tenant=await prisma.tenant.findUnique({
    where:{id:editor.tenantId},
    select:{id:true,status:true,sportCategory:true,websiteEnabled:true,tenantMemberships:{
      where:ownAccountActiveMembershipWhere(editor),select:{id:true},take:1,
    }},
  });
  if(!tenant) return {ok:false as const,status:400,error:"Mandant nicht gefunden."};
  if(tenant.id!==editor.tenantId || tenant.status!=="ACTIVE" || tenant.tenantMemberships[0]?.id!==editor.membershipId)
    return {ok:false as const,status:403,error:"Eigene aktive Mitgliedschaft erforderlich."};
  const [seasons,orgUnits,existingTeams,unmappedFederationTeams,eligibleCompetitions]=await Promise.all([
    getRegistrationEligibleSeasons(),
    getRegistrationEligibleOrgUnits(tenant.id),
    getExistingTeamsForTenant(tenant.id),
    includeOptional ? getUnmappedFederationTeams(tenant.id) : Promise.resolve([]),
    includeOptional ? import("@/lib/competitions/queries").then(module => module.getEligibleCompetitions(tenant.id)) : Promise.resolve([]),
  ]);
  return {ok:true as const,data:{
    seasons:seasons.map(season=>({...season,startDate:season.startDate.toISOString(),endDate:season.endDate.toISOString()})),
    orgUnits,sportLabel:tenant.sportCategory??null,tenantConfig:{websiteEnabled:tenant.websiteEnabled,sportCategory:tenant.sportCategory??null},existingTeams,unmappedFederationTeams,eligibleCompetitions,
    ...(!includeOptional ? {optionalDataLoaded:false as const} : {}),
  }};
}
