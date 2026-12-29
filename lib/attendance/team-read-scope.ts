import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { currentTeamSeasonWhere } from "@/lib/teams/current-season";
import { currentSeasonRosterPlayerSquadMemberWhere } from "@/lib/teams/player-squad-structural-filter";
import { AttendanceEventNotFoundError, AttendanceValidationError } from "./errors";
import type { AttendanceEventRef } from "./types";

export function attendanceSeason(tenantId: string): Prisma.TeamSeasonWhereInput {
  return {
    ...currentTeamSeasonWhere(), status: "ACTIVE",
    team: { tenantId, isActive: true, tenant: { status: "ACTIVE" } },
  };
}

export function attendanceRoster(tenantId: string, teamSeasonId: string): Prisma.PlayerSquadMemberWhereInput {
  return {
    ...currentSeasonRosterPlayerSquadMemberWhere(teamSeasonId),
    teamSeason: attendanceSeason(tenantId),
    person: { tenantId, isActive: true, isPlayer: true },
  };
}

function trainingScope(tenantId: string, teamSeasonId: string): Prisma.TrainingSessionWhereInput {
  return { tenantId, teamSeasonId, trainingSeries: { tenantId, teamSeasonId } };
}

// Keep legacy matches only when both their team and season agree. For
// tournaments the team-season is canonical and seasonId can be null.
function calendarScope(
  tenantId: string, teamSeasonId: string, type: "MATCH" | "TOURNAMENT", checkSeason = false,
): Prisma.EventWhereInput {
  const owner = { teamSeasons: { some: { id: teamSeasonId } } };
  return {
    tenantId, type,
    team: checkSeason ? { teamSeasons: { some: { id: teamSeasonId, ...attendanceSeason(tenantId) } } } : owner,
    ...(type === "MATCH"
      ? { season: owner, OR: [{ teamSeasonId: null }, { teamSeasonId }] }
      : { teamSeasonId }),
  };
}

export function teamAttendanceRecords(
  tenantId: string, teamSeasonId: string, event?: AttendanceEventRef,
): Prisma.AttendanceRecordWhereInput {
  const training = {
    eventKind: "TRAINING", eventId: null, trainingSession: trainingScope(tenantId, teamSeasonId),
  } satisfies Prisma.AttendanceRecordWhereInput;
  const calendar = (type: "MATCH" | "TOURNAMENT") => ({
    eventKind: type, trainingSessionId: null, event: calendarScope(tenantId, teamSeasonId, type),
  });
  // A sheet for one event only needs the corresponding branch of the history predicate.
  if (event?.eventKind === "CLUB_EVENT") throw new AttendanceValidationError("Ungültiger Teamtermin.");
  const source = !event
    ? { OR: [training, calendar("MATCH"), calendar("TOURNAMENT")] }
    : event.eventKind === "TRAINING"
      ? { ...training, trainingSessionId: event.trainingSessionId }
      : { ...calendar(event.eventKind), eventId: event.eventId };
  return {
    tenantId, teamSeasonId,
    teamSeason: attendanceSeason(tenantId),
    person: {
      tenantId, isActive: true, isPlayer: true,
      playerSquadMembers: { some: currentSeasonRosterPlayerSquadMemberWhere(teamSeasonId) },
    },
    ...source,
  };
}

/** Team sheets never resolve arbitrary club events. Staff may see internal planning entries. */
export async function teamSheetEvent(tenantId: string, teamSeasonId: string, event: AttendanceEventRef) {
  if (event.eventKind === "TRAINING" && event.trainingSessionId.trim()) {
    const session = await prisma.trainingSession.findFirst({
      where: {
        id: event.trainingSessionId, ...trainingScope(tenantId, teamSeasonId),
        teamSeason: attendanceSeason(tenantId),
      },
      select: { startAt: true, trainingSeries: { select: { title: true } } },
    });
    if (!session) throw new AttendanceEventNotFoundError("Trainingseinheit nicht gefunden.");
    return { title: session.trainingSeries.title, date: session.startAt };
  }
  if ((event.eventKind === "MATCH" || event.eventKind === "TOURNAMENT") && event.eventId.trim()) {
    const entry = await prisma.event.findFirst({
      where: {
        id: event.eventId, ...calendarScope(tenantId, teamSeasonId, event.eventKind, true),
      },
      select: { title: true, startAt: true },
    });
    if (!entry) throw new AttendanceEventNotFoundError("Event nicht gefunden.");
    return { title: entry.title, date: entry.startAt };
  }
  throw new AttendanceValidationError("Ungültiger Teamtermin.");
}
