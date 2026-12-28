import { prisma } from "@/lib/db/prisma";
import { scheduledMemberEventWhere } from "@/lib/events/member-event-visibility";
import { trainingSeriesPublishedVisibilityWhere } from "@/lib/training/training-published-visibility";
import type { MyParticipationRequest } from "./types";

export type CurrentParticipationTeam = {
  teamSeasonId: string;
  teamId: string;
  seasonId: string;
};

/**
 * These are the minimum resource identities necessary to revalidate a
 * previously projected self-service row. Never expose them as a new feed or
 * use the result without the separately verified current subject/roster.
 */
export async function loadLiveSelfServiceEventRefs(
  tenantId: string,
  rows: readonly MyParticipationRequest[],
) {
  const teamSeasonIds = [...new Set(rows.map(row => row.teamSeasonId))];
  const trainingIds = [...new Set(rows.flatMap(row =>
    row.event.eventKind === "TRAINING" && row.event.trainingSessionId ? [row.event.trainingSessionId] : []
  ))];
  const calendarIds = [...new Set(rows.flatMap(row =>
    (row.event.eventKind === "MATCH" || row.event.eventKind === "TOURNAMENT") && row.event.eventId ? [row.event.eventId] : []
  ))];

  const [training, calendar] = await Promise.all([
    trainingIds.length ? prisma.trainingSession.findMany({
      where: {
        tenantId, id: { in: trainingIds }, status: "SCHEDULED",
        teamSeasonId: { in: teamSeasonIds },
        trainingSeries: { tenantId, teamSeasonId: { in: teamSeasonIds }, ...trainingSeriesPublishedVisibilityWhere() },
      },
      select: { id: true, teamSeasonId: true, trainingSeries: { select: { teamSeasonId: true } } },
    }) : [],
    calendarIds.length ? prisma.event.findMany({
      where: {
        tenantId, id: { in: calendarIds }, type: { in: ["MATCH", "TOURNAMENT"] },
        ...scheduledMemberEventWhere(),
      },
      select: { id: true, type: true, teamId: true, teamSeasonId: true, seasonId: true },
    }) : [],
  ]);
  return {
    training: new Map(training.map(event => [event.id, event])),
    calendar: new Map(calendar.map(event => [event.id, event])),
  };
}

export function isLiveSelfServiceEventRef(
  request: MyParticipationRequest,
  currentTeam: CurrentParticipationTeam,
  refs: Awaited<ReturnType<typeof loadLiveSelfServiceEventRefs>>,
): boolean {
  const { event } = request;
  if (request.teamSeasonId !== currentTeam.teamSeasonId) return false;
  if (event.eventKind === "TRAINING") {
    const row = event.trainingSessionId && refs.training.get(event.trainingSessionId);
    return Boolean(row && row.teamSeasonId === currentTeam.teamSeasonId &&
      row.trainingSeries.teamSeasonId === currentTeam.teamSeasonId);
  }
  if (event.eventKind !== "MATCH" && event.eventKind !== "TOURNAMENT") return false;
  const row = event.eventId && refs.calendar.get(event.eventId);
  if (!row || row.type !== event.eventKind || row.teamId !== currentTeam.teamId) return false;
  return row.type === "TOURNAMENT"
    ? row.teamSeasonId === currentTeam.teamSeasonId
    : row.seasonId === currentTeam.seasonId &&
      (row.teamSeasonId === null || row.teamSeasonId === currentTeam.teamSeasonId);
}
