/**
 * SCE-EVENTS-AUDIENCE-01 — club-event participation anchor without squad teamSeason requirement.
 */

import { prisma } from "@/lib/db/prisma";
import type { ResolvedEventParticipationAnchor } from "@/lib/communication/event/event-participation-anchor";
import { TeamCommunicationNotFoundError } from "@/lib/communication/team/team-communication-errors";
import { clubEventAudienceEventWhere } from "@/lib/events/club-event-participation-audience-policy";
import { isClubEventType } from "@/lib/events/domain-audience/club-event-relevance";

export async function resolveClubEventParticipationAnchor(input: {
  tenantId: string;
  eventId: string;
}): Promise<ResolvedEventParticipationAnchor> {
  const calendarEvent = await prisma.event.findFirst({
    where: { id: input.eventId, ...clubEventAudienceEventWhere(input.tenantId) },
    select: {
      id: true,
      title: true,
      startAt: true,
      type: true,
      teamId: true,
      teamSeasonId: true,
      team: { select: { tenantId: true } },
      teamSeason: { select: { teamId: true, team: { select: { tenantId: true } } } },
    },
  });
  if (!calendarEvent || !isClubEventType(calendarEvent.type)
      || (calendarEvent.teamId && calendarEvent.team?.tenantId !== input.tenantId)
      || (calendarEvent.teamSeasonId && (calendarEvent.teamSeason?.team.tenantId !== input.tenantId
        || calendarEvent.teamSeason.teamId !== calendarEvent.teamId))) {
    throw new TeamCommunicationNotFoundError("club event not found");
  }

  return {
    tenantId: input.tenantId,
    teamId: calendarEvent.teamId ?? "",
    teamSeasonId: calendarEvent.teamSeasonId ?? "",
    title: calendarEvent.title,
    startAt: calendarEvent.startAt,
    participationEvent: { eventKind: "CLUB_EVENT", eventId: calendarEvent.id },
    contextEventId: calendarEvent.id,
    anchorRef: {
      eventKind: "CLUB_EVENT",
      eventId: calendarEvent.id,
      teamSeasonId: calendarEvent.teamSeasonId ?? "",
      contextEventId: calendarEvent.id,
    },
  };
}
