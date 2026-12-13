/**
 * MATCH_SQUAD_PLAYER_AVAILABILITY-01A — draft match squad persistence and candidates.
 */

import { prisma } from "@/lib/db/prisma";
import { logAction } from "@/lib/audit/log-action";
import { currentSeasonRosterPlayerSquadMemberWhere } from "@/lib/teams/player-squad-structural-filter";
import {
  canRemoveFromMatchSquad,
  canSelectForMatchSquad,
  hasMatchAvailabilityConflict,
  mapParticipationStatusToMatchAvailability,
} from "@/lib/match-squad/availability-adapter";
import { getMatchParticipationStatusPresentation } from "@/lib/match-squad/match-availability-presentation";
import { sortMatchSquadPlayersForPresentation } from "@/lib/match-squad/match-squad-presentation-order";
import type {
  ParticipationResponseSource,
  ParticipationResponseStatus,
  PlayerReleaseScope,
  PlayerReleaseStatus,
  PlayerSquadStatus,
} from "@prisma/client";
import { getParticipationResponseProvenanceLabel } from "@/lib/match-squad/participation-provenance-labels";
import type {
  MatchSquadCounts,
  MatchSquadPlayerPresentation,
  MatchSquadViewModel,
} from "@/lib/match-squad/types";
import type { ActivitySquadEventKind } from "@/lib/match-squad/activity-squad-kind";
import { participationEventKindForActivitySquad } from "@/lib/match-squad/activity-squad-kind";
import { resolveMatchSquadEventContext } from "@/lib/match-squad/event-context";
import { resolveTournamentSquadEventContext } from "@/lib/match-squad/tournament-squad-event-context";
import type { ResolvedMatchSquadEventContext } from "@/lib/match-squad/event-context";
import type { ResolvedTournamentSquadEventContext } from "@/lib/match-squad/tournament-squad-event-context";
import {
  MatchSquadConflictError,
  MatchSquadReadOnlyError,
  MatchSquadValidationError,
} from "@/lib/match-squad/errors";
import { listApprovedReleaseAssignmentCandidates } from "@/lib/match-squad/player-release-assignment-candidates";
import { isPlayerReleaseOperationallyActive } from "@/lib/match-squad/player-release-lifecycle";
import { isPlayerReleaseValidForTargetActivity } from "@/lib/match-squad/player-release-target-validity";

function formatPersonName(input: {
  firstName: string;
  lastName: string;
  displayName: string | null;
}): string {
  return input.displayName?.trim() || `${input.firstName} ${input.lastName}`.trim();
}

function uniquePersonIds(personIds: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const id of personIds) {
    const trimmed = id.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
}

function isMatchCancelledStatus(eventStatus: string): boolean {
  const normalized = eventStatus.trim().toUpperCase();
  return normalized === "CANCELLED" || normalized === "CANCELED";
}

function isMatchSquadEditable(eventStatus: string): { editable: boolean; reason: string | null } {
  if (isMatchCancelledStatus(eventStatus)) {
    return {
      editable: false,
      reason: "Abgesagtes Spiel — Aufgebot ist schreibgeschützt.",
    };
  }
  return { editable: true, reason: null };
}

type RosterRow = {
  personId: string;
  shirtNumber: number | null;
  sortOrder: number;
  status: PlayerSquadStatus;
  person: {
    firstName: string;
    lastName: string;
    displayName: string | null;
    imageUrl?: string | null;
  };
};

type ParticipationRow = {
  personId: string;
  status: ParticipationResponseStatus;
  note: string | null;
  responseSource: ParticipationResponseSource | null;
};

async function loadCurrentRosterRows(teamSeasonId: string, tenantId: string): Promise<RosterRow[]> {
  return prisma.playerSquadMember.findMany({
    where: {
      ...currentSeasonRosterPlayerSquadMemberWhere(teamSeasonId),
      teamSeason: { team: { tenantId } },
    },
    select: {
      personId: true,
      shirtNumber: true,
      sortOrder: true,
      status: true,
      person: {
        select: {
          firstName: true,
          lastName: true,
          displayName: true,
          imageUrl: true,
        },
      },
    },
    orderBy: [{ sortOrder: "asc" }, { shirtNumber: "asc" }],
  });
}

type ResolvedActivitySquadContext =
  | ResolvedMatchSquadEventContext
  | ResolvedTournamentSquadEventContext;

async function resolveActivitySquadEventContext(
  tenantId: string,
  eventId: string,
  kind: ActivitySquadEventKind,
): Promise<ResolvedActivitySquadContext> {
  if (kind === "MATCH") {
    return resolveMatchSquadEventContext(tenantId, eventId);
  }
  return resolveTournamentSquadEventContext(tenantId, eventId);
}

async function loadParticipationByPerson(
  tenantId: string,
  eventId: string,
  personIds: string[],
  activityKind: ActivitySquadEventKind,
): Promise<Map<string, ParticipationRow>> {
  if (personIds.length === 0) {
    return new Map();
  }
  const rows = await prisma.participationResponse.findMany({
    where: {
      tenantId,
      eventId,
      eventKind: participationEventKindForActivitySquad(activityKind),
      personId: { in: personIds },
    },
    select: {
      personId: true,
      status: true,
      note: true,
      responseSource: true,
    },
  });
  return new Map(rows.map((row) => [row.personId, row]));
}

function teamSeasonDisplayLabel(row: {
  displayName: string;
  shortName: string | null;
  team: { name: string; shortName: string | null };
}): string {
  return row.displayName || row.shortName || row.team.shortName || row.team.name;
}

function buildPlayerPresentation(input: {
  imageUrl?: string | null;
  personId: string;
  displayName: string;
  shirtNumber: number | null;
  sortOrder: number;
  rosterEligible: boolean;
  rosterStatus: PlayerSquadStatus | null;
  participation: ParticipationRow | undefined;
  selected: boolean;
  editable: boolean;
  externalRelease: MatchSquadPlayerPresentation["externalRelease"];
}): MatchSquadPlayerPresentation {
  const availability = mapParticipationStatusToMatchAvailability(input.participation?.status);
  const availabilityConflict = hasMatchAvailabilityConflict({
    selected: input.selected,
    availability,
  });
  const presentation = getMatchParticipationStatusPresentation(
    input.participation?.status ?? null,
    { selected: input.selected, availability },
  );
  const staleRosterSelection = input.selected && !input.rosterEligible && !input.externalRelease;
  const rosterIneligibleLabel = input.externalRelease
    ? `${input.externalRelease.sourceTeamLabel} · freigegeben`
    : input.rosterEligible
      ? null
      : "Nicht mehr im Saison-Kader";
  return {
    personId: input.personId,
    displayName: input.displayName,
    imageUrl: input.imageUrl,
    shirtNumber: input.shirtNumber,
    sortOrder: input.sortOrder,
    rosterEligible: input.rosterEligible,
    rosterIneligibleLabel,
    rosterStatus: input.rosterStatus,
    availability,
    availabilityLabel: presentation.label,
    presentationStatus: presentation.status,
    presentationTone: presentation.tone,
    presentationIcon: presentation.icon,
    participationStatus: input.participation?.status ?? null,
    participationNote: input.participation?.note ?? null,
    responseSource: input.participation?.responseSource ?? null,
    responseProvenanceLabel: getParticipationResponseProvenanceLabel(
      input.participation?.responseSource,
    ),
    selected: input.selected,
    availabilityConflict,
    staleRosterSelection,
    canSelect: canSelectForMatchSquad({
      rosterEligible: input.rosterEligible,
      editable: input.editable,
      availability,
    }),
    canRemove: canRemoveFromMatchSquad({ selected: input.selected, editable: input.editable }),
    externalRelease: input.externalRelease,
  };
}

function deriveCounts(input: {
  structuralPlayers: MatchSquadPlayerPresentation[];
  selectedPlayers: MatchSquadPlayerPresentation[];
  structuralRosterTotal: number;
}): MatchSquadCounts {
  let available = 0;
  let unavailable = 0;
  let maybe = 0;
  let open = 0;
  let selected = 0;
  let selectedAvailable = 0;
  let selectedMaybe = 0;
  let selectedOpen = 0;
  let conflicts = 0;

  for (const player of input.structuralPlayers) {
    switch (player.presentationStatus) {
      case "AVAILABLE":
        available += 1;
        break;
      case "UNAVAILABLE":
        unavailable += 1;
        break;
      case "MAYBE":
        maybe += 1;
        break;
      case "OPEN":
      default:
        open += 1;
        break;
    }
  }

  for (const player of input.selectedPlayers) {
    if (!player.selected) continue;
    selected += 1;
    if (player.presentationStatus === "AVAILABLE") selectedAvailable += 1;
    if (player.presentationStatus === "MAYBE") selectedMaybe += 1;
    if (player.presentationStatus === "OPEN") selectedOpen += 1;
    if (player.availabilityConflict) conflicts += 1;
  }

  return {
    rosterTotal: input.structuralRosterTotal,
    available,
    unavailable,
    maybe,
    open,
    selected,
    selectedAvailable,
    selectedMaybe,
    selectedOpen,
    conflicts,
  };
}

type SelectedMemberRow = {
  personId: string;
  playerReleaseRequestId: string | null;
  playerReleaseRequest: {
    id: string;
    sourceTeamSeasonId: string;
    sourceTeamSeason: {
      displayName: string;
      shortName: string | null;
      team: { name: string; shortName: string | null };
    };
    playerRelease: {
      status: string;
      revokedAt: Date | null;
      scope: string;
      eventId: string | null;
      trainingSessionId: string | null;
      validFrom: Date;
      validUntil: Date;
      targetTeamSeasonId: string;
      sourceTeamSeasonId: string;
    };
    targetEvent: { startAt: Date; type: string };
  } | null;
};

async function loadSelectedMembers(matchSquadId: string): Promise<SelectedMemberRow[]> {
  return prisma.matchSquadMember.findMany({
    where: { matchSquadId },
    select: {
      personId: true,
      playerReleaseRequestId: true,
      playerReleaseRequest: {
        select: {
          id: true,
          sourceTeamSeasonId: true,
          sourceTeamSeason: {
            select: {
              displayName: true,
              shortName: true,
              team: { select: { name: true, shortName: true } },
            },
          },
          playerRelease: {
            select: {
              status: true,
              revokedAt: true,
              scope: true,
              eventId: true,
              trainingSessionId: true,
              validFrom: true,
              validUntil: true,
              targetTeamSeasonId: true,
              sourceTeamSeasonId: true,
            },
          },
          targetEvent: { select: { startAt: true, type: true } },
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });
}

async function loadSelectedPersonIds(matchSquadId: string): Promise<string[]> {
  const rows = await loadSelectedMembers(matchSquadId);
  return rows.map((row) => row.personId);
}

function resolveExternalReleasePresentation(
  member: SelectedMemberRow,
  context: ResolvedActivitySquadContext,
  activityKind: ActivitySquadEventKind,
  timezone: string,
): MatchSquadPlayerPresentation["externalRelease"] {
  const request = member.playerReleaseRequest;
  if (!request || !member.playerReleaseRequestId) {
    return null;
  }
  const release = request.playerRelease;
  const releaseActive =
    isPlayerReleaseOperationallyActive({
      status: release.status as PlayerReleaseStatus,
      validFrom: release.validFrom,
      validUntil: release.validUntil,
      timezone,
    }) &&
    isPlayerReleaseValidForTargetActivity({
      release: {
        status: release.status as PlayerReleaseStatus,
        scope: release.scope as PlayerReleaseScope,
        targetTeamSeasonId: release.targetTeamSeasonId,
        eventId: release.eventId,
        trainingSessionId: release.trainingSessionId,
        validFrom: release.validFrom,
        validUntil: release.validUntil,
      },
      targetTeamSeasonId: context.teamSeasonId,
      targetEventId: context.eventId,
      targetEventType: activityKind === "TOURNAMENT" ? "TOURNAMENT" : "MATCH",
      targetActivityStartAt: request.targetEvent.startAt,
      timezone,
    });
  return {
    sourceTeamSeasonId: request.sourceTeamSeasonId,
    sourceTeamLabel: teamSeasonDisplayLabel(request.sourceTeamSeason),
    playerReleaseRequestId: request.id,
    releaseRevoked: !releaseActive,
    releaseRevokedLabel: releaseActive ? null : "Freigabe widerrufen",
  };
}

async function getOrCreateDraftActivitySquad(
  tenantId: string,
  eventId: string,
  activityKind: ActivitySquadEventKind,
): Promise<{ id: string; updatedAt: Date; teamSeasonId: string; justCreated?: boolean }> {
  const context = await resolveActivitySquadEventContext(tenantId, eventId, activityKind);

  const existing = await prisma.matchSquad.findUnique({
    where: {
      tenantId_eventId: {
        tenantId,
        eventId,
      },
    },
    select: { id: true, updatedAt: true, teamSeasonId: true },
  });

  if (existing) {
    if (existing.teamSeasonId !== context.teamSeasonId) {
      throw new MatchSquadValidationError(
        "Gespeichertes Aufgebot passt nicht zur aufgelösten Team-Saison.",
        "STORED_TEAM_SEASON_MISMATCH",
      );
    }
    return existing;
  }

  const created = await prisma.matchSquad.create({
    data: {
      tenantId,
      eventId: context.eventId,
      teamSeasonId: context.teamSeasonId,
    },
    select: { id: true, updatedAt: true, teamSeasonId: true },
  });

  return { ...created, justCreated: true };
}

export async function getOrCreateDraftMatchSquad(
  tenantId: string,
  eventId: string,
): Promise<{ id: string; updatedAt: Date; teamSeasonId: string }> {
  const { id, updatedAt, teamSeasonId } = await getOrCreateDraftActivitySquad(tenantId, eventId, "MATCH");
  return { id, updatedAt, teamSeasonId };
}

async function buildActivitySquadViewModel(
  tenantId: string,
  eventId: string,
  activityKind: ActivitySquadEventKind,
  timezone = "Europe/Zurich",
): Promise<MatchSquadViewModel> {
  const context = await resolveActivitySquadEventContext(tenantId, eventId, activityKind);
  const editability = isMatchSquadEditable(context.status);

  const [rosterRows, squad, approvedReleaseCandidates] = await Promise.all([
    loadCurrentRosterRows(context.teamSeasonId, tenantId),
    prisma.matchSquad.findUnique({
      where: { tenantId_eventId: { tenantId, eventId } },
      select: { id: true, updatedAt: true, teamSeasonId: true },
    }),
    listApprovedReleaseAssignmentCandidates({
      tenantId,
      targetTeamSeasonId: context.teamSeasonId,
      targetEventId: eventId,
      targetEventType: activityKind === "TOURNAMENT" ? "TOURNAMENT" : "MATCH",
      timezone,
    }),
  ]);

  const rosterByPerson = new Map(rosterRows.map((row) => [row.personId, row]));
  const selectedMembers = squad ? await loadSelectedMembers(squad.id) : [];
  const selectedIds = selectedMembers.map((row) => row.personId);
  const participationPersonIds = [
    ...new Set([...rosterRows.map((row) => row.personId), ...selectedIds]),
  ];
  const missingIds = selectedIds.filter((id) => !rosterByPerson.has(id));
  const [participationByPerson, additionalPeople] = await Promise.all([
    loadParticipationByPerson(tenantId, eventId, participationPersonIds, activityKind),
    missingIds.length > 0
      ? prisma.person.findMany({
          where: { tenantId, id: { in: missingIds } },
          select: { id: true, firstName: true, lastName: true, displayName: true, imageUrl: true },
        })
      : [],
  ]);
  const additionalById = new Map(additionalPeople.map((person) => [person.id, person]));

  const selected: MatchSquadPlayerPresentation[] = [];
  for (const member of selectedMembers) {
    const personId = member.personId;
    const externalRelease = resolveExternalReleasePresentation(
      member,
      context,
      activityKind,
      timezone,
    );
    const rosterRow = rosterByPerson.get(personId);
    if (rosterRow) {
      selected.push(
        buildPlayerPresentation({
          personId: rosterRow.personId,
          displayName: formatPersonName(rosterRow.person),
          imageUrl: rosterRow.person.imageUrl,
          shirtNumber: rosterRow.shirtNumber,
          sortOrder: rosterRow.sortOrder,
          rosterEligible: true,
          rosterStatus: rosterRow.status,
          participation: participationByPerson.get(personId),
          selected: true,
          editable: editability.editable,
          externalRelease,
        }),
      );
      continue;
    }
    const person = additionalById.get(personId);
    if (!person) continue;
    selected.push(
      buildPlayerPresentation({
        personId: person.id,
        displayName: formatPersonName(person),
        imageUrl: person.imageUrl,
        shirtNumber: null,
        sortOrder: 9999,
        rosterEligible: false,
        rosterStatus: null,
        participation: participationByPerson.get(personId),
        selected: true,
        editable: editability.editable,
        externalRelease,
      }),
    );
  }

  const selectedSet = new Set(selected.map((row) => row.personId));
  const remaining = rosterRows
    .filter((row) => !selectedSet.has(row.personId))
    .map((row) =>
      buildPlayerPresentation({
        personId: row.personId,
        displayName: formatPersonName(row.person),
        imageUrl: row.person.imageUrl,
        shirtNumber: row.shirtNumber,
        sortOrder: row.sortOrder,
        rosterEligible: true,
        rosterStatus: row.status,
        participation: participationByPerson.get(row.personId),
        selected: false,
        editable: editability.editable,
        externalRelease: null,
      }),
    );

  const sortedSelected = sortMatchSquadPlayersForPresentation(selected);
  const sortedRemaining = sortMatchSquadPlayersForPresentation(remaining);
  const structuralPresentation = [
    ...sortedRemaining,
    ...sortedSelected.filter((row) => row.rosterEligible),
  ];
  const counts = deriveCounts({
    structuralPlayers: structuralPresentation,
    selectedPlayers: sortedSelected,
    structuralRosterTotal: rosterRows.length,
  });

  return {
    eventId: context.eventId,
    teamId: context.teamId,
    teamSeasonId: context.teamSeasonId,
    teamDisplayName: context.teamDisplayName,
    version: (squad?.updatedAt ?? new Date(0)).toISOString(),
    editable: editability.editable,
    readOnlyReason: editability.reason,
    selected: sortedSelected,
    remaining: sortedRemaining,
    selectedPersonIds: sortedSelected.map((row) => row.personId),
    remainingPersonIds: sortedRemaining.map((row) => row.personId),
    counts,
    approvedReleaseCandidates,
  };
}

export async function buildMatchSquadViewModel(
  tenantId: string,
  eventId: string,
): Promise<MatchSquadViewModel> {
  return buildActivitySquadViewModel(tenantId, eventId, "MATCH");
}

export async function buildTournamentSquadViewModel(
  tenantId: string,
  eventId: string,
): Promise<MatchSquadViewModel> {
  return buildActivitySquadViewModel(tenantId, eventId, "TOURNAMENT");
}

async function setActivitySquadMembers(input: {
  tenantId: string;
  eventId: string;
  activityKind: ActivitySquadEventKind;
  actorUserId: string | null;
  desiredPersonIds: string[];
  expectedVersion?: string | null;
  auditModuleKey: string;
}): Promise<MatchSquadViewModel> {
  const context = await resolveActivitySquadEventContext(
    input.tenantId,
    input.eventId,
    input.activityKind,
  );
  const editability = isMatchSquadEditable(context.status);
  if (!editability.editable) {
    throw new MatchSquadReadOnlyError(editability.reason ?? undefined);
  }

  const desired = uniquePersonIds(input.desiredPersonIds);
  const rosterRows = await loadCurrentRosterRows(context.teamSeasonId, input.tenantId);
  const eligibleIds = new Set(rosterRows.map((row) => row.personId));

  const squad = await getOrCreateDraftActivitySquad(
    input.tenantId,
    input.eventId,
    input.activityKind,
  );

  const existingMembers = await loadSelectedMembers(squad.id);
  const externalReleasePersonIds = new Set(
    existingMembers
      .filter((row) => row.playerReleaseRequestId)
      .map((row) => row.personId),
  );

  const tenantPeople = desired.length
    ? await prisma.person.findMany({
        where: { tenantId: input.tenantId, id: { in: desired } },
        select: { id: true },
      })
    : [];
  const tenantPersonIds = new Set(tenantPeople.map((person) => person.id));
  for (const personId of desired) {
    if (!tenantPersonIds.has(personId)) {
      throw new MatchSquadValidationError("Unbekannte Person — kann nicht aufgeboten werden.");
    }
    if (!eligibleIds.has(personId) && !externalReleasePersonIds.has(personId)) {
      throw new MatchSquadValidationError(
        "Person ist nicht im Saison-Kader dieses Teams.",
        "NOT_ROSTER_MEMBER",
      );
    }
  }

  const beforeIds = await loadSelectedPersonIds(squad.id);

  await prisma.$transaction(async (tx) => {
    if (input.expectedVersion) {
      const expected = new Date(input.expectedVersion);
      if (Number.isNaN(expected.getTime())) {
        throw new MatchSquadValidationError("Ungültige Version.");
      }
      const lock = await tx.matchSquad.updateMany({
        // Only the request creating the draft can resolve the empty-view version.
        where: {
          id: squad.id,
          updatedAt: squad.justCreated && expected.getTime() === 0 ? squad.updatedAt : expected,
        },
        data: { updatedAt: new Date() },
      });
      if (lock.count !== 1) {
        throw new MatchSquadConflictError();
      }
    }

    const currentRows = await tx.matchSquadMember.findMany({
      where: { matchSquadId: squad.id },
      select: { id: true, personId: true, playerReleaseRequestId: true },
    });
    const currentIds = new Set(currentRows.map((row) => row.personId));
    const desiredSet = new Set(desired);

    const toRemove = currentRows.filter((row) => !desiredSet.has(row.personId));
    const toAdd = desired.filter((personId) => !currentIds.has(personId));

    if (toRemove.length > 0) {
      const removedWithRelease = currentRows.filter(
        (row) => !desiredSet.has(row.personId) && row.playerReleaseRequestId,
      );
      for (const row of removedWithRelease) {
        void logAction({
          actorUserId: input.actorUserId,
          tenantId: input.tenantId,
          moduleKey: input.auditModuleKey,
          entityType: "PlayerReleaseRequest",
          entityId: row.playerReleaseRequestId!,
          action: "UNASSIGN",
          afterJson: { matchSquadMemberId: row.id, eventId: input.eventId },
        });
      }
      await tx.matchSquadMember.deleteMany({
        where: { id: { in: toRemove.map((row) => row.id) } },
      });
    }

    if (toAdd.length > 0) {
      await tx.matchSquadMember.createMany({
        data: toAdd.map((personId) => ({
          matchSquadId: squad.id,
          personId,
        })),
      });
    }

    if (!input.expectedVersion) {
      await tx.matchSquad.update({
        where: { id: squad.id },
        data: { updatedAt: new Date() },
      });
    }
  });

  const afterView =
    input.activityKind === "MATCH"
      ? await buildMatchSquadViewModel(input.tenantId, input.eventId)
      : await buildTournamentSquadViewModel(input.tenantId, input.eventId);

  void logAction({
    actorUserId: input.actorUserId,
    tenantId: input.tenantId,
    moduleKey: input.auditModuleKey,
    entityType: "MatchSquad",
    entityId: squad.id,
    action: beforeIds.length === 0 ? "CREATE" : "UPDATE",
    beforeJson: { personIds: beforeIds },
    afterJson: { personIds: afterView.selectedPersonIds },
    metadataJson: {
      eventId: input.eventId,
      teamSeasonId: context.teamSeasonId,
      teamId: context.teamId,
    },
  });

  return afterView;
}

export async function setMatchSquadMembers(input: {
  tenantId: string;
  eventId: string;
  actorUserId: string | null;
  desiredPersonIds: string[];
  expectedVersion?: string | null;
}): Promise<MatchSquadViewModel> {
  return setActivitySquadMembers({
    ...input,
    activityKind: "MATCH",
    auditModuleKey: "matchcenter",
  });
}

export async function setTournamentSquadMembers(input: {
  tenantId: string;
  eventId: string;
  actorUserId: string | null;
  desiredPersonIds: string[];
  expectedVersion?: string | null;
}): Promise<MatchSquadViewModel> {
  return setActivitySquadMembers({
    ...input,
    activityKind: "TOURNAMENT",
    auditModuleKey: "tournamentcenter",
  });
}

/** Product invariant for 01B: remaining roster players are NOT cross-team available. */
export function remainingRosterIsNotCrossTeamAvailability(): true {
  return true;
}
