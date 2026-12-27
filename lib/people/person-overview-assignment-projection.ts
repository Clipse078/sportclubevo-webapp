/**
 * SCE-PEOPLE-TEAM-ONBOARDING-01B-R1 — Person Übersicht assignment read model.
 *
 * Separates incomplete (State B), complete sporting memberships, and
 * "Weitere Funktionen" without duplicating the same team sporting context.
 */

import { PERSON_FUNCTIONS, PERSON_FUNCTION_GROUPS } from "@/lib/people/functions";

const PLAYER_FUNCTION_KEYS = new Set<string>(PERSON_FUNCTION_GROUPS.SPIELER);

const TRAINER_FUNCTION_KEYS = new Set<string>(PERSON_FUNCTION_GROUPS.TRAINER_STAFF);

/** Trainer/staff assignment keys that mirror TrainerTeamMember sporting context. */
export const SPORTING_TRAINER_ASSIGNMENT_KEYS = new Set<string>([
  PERSON_FUNCTIONS.HEAD_COACH,
  PERSON_FUNCTIONS.ASSISTANT_COACH,
  PERSON_FUNCTIONS.GOALKEEPER_COACH,
]);

export type PersonOverviewAssignmentRow = {
  id: string;
  status: string;
  updatedAt?: Date | string;
  functionKey: string | null | undefined;
  team: { id: string; name: string } | null;
  orgUnit?: { id: string; name: string } | null;
  season?: { id: string; name: string; key?: string } | null;
};

export type PersonOverviewMembershipTeamRef = {
  status: string;
  teamSeason: {
    team: { id: string; name: string };
    season?: { id: string; isActive?: boolean };
  };
};

export type PersonOverviewAssignmentProjection = {
  incompletePlayerAssignments: PersonOverviewAssignmentRow[];
  incompleteTrainerAssignments: PersonOverviewAssignmentRow[];
  weitereAssignments: PersonOverviewAssignmentRow[];
  suppressedFromWeitereIds: string[];
};

/** A seasonless organisational function persists; an explicitly seasonal one does not. */
export function personAssignmentIsCurrent(row: PersonOverviewAssignmentRow, currentSeasonId?: string | null) {
  return row.status === "ACTIVE" && (!currentSeasonId || !row.season || row.season.id === currentSeasonId);
}

/** With a selected season, past or future roster rows cannot represent today's team. */
export function rosterMembershipIsCurrent(row: PersonOverviewMembershipTeamRef, currentSeasonId?: string | null) {
  return currentSeasonId ? row.teamSeason?.season?.id === currentSeasonId : row.teamSeason?.season?.isActive !== false;
}

function matchesMembership(assignment: PersonOverviewAssignmentRow, memberships: PersonOverviewMembershipTeamRef[], currentSeasonId?: string | null) {
  const seasonId = assignment.season?.id ?? currentSeasonId;
  return memberships.some(member =>
    member.teamSeason.team.id === assignment.team?.id &&
    (!seasonId || member.teamSeason.season?.id === seasonId),
  );
}

export function personAssignmentRepeatsSportingMembership(
  assignment: PersonOverviewAssignmentRow,
  playerCompleteTeamIds: ReadonlySet<string>,
  trainerCompleteTeamIds: ReadonlySet<string>,
): boolean {
  if (!assignment.team || !assignment.functionKey) {
    return false;
  }

  if (
    PLAYER_FUNCTION_KEYS.has(assignment.functionKey) &&
    playerCompleteTeamIds.has(assignment.team.id)
  ) {
    return true;
  }

  if (
    SPORTING_TRAINER_ASSIGNMENT_KEYS.has(assignment.functionKey) &&
    trainerCompleteTeamIds.has(assignment.team.id)
  ) {
    return true;
  }

  return false;
}

export function buildPersonOverviewAssignmentProjection(input: {
  assignments: PersonOverviewAssignmentRow[];
  squadMemberships: PersonOverviewMembershipTeamRef[];
  trainerMemberships: PersonOverviewMembershipTeamRef[];
  squadMembershipActive?: (membership: { status: string }) => boolean;
  trainerMembershipActive?: (membership: { status: string }) => boolean;
  currentSeasonId?: string | null;
}): PersonOverviewAssignmentProjection {
  const squadActive =
    input.squadMembershipActive ??
    ((m: { status: string }) =>
      m.status === "ACTIVE" || m.status === "INJURED" || m.status === "ABSENT");
  const trainerActive =
    input.trainerMembershipActive ?? ((m: { status: string }) => m.status === "ACTIVE");

  const { currentSeasonId } = input;
  const activeAssignments = input.assignments.filter(row => personAssignmentIsCurrent(row, currentSeasonId));
  const playerMemberships = input.squadMemberships.filter(row => squadActive(row) && rosterMembershipIsCurrent(row, currentSeasonId));
  const trainerMemberships = input.trainerMemberships.filter(row => trainerActive(row) && rosterMembershipIsCurrent(row, currentSeasonId));

  const incompletePlayerAssignments = activeAssignments.filter(
    (a) =>
      a.functionKey != null &&
      PLAYER_FUNCTION_KEYS.has(a.functionKey) &&
      a.team != null &&
      !matchesMembership(a, playerMemberships, currentSeasonId),
  );

  const incompleteTrainerAssignments = activeAssignments.filter(
    (a) =>
      a.functionKey != null &&
      TRAINER_FUNCTION_KEYS.has(a.functionKey) &&
      a.team != null &&
      !matchesMembership(a, trainerMemberships, currentSeasonId),
  );

  const suppressedFromWeitere = new Set<string>([
    ...incompletePlayerAssignments.map((a) => a.id),
    ...incompleteTrainerAssignments.map((a) => a.id),
  ]);

  for (const assignment of activeAssignments) {
    if (assignment.functionKey && (
      (PLAYER_FUNCTION_KEYS.has(assignment.functionKey) && matchesMembership(assignment, playerMemberships, currentSeasonId)) ||
      (SPORTING_TRAINER_ASSIGNMENT_KEYS.has(assignment.functionKey) && matchesMembership(assignment, trainerMemberships, currentSeasonId))
    )) {
      suppressedFromWeitere.add(assignment.id);
    }
  }

  const weitereAssignments = activeAssignments.filter((a) => !suppressedFromWeitere.has(a.id));

  return {
    incompletePlayerAssignments,
    incompleteTrainerAssignments,
    weitereAssignments,
    suppressedFromWeitereIds: [...suppressedFromWeitere],
  };
}
