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
  revalidate?: { personId: string | null },
): Promise<PersonalContext> {
  recordSceHotfixLogin01DuplicateProbe(revalidate ? "resolvePersonalContextFresh" : "resolvePersonalContext");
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

  const denied = (): PersonalContext => ({
    tenantId, userId, personId: null, hasLinkedPerson: false,
    hasActiveTenantMembership: false, teams: [], orgUnits: [], assignments: [],
  });
  // Revalidation uses the previously resolved person solely to target the
  // relationship reads. Each read still filters active account/person and
  // tenant, and a final uncached account/link lookup must prove that identity.
  const [membership, person] = revalidate
    ? [null, revalidate.personId ? { id: revalidate.personId } : null]
    : await Promise.all([
      getActiveRenderMembership(prisma, userId, tenantId),
      prisma.person.findFirst({ where: livePerson, select: { id: true } }),
    ]);
  const personId = person?.id ?? null;
  const hasLinkedPerson = Boolean(personId);
  if (!membership && !revalidate) return denied();

  const [
    trainerRows,
    squadRows,
    assignmentRows,
    orgMembershipRows,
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
        tenantId,
        status: "ACTIVE",
        orgUnit: activeOrg,
        AND: [
          ...orgWindow,
          { OR: [
            { userId, user: liveUser,
              OR: [{ personId: null }, ...(personId ? [{ personId, person: livePerson }] : [])] },
            ...(personId ? [{ personId, person: livePerson,
              OR: [{ userId: null }, { userId }] }] : []),
          ] },
        ],
      },
      select: { userId: true, personId: true, orgUnitId: true, orgUnit: { select: { name: true } } },
    }),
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

  for (const row of orgMembershipRows) {
    // Both source predicates were checked by the combined tenant-scoped
    // query. A consistently dual-linked membership can contribute both.
    const relationship = { orgUnitId: row.orgUnitId, orgUnitName: row.orgUnit.name };
    if (row.userId === userId && (row.personId == null || row.personId === personId)) {
      mergeOrgRelationship(orgMap, { ...relationship, source: "USER_MEMBERSHIP" });
    }
    if (personId && row.personId === personId && (row.userId == null || row.userId === userId)) {
      mergeOrgRelationship(orgMap, { ...relationship, source: "PERSON_MEMBERSHIP" });
    }
  }

  // Reject identities revoked during the multi-source projection. This
  // preflight is not transaction-atomic through downstream resource reads.
  if (revalidate) {
    // One targeted final read instead of redoing the initial membership/person
    // preflight plus separate end checks. Only identity fields are selected.
    // A newly linked, disabled, foreign or removed person cannot validate the
    // old context even if the remaining relationship rows are unchanged.
    const liveMembership = await prisma.tenantMembership.findFirst({
      where: activeTenantMembershipWhere(userId, tenantId),
      select: { id: true, user: { select: { person: { select: { id: true, tenantId: true, isActive: true } } } } },
    });
    const linked = liveMembership?.user.person;
    const livePersonId = linked?.tenantId === tenantId && linked.isActive ? linked.id : null;
    if (!liveMembership || livePersonId !== personId) return denied();
  } else {
    if (!membership) return denied();
    const liveMembership = await prisma.tenantMembership.findFirst({
      where: { ...activeTenantMembershipWhere(userId, tenantId), id: membership.id },
      select: { id: true },
    });
    if (!liveMembership) return denied();
    if (personId && !await prisma.person.findFirst({ where: { ...livePerson, id: personId }, select: { id: true } })) {
      // A re-linked/disabled person may invalidate mixed role and org projections.
      return { tenantId, userId, personId: null, hasLinkedPerson: false,
        hasActiveTenantMembership: true, teams: [], orgUnits: [], assignments: [] };
    }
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

/** Re-resolve the canonical account, trainer, roster, assignment and org
 * relationships after awaited protected hydration. Neither React's render
 * memoization nor its cached membership is authoritative for that boundary. */
export function resolvePersonalContextFresh(context: PersonalContext) {
  return resolvePersonalContextUncached(context.tenantId, context.userId, { personId: context.personId });
}

/** Backwards-compatible alias for implementation plan naming. */
export const resolvePersonalDashboardContext = resolvePersonalContext;
