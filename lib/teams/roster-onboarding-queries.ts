/**
 * SCE-PEOPLE-TEAM-ONBOARDING-01B — read helpers for Team Cockpit roster onboarding UX.
 */

import { ownAccountActiveMembershipWhere, type OwnAccountMembershipScope } from "@/lib/auth/active-tenant-membership";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { readFreshRecordPermissions } from "@/lib/permissions/services/effective-permission-resolver";
import { prisma } from "@/lib/db/prisma";
import { PERSON_FUNCTION_GROUPS } from "@/lib/people/functions";
import { getCanonicalSeasonLabel } from "@/lib/teams/jahrgang-rules";
import { currentTeamSeasonWhere } from "@/lib/teams/current-season";

const TRAINER_FUNCTION_KEYS = [...PERSON_FUNCTION_GROUPS.TRAINER_STAFF];

export type TrainerAssignmentOnlySuggestion = {
  person: {
    id: string;
    firstName: string;
    lastName: string;
    displayName: string | null;
    email: string | null;
    phone: string | null;
    isTrainer: boolean;
  };
  functionKey: string;
};

export type RosterPersonOnboardingContext = {
  person: {
    id: string;
    firstName: string;
    lastName: string;
    displayName: string | null;
    dateOfBirth: string | null;
    isActive: boolean;
    isPlayer: boolean;
    isTrainer: boolean;
  };
  squadMembership: { id: string; status: string } | null;
  trainerMembership: { id: string; status: string } | null;
  otherActivePlayerSquads: Array<{ teamId: string; teamName: string; seasonLabel: string }>;
  otherActiveTrainerTeams: Array<{ teamId: string; teamName: string; seasonLabel: string }>;
};

function formatSeasonLabel(startDate: Date, fallbackName: string): string {
  return getCanonicalSeasonLabel(startDate) ?? fallbackName;
}

/**
 * Active trainer PersonAssignments for this Team without an ACTIVE TrainerTeamMember
 * on the given TeamSeason (State B / ASSIGNMENT_ONLY for this season roster).
 */
export async function listTrainerAssignmentOnlySuggestions(input: {
  tenantId: string;
  teamId: string;
  teamSeasonId: string;
}): Promise<TrainerAssignmentOnlySuggestion[]> {
  const { tenantId, teamId, teamSeasonId } = input;
  if (!tenantId || !teamId || !teamSeasonId) return [];
  const current = {
    id: teamSeasonId, teamId, status: "ACTIVE" as const, ...currentTeamSeasonWhere(),
    team: { tenantId, isActive: true, tenant: { status: "ACTIVE" as const } },
  };
  const assignments = await prisma.personAssignment.findMany({
    where: {
      tenantId, teamId, status: "ACTIVE",
      functionKey: { in: TRAINER_FUNCTION_KEYS },
      OR: [{ seasonId: null }, { season: { teamSeasons: { some: current } } }],
      orgUnit: {
        tenantId, status: "ACTIVE",
        teamSeasonOrgUnits: { some: { tenantId, teamSeason: current } },
      },
      person: {
        tenantId, isActive: true,
        trainerTeamMembers: { none: { teamSeasonId, status: "ACTIVE" } },
      },
    },
    orderBy: [{ person: { lastName: "asc" } }, { person: { firstName: "asc" } }, { id: "asc" }],
    select: {
      functionKey: true,
      person: { select: { id: true, firstName: true, lastName: true, displayName: true, isTrainer: true } },
    },
  });

  const seen = new Set<string>();
  const suggestions: TrainerAssignmentOnlySuggestion[] = [];

  for (const row of assignments) {
    if (seen.has(row.person.id)) {
      continue;
    }
    seen.add(row.person.id);
    suggestions.push({
      person: { ...row.person, email: null, phone: null },
      functionKey: row.functionKey,
    });
  }

  return suggestions;
}

/** False means the session lost authority. Null masks unavailable records. */
export async function loadRosterPersonOnboardingContext(input: OwnAccountMembershipScope & {
  teamId: string;
  teamSeasonId: string;
  personId: string;
}): Promise<RosterPersonOnboardingContext | null | false> {
  const { userId, tenantId, teamId, teamSeasonId, personId } = input;
  if (!userId || !tenantId || !input.membershipId) return false;
  if (!teamId || !teamSeasonId || !personId) return null;

  const membership = ownAccountActiveMembershipWhere(input);
  const member = await prisma.tenantMembership.findFirst({
    where: membership, select: { tenant: { select: { key: true } } },
  });
  if (!member) return false;

  const current = {
    status: "ACTIVE" as const, ...currentTeamSeasonWhere(),
    team: { tenantId, isActive: true },
  };
  const target = { ...current, id: teamSeasonId, teamId };
  if (!await prisma.teamSeason.findFirst({ where: target, select: { id: true } })) return null;

  // Include prior membership states on this team for explicit reactivation.
  // Only active rows on other teams can contribute to a manager's hints.
  const memberships = {
    where: {
      teamSeason: current,
      OR: [{ teamSeasonId }, { status: "ACTIVE" as const }],
    },
    select: {
      id: true, status: true, teamSeasonId: true,
      teamSeason: {
        select: {
          teamId: true, displayName: true, team: { select: { name: true } },
          season: { select: { name: true, startDate: true } },
        },
      },
    },
  };
  const person = await prisma.person.findFirst({
    where: { id: personId, tenantId, isActive: true },
    select: {
      id: true, firstName: true, lastName: true, displayName: true,
      isActive: true, isPlayer: true, isTrainer: true,
      playerSquadMembers: memberships, trainerTeamMembers: memberships,
    },
  });
  if (!person) return null;

  const rights = await readFreshRecordPermissions(prisma, { userId, tenantId, tenantKey: member.tenant.key });
  if (!rights?.tenant.includes(PERMISSIONS.TEAMS_VIEW)) return false;
  const canManage = rights.tenant.includes(PERMISSIONS.TEAMS_MANAGE);
  const { playerSquadMembers, trainerTeamMembers, ...identity } = person;
  type Row = (typeof playerSquadMembers)[number] | (typeof trainerTeamMembers)[number];
  const squad = playerSquadMembers.find(row => row.teamSeasonId === teamSeasonId);
  const trainer = trainerTeamMembers.find(row => row.teamSeasonId === teamSeasonId);
  const visibleSquad = squad && !["INACTIVE", "ARCHIVED"].includes(squad.status);
  const visibleTrainer = trainer?.status === "ACTIVE";
  if (!canManage && !visibleSquad && !visibleTrainer) return null;

  const stillVisible = await prisma.teamSeason.findFirst({
    where: {
      ...target,
      team: {
        ...current.team,
        tenant: {
          tenantMemberships: { some: membership },
          persons: { some: { id: personId, isActive: true } },
        },
      },
      ...(!canManage && visibleSquad ? {
        playerSquadMembers: { some: { id: squad.id, personId, status: squad.status, person: { tenantId, isActive: true } } },
      } : {}),
      ...(!canManage && visibleTrainer ? {
        trainerTeamMembers: { some: { id: trainer.id, personId, status: "ACTIVE", person: { tenantId, isActive: true } } },
      } : {}),
    },
    select: { id: true },
  });
  if (!stillVisible) return null;

  function otherTeams(rows: Row[]) {
    if (!canManage) return [];
    return rows.filter(row => row.teamSeasonId !== teamSeasonId).map(({ teamSeason }) => ({
      teamId: teamSeason.teamId, teamName: teamSeason.displayName || teamSeason.team.name,
      seasonLabel: formatSeasonLabel(teamSeason.season.startDate, teamSeason.season.name),
    }));
  }

  return {
    person: { ...identity, dateOfBirth: null },
    squadMembership: squad && (canManage || visibleSquad) ? { id: squad.id, status: squad.status } : null,
    trainerMembership: trainer && (canManage || visibleTrainer) ? { id: trainer.id, status: trainer.status } : null,
    otherActivePlayerSquads: otherTeams(playerSquadMembers),
    otherActiveTrainerTeams: otherTeams(trainerTeamMembers),
  };
}
