/**
 * lib/attendance/event-reference.ts
 *
 * Validates and normalises discriminated event references for attendance.
 */

import type { AttendanceEventKind, EventType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { scheduledMemberEventWhere } from "@/lib/events/member-event-visibility";
import { trainingSeriesPublishedVisibilityWhere } from "@/lib/training/training-published-visibility";
import type { AttendanceEventRef } from "./types";
import {
  AttendanceEventNotFoundError,
  AttendanceTenantMismatchError,
  AttendanceValidationError,
} from "./errors";

const EVENT_KIND_TO_EVENT_TYPE: Record<"MATCH" | "TOURNAMENT", EventType> = {
  MATCH: "MATCH",
  TOURNAMENT: "TOURNAMENT",
};

export function assertValidEventRefShape(event: AttendanceEventRef): void {
  if (!["TRAINING", "MATCH", "TOURNAMENT", "CLUB_EVENT"].includes(event.eventKind)) {
    throw new AttendanceValidationError("Ungültiger Event-Typ.");
  }
  if (event.eventKind === "TRAINING") {
    if (!event.trainingSessionId?.trim()) {
      throw new AttendanceValidationError("TrainingSession-ID fehlt.");
    }
    return;
  }

  if (!event.eventId?.trim()) {
    throw new AttendanceValidationError("Event-ID fehlt.");
  }
}

export async function resolveAttendanceEventContext(
  tenantId: string,
  teamSeasonId: string,
  event: AttendanceEventRef,
  options?: { strictTeamScope?: boolean },
  db: Pick<Prisma.TransactionClient, "teamSeason" | "event" | "trainingSession"> = prisma,
): Promise<{
  teamSeasonId: string;
  eventKind: AttendanceEventKind;
  trainingSessionId: string | null;
  eventId: string | null;
  title: string;
  date: Date;
}> {
  assertValidEventRefShape(event);

  const teamSeason = await db.teamSeason.findFirst({
    where: {
      id: teamSeasonId,
      team: { tenantId },
    },
    select: {
      id: true,
      teamId: true,
      seasonId: true,
    },
  });

  if (!teamSeason) {
    throw new AttendanceTenantMismatchError("Team-Saison gehört nicht zu diesem Mandanten.");
  }

  if (event.eventKind === "CLUB_EVENT") {
    const calendarEvent = await db.event.findFirst({
      where: {
        id: event.eventId,
        tenantId,
        type: "OTHER",
      },
      select: { id: true, title: true, startAt: true },
    });

    if (!calendarEvent) {
      throw new AttendanceEventNotFoundError("Veranstaltung nicht gefunden.");
    }

    return {
      teamSeasonId,
      eventKind: "CLUB_EVENT",
      trainingSessionId: null,
      eventId: calendarEvent.id,
      title: calendarEvent.title,
      date: calendarEvent.startAt,
    };
  }

  if (event.eventKind === "TRAINING") {
    const session = await db.trainingSession.findFirst({
      where: {
        id: event.trainingSessionId,
        tenantId,
        teamSeasonId,
        ...(options?.strictTeamScope
          ? { status: "SCHEDULED", trainingSeries: { tenantId, teamSeasonId, ...trainingSeriesPublishedVisibilityWhere() } }
          : { trainingSeries: { tenantId, teamSeasonId } }),
      },
      select: {
        id: true,
        date: true,
        startAt: true,
        trainingSeries: {
          select: {
            title: true,
          },
        },
      },
    });

    if (!session) {
      throw new AttendanceEventNotFoundError("Trainingseinheit nicht gefunden.");
    }

    return {
      teamSeasonId,
      eventKind: "TRAINING",
      trainingSessionId: session.id,
      eventId: null,
      title: session.trainingSeries.title,
      date: session.startAt,
    };
  }

  const expectedType = EVENT_KIND_TO_EVENT_TYPE[event.eventKind as "MATCH" | "TOURNAMENT"];
  const teamSeasonConstraint =
    event.eventKind === "MATCH"
      ? { seasonId: teamSeason.seasonId }
      : { teamSeasonId };
  const calendarEvent = await db.event.findFirst({
    where: {
      id: event.eventId,
      tenantId,
      type: expectedType,
      teamId: teamSeason.teamId,
      ...teamSeasonConstraint,
      ...(options?.strictTeamScope ? scheduledMemberEventWhere() : {}),
      ...(event.eventKind === "MATCH"
        ? { OR: [{ teamSeasonId: null }, { teamSeasonId }] }
        : {}),
    },
    select: {
      id: true,
      title: true,
      startAt: true,
    },
  });

  if (!calendarEvent) {
    throw new AttendanceEventNotFoundError("Event nicht gefunden.");
  }

  return {
    teamSeasonId,
    eventKind: event.eventKind,
    trainingSessionId: null,
    eventId: calendarEvent.id,
    title: calendarEvent.title,
    date: calendarEvent.startAt,
  };
}

export function toAttendanceEventRef(input: {
  eventKind: AttendanceEventKind;
  trainingSessionId?: string | null;
  eventId?: string | null;
}): AttendanceEventRef {
  if (input.eventKind === "TRAINING") {
    return {
      eventKind: "TRAINING",
      trainingSessionId: String(input.trainingSessionId ?? ""),
    };
  }

  return {
    eventKind: input.eventKind,
    eventId: String(input.eventId ?? ""),
  };
}
