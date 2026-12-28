import { getActiveRenderMembership } from "@/lib/permissions/active-render-membership";
import { PersonAssignmentStatus, type Prisma } from "@prisma/client";
import { activeRootedOrgUnitWhere } from "@/lib/org/active-unit-tree";
import { currentTeamSeasonWhere } from "@/lib/teams/current-season";
import { activeTenantMembershipWhere } from "@/lib/auth/active-tenant-membership";
import { cache } from "react";
import { prisma } from "@/lib/db/prisma";
import { recordSceHotfixLogin01DuplicateProbe } from "@/lib/incident/sce-hotfix-login-01-trace";
import { currentAssignmentTeamSeasonId } from "./assignment-team-season-scope";
import { resolveSportingKindFromFunctionKey } from "./sporting-assignment";
import type {
  PersonalAssignmentRelationship,
  PersonalContext,
  PersonalOrgUnitRelationship,
  PersonalTeamRelationship,
  PersonalTeamRelationshipKind,
} from "./types";

export type ResolvePersonalContextInput = {
  tenantId: string;
  userId: string;
};

function mergeTeamRelationship(
  map: Map<string, PersonalTeamRelationship>,
  input: {
    teamId: string;
    teamName: string;
    kind: PersonalTeamRelationshipKind;
    functionKey?: string;
    teamSeasonId?: string;
  },
): void {
  const existing = map.get(input.teamId);
  if (!existing) {
    map.set(input.teamId, {
      teamId: input.teamId,
      teamName: input.teamName,
      kinds: [input.kind],
      assignmentFunctionKeys: input.functionKey ? [input.functionKey] : [],
      teamSeasonIds: input.teamSeasonId ? [input.teamSeasonId] : [],
    });
    return;
  }

  if (!existing.kinds.includes(input.kind)) {
    existing.kinds.push(input.kind);
  }
  if (input.functionKey && !existing.assignmentFunctionKeys.includes(input.functionKey)) {
    existing.assignmentFunctionKeys.push(input.functionKey);
  }
  if (input.teamSeasonId && !existing.teamSeasonIds.includes(input.teamSeasonId)) {
    existing.teamSeasonIds.push(input.teamSeasonId);
  }
  if (!existing.teamName && input.teamName) {
    existing.teamName = input.teamName;
  }
}

function mergeOrgRelationship(
  map: Map<string, PersonalOrgUnitRelationship>,
  input: {
    orgUnitId: string;
    orgUnitName: string;
    source: PersonalOrgUnitRelationship["sources"][number];
    functionKey?: string;
  },
): void {
  const existing = map.get(input.orgUnitId);
  if (!existing) {
    map.set(input.orgUnitId, {
      orgUnitId: input.orgUnitId,
      orgUnitName: input.orgUnitName,
      sources: [input.source],
      assignmentFunctionKeys: input.functionKey ? [input.functionKey] : [],
    });
    return;
  }

  if (!existing.sources.includes(input.source)) {
    existing.sources.push(input.source);
  }
  if (input.functionKey && !existing.assignmentFunctionKeys.includes(input.functionKey)) {
    existing.assignmentFunctionKeys.push(input.functionKey);
  }
}

/**
 * Resolves tenant-scoped personal relationships for dashboard relevance.
 * Does not evaluate resource visibility or permissions.
 */
async function resolvePersonalContextUncached(
  tenantId: string,
  userId: string,
): Promise<PersonalContext> {
  recordSceHotfixLogin01DuplicateProbe("resolvePersonalContext");
  const now = new Date();
  const liveUser = {
    id: userId, isActive: true,
    tenantMemberships: { some: { tenantId, isActive: true, tenant: { status: "ACTIVE" } } },
  } satisfies Prisma.UserWhereInput;
  const livePerson = { tenantId, userId, isActive: true, user: liveUser } satisfies Prisma.PersonWhereInput;
  const activeOrg = activeRootedOrgUnitWhere(tenantId);
  const currentSeason = {
    status: "ACTIVE", ...currentTeamSeasonWhere(),
    team: { tenantId, isActive: true, tenant: { status: "ACTIVE" } },
  } satisfies Prisma.TeamSeasonWhereInput;
  const orgWindow = [
    { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
    { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
    { OR: [{ seasonId: null }, { season: { isActive: true } }] },
  ] satisfies Prisma.OrgUnitMembershipWhereInput[];

  const [membership, person] = await Promise.all([
    getActiveRenderMembership(prisma, userId, tenantId),
    prisma.person.findFirst({
      where: livePerson,
      select: { id: true },
    }),
  ]);

  const personId = person?.id ?? null;
  const hasLinkedPerson = Boolean(personId);

  if (!membership) {
    return {
      tenantId,
      userId,
      personId: null,
      hasLinkedPerson: false,
      hasActiveTenantMembership: false,
      teams: [],
      orgUnits: [],
      assignments: [],
    };
  }

  const [
    trainerRows,
    squadRows,
    assignmentRows,
    userOrgRows,
    personOrgRows,
  ] = await Promise.all([
    personId
      ? prisma.trainerTeamMember.findMany({
          where: {
            personId,
            status: "ACTIVE",
            person: livePerson,
            teamSeason: currentSeason,
          },
          select: {
            teamSeason: {
              select: {
                id: true,
                teamId: true,
                team: { select: { name: true, shortName: true } },
              },
            },
          },
        })
      : Promise.resolve([]),
    personId
      ? prisma.playerSquadMember.findMany({
          where: {
            personId,
            status: "ACTIVE",
            person: livePerson,
            teamSeason: currentSeason,
          },
          select: {
            teamSeason: {
              select: {
                id: true,
                teamId: true,
                team: { select: { name: true, shortName: true } },
              },
            },
          },
        })
      : Promise.resolve([]),
    personId
      ? prisma.personAssignment.findMany({
          where: {
            personId,
            tenantId,
            status: PersonAssignmentStatus.ACTIVE,
            person: livePerson,
            orgUnit: activeOrg,
            AND: [
              { OR: [{ seasonId: null }, { season: { isActive: true } }] },
              { OR: [{ teamId: null }, { team: { tenantId, isActive: true, teamSeasons: { some: currentSeason } } }] },
            ],
          },
          select: {
            id: true,
            orgUnitId: true,
            teamId: true,
            seasonId: true,
            functionKey: true,
            orgUnit: { select: { id: true, name: true } },
            team: { select: { id: true, name: true, shortName: true, teamSeasons: {
              where: currentSeason,
              select: { id: true, seasonId: true, orgUnits: {
                where: { tenantId, orgUnit: activeOrg }, select: { orgUnitId: true },
              } },
            } } },
          },
        })
      : Promise.resolve([]),
    prisma.orgUnitMembership.findMany({
      where: {
        userId,
        tenantId,
        status: "ACTIVE",
        user: liveUser,
        orgUnit: activeOrg,
        AND: [
          ...orgWindow,
          { OR: [{ personId: null }, ...(personId ? [{ personId, person: livePerson }] : [])] },
        ],
      },
      select: { orgUnitId: true, orgUnit: { select: { name: true } } },
    }),
    personId
      ? prisma.orgUnitMembership.findMany({
          where: {
            personId,
            tenantId,
            status: "ACTIVE",
            person: livePerson,
            orgUnit: activeOrg,
            AND: [...orgWindow, { OR: [{ userId: null }, { userId }] }],
          },
          select: { orgUnitId: true, orgUnit: { select: { name: true } } },
        })
      : Promise.resolve([]),
  ]);

  const teamMap = new Map<string, PersonalTeamRelationship>();
  const orgMap = new Map<string, PersonalOrgUnitRelationship>();
  const assignments: PersonalAssignmentRelationship[] = [];

  for (const row of trainerRows) {
    const teamId = row.teamSeason.teamId;
    const team = row.teamSeason.team;
    const teamName = team?.shortName?.trim() || team?.name || "Team";
    mergeTeamRelationship(teamMap, {
      teamId,
      teamName,
      kind: "TRAINER",
      teamSeasonId: row.teamSeason.id,
    });
  }

  for (const row of squadRows) {
    const teamId = row.teamSeason.teamId;
    const team = row.teamSeason.team;
    const teamName = team?.shortName?.trim() || team?.name || "Team";
    mergeTeamRelationship(teamMap, {
      teamId,
      teamName,
      kind: "PLAYER",
      teamSeasonId: row.teamSeason.id,
    });
  }

  for (const row of assignmentRows) {
    const teamSeasonId = currentAssignmentTeamSeasonId(row);
    // Organisation-only seasonless functions are legitimate. A team function
    // needs an explicit current season and canonical placement (primary or
    // secondary); never substitute a new season for a historical label.
    if (row.teamId && !teamSeasonId) continue;
    assignments.push({
      assignmentId: row.id,
      orgUnitId: row.orgUnitId,
      orgUnitName: row.orgUnit.name,
      teamId: row.teamId,
      teamName: row.team?.shortName?.trim() || row.team?.name || null,
      functionKey: row.functionKey,
    });

    mergeOrgRelationship(orgMap, {
      orgUnitId: row.orgUnitId,
      orgUnitName: row.orgUnit.name,
      source: "PERSON_ASSIGNMENT",
      functionKey: row.functionKey,
    });

    if (row.teamId) {
      const teamName =
        row.team?.shortName?.trim() || row.team?.name || "Team";
      mergeTeamRelationship(teamMap, {
        teamId: row.teamId,
        teamName,
        kind: "PERSON_ASSIGNMENT",
        functionKey: row.functionKey,
      });
      const sportingKind = resolveSportingKindFromFunctionKey(row.functionKey);
      if (sportingKind && teamSeasonId) {
        mergeTeamRelationship(teamMap, {
          teamId: row.teamId, teamName, kind: sportingKind,
          functionKey: row.functionKey, teamSeasonId,
        });
      }
    }
  }

  for (const row of userOrgRows) {
    mergeOrgRelationship(orgMap, {
      orgUnitId: row.orgUnitId,
      orgUnitName: row.orgUnit.name,
      source: "USER_MEMBERSHIP",
    });
  }

  for (const row of personOrgRows) {
    mergeOrgRelationship(orgMap, {
      orgUnitId: row.orgUnitId,
      orgUnitName: row.orgUnit.name,
      source: "PERSON_MEMBERSHIP",
    });
  }

  // Reject identities revoked during the multi-source projection. This
  // preflight is not transaction-atomic through downstream resource reads.
  const liveMembership = await prisma.tenantMembership.findFirst({
    where: { ...activeTenantMembershipWhere(userId, tenantId), id: membership.id },
    select: { id: true },
  });
  if (!liveMembership) {
    return { tenantId, userId, personId: null, hasLinkedPerson: false,
      hasActiveTenantMembership: false, teams: [], orgUnits: [], assignments: [] };
  }
  if (personId && !await prisma.person.findFirst({ where: { ...livePerson, id: personId }, select: { id: true } })) {
    // A re-linked/disabled person may invalidate mixed role and org projections.
    return { tenantId, userId, personId: null, hasLinkedPerson: false,
      hasActiveTenantMembership: true, teams: [], orgUnits: [], assignments: [] };
  }

  const teams = Array.from(teamMap.values()).sort((a, b) =>
    a.teamName.localeCompare(b.teamName),
  );
  const orgUnits = Array.from(orgMap.values()).sort((a, b) =>
    a.orgUnitName.localeCompare(b.orgUnitName),
  );

  return {
    tenantId,
    userId,
    personId,
    hasLinkedPerson,
    hasActiveTenantMembership: true,
    teams,
    orgUnits,
    assignments,
  };
}

// Key by primitive identities so independent callers in this render share the lookup.
const readPersonalContext = cache(resolvePersonalContextUncached);
export function resolvePersonalContext({ tenantId, userId }: ResolvePersonalContextInput) {
  return readPersonalContext(tenantId, userId);
}

/** Backwards-compatible alias for implementation plan naming. */
export const resolvePersonalDashboardContext = resolvePersonalContext;
