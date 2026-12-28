/**
 * WORKSPACE-02 — dynamic organisational membership for ACL audience matching.
 */

import { PersonAssignmentStatus, type Prisma } from "@prisma/client";
import { activeRootedOrgUnitWhere } from "@/lib/org/active-unit-tree";
import { currentTeamSeasonWhere } from "@/lib/teams/current-season";

import { prisma } from "@/lib/db/prisma";

export type WorkspaceRoleAssignment = {
  functionKey: string;
  orgUnitId: string;
  teamId: string | null;
};

export type WorkspaceActorMembership = {
  tenantId: string;
  personId: string | null;
  orgUnitIds: ReadonlySet<string>;
  teamIds: ReadonlySet<string>;
  roleAssignments: readonly WorkspaceRoleAssignment[];
};

const EMPTY_MEMBERSHIP = Object.freeze({
  orgUnitIds: new Set<string>(),
  teamIds: new Set<string>(),
  roleAssignments: [] as WorkspaceRoleAssignment[],
});

export async function loadWorkspaceActorMembership(
  tenantId: string,
  personId: string | null,
  userId: string,
): Promise<WorkspaceActorMembership> {
  if (!personId || !userId || !tenantId) {
    return {
      tenantId,
      personId: null,
      ...EMPTY_MEMBERSHIP,
    };
  }

  // Person grants and dynamic audiences use the live linked account, never a
  // former account, inactive profile or substituted identity.
  const livePerson = {
    id: personId, tenantId, userId, isActive: true,
    user: { isActive: true, tenantMemberships: {
      some: { tenantId, isActive: true, tenant: { status: "ACTIVE" as const } },
    } },
  } satisfies Prisma.PersonWhereInput;
  const person = await prisma.person.findFirst({
    where: livePerson,
    select: { id: true },
  });

  if (!person) {
    return {
      tenantId,
      personId: null,
      ...EMPTY_MEMBERSHIP,
    };
  }

  const now = new Date();
  const activeOrgUnit = activeRootedOrgUnitWhere(tenantId);
  const currentTeamSeason = {
    status: "ACTIVE",
    ...currentTeamSeasonWhere(),
    team: { tenantId, isActive: true, tenant: { status: "ACTIVE" } },
  } satisfies Prisma.TeamSeasonWhereInput;

  const [orgUnitRows, assignmentRows, squadRows, trainerRows] =
    await Promise.all([
      prisma.orgUnitMembership.findMany({
        where: {
          tenantId,
          personId,
          status: "ACTIVE",
          person: livePerson,
          orgUnit: activeOrgUnit,
          AND: [
            { OR: [{ userId: null }, { userId }] },
            { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
            { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
            { OR: [{ seasonId: null }, { season: { isActive: true } }] },
          ],
        },
        select: { orgUnitId: true },
      }),
      prisma.personAssignment.findMany({
        where: {
          tenantId,
          personId,
          status: PersonAssignmentStatus.ACTIVE,
          person: livePerson,
          orgUnit: activeOrgUnit,
          AND: [
            { OR: [{ seasonId: null }, { season: { isActive: true } }] },
            { OR: [{ teamId: null }, { team: {
              tenantId, isActive: true, teamSeasons: { some: currentTeamSeason },
            } }] },
          ],
        },
        select: {
          functionKey: true,
          orgUnitId: true,
          teamId: true,
          seasonId: true,
          team: { select: { teamSeasons: {
            where: currentTeamSeason,
            select: { seasonId: true, orgUnits: {
              where: { tenantId, orgUnit: activeOrgUnit },
              select: { orgUnitId: true },
            } },
          } } },
        },
      }),
      prisma.playerSquadMember.findMany({
        where: {
          personId,
          status: "ACTIVE",
          person: livePerson,
          teamSeason: currentTeamSeason,
        },
        select: {
          teamSeason: { select: { teamId: true } },
        },
      }),
      prisma.trainerTeamMember.findMany({
        where: {
          personId,
          status: "ACTIVE",
          person: livePerson,
          teamSeason: currentTeamSeason,
        },
        select: {
          teamSeason: { select: { teamId: true } },
        },
      }),
    ]);

  // Also withhold direct Person ACL identity if the account/person link was
  // revoked during the audience reads. This is a preflight, not an atomic ACL
  // snapshot through a later document download or write.
  if (!await prisma.person.findFirst({ where: livePerson, select: { id: true } })) {
    return { tenantId, personId: null, ...EMPTY_MEMBERSHIP };
  }

  const orgUnitIds = new Set(orgUnitRows.map((row) => row.orgUnitId));
  const teamIds = new Set<string>();

  // A team-specific function must have the exact current season and a
  // canonical placement in its explicitly recorded org unit. Org-only
  // seasonless functions remain valid; no implicit org membership from teams.
  const assignments = assignmentRows.filter(row => !row.teamId ||
    (row.seasonId !== null && row.team?.teamSeasons.some(season =>
      season.seasonId === row.seasonId && season.orgUnits.some(unit => unit.orgUnitId === row.orgUnitId),
    )),
  );
  for (const row of assignments) {
    if (row.teamId) {
      teamIds.add(row.teamId);
    }
  }
  for (const row of squadRows) {
    teamIds.add(row.teamSeason.teamId);
  }
  for (const row of trainerRows) {
    teamIds.add(row.teamSeason.teamId);
  }

  return {
    tenantId,
    personId,
    orgUnitIds,
    teamIds,
    roleAssignments: assignments.map((row) => ({
      functionKey: row.functionKey,
      orgUnitId: row.orgUnitId,
      teamId: row.teamId,
    })),
  };
}
