import { canMoveOccurrence } from "@/lib/events/club-occurrence";
import { prisma } from "@/lib/db/prisma";
import { resolveTenantEventTimezone } from "@/lib/events/tenant-local-datetime";
import { isoToLocalDate } from "@/lib/planning-hub/planner-time";
import { createEffectivePermissionResolver } from "@/lib/permissions/services/effective-permission-resolver";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { members, MoveError } from "./training-availability";

export type ActivityKind = "tournament" | "club";
export async function eventMoveSource(tenantId: string, id: string, userId: string, kind: ActivityKind) {
  const allowed = await createEffectivePermissionResolver(prisma).hasPermission({
    userId, tenantId, permission: PERMISSIONS.EVENTS_MANAGE,
  });
  if (!allowed) throw new MoveError("Keine Berechtigung für diesen Termin.");
  const event = await prisma.event.findFirst({
    where: { id, tenantId, type: kind === "club" ? "OTHER" : "TOURNAMENT",
      source: "MANUAL", status: "SCHEDULED", allDay: false, ...(kind === "tournament" ? { clubEventSeriesId: null } : {}) },
    select: {
      id: true, title: true, type: true, clubEventSeriesId: true, clubEventOccurrenceDateKey: true, teamId: true, seasonId: true, teamSeasonId: true,
      updatedAt: true, startAt: true, endAt: true, meetingTime: true, participationResponseDueAt: true,
      pitchCode: true, homeDressingRoomCode: true, tenant: { select: { timezone: true } },
      eventFacilityAllocations: { where: { tenantId }, select: { facilityResourceId: true } },
      tournamentResourceAllocations: { where: { tenantId }, select: { facilityResourceId: true } },
      tournamentParticipants: { where: { tenantId }, select: { teamId: true,
        dressingRoomAllocations: { where: { tenantId }, select: { facilityResourceId: true } } } },
      tournamentBreaks: { take: 1, select: { id: true } },
      tournamentScheduleVersions: { where: { assignments: { some: {} } }, take: 1, select: { id: true } },
      participationResponses: { where: { tenantId, status: { not: "NO" } }, select: { personId: true } },
      participationAudienceEntries: { where: { tenantId }, select: { kind: true, orgUnitId: true, roleId: true, personId: true, teamId: true } },
      clubEventOrganisationalAudienceTeams: { where: { tenantId }, select: { teamId: true } },
      matchSquads: { where: { tenantId }, select: { members: { select: { personId: true } } } },
    },
  });
  if (!event || !event.endAt || +event.startAt <= Date.now() || event.endAt <= event.startAt)
    throw new MoveError("Nur zukünftige Einzeltermine mit Beginn und Ende können verschoben werden.");
  if (!await canMoveOccurrence(tenantId, event))
    throw new MoveError("Dieser Serientermin ist nicht mehr verfügbar.");
  const timezone = resolveTenantEventTimezone(event.tenant?.timezone);
  if (isoToLocalDate(event.startAt, timezone) !== isoToLocalDate(event.endAt, timezone))
    throw new MoveError("Mehrtägige Termine müssen separat koordiniert werden.");
  if (event.tournamentBreaks.length || event.tournamentScheduleVersions.length)
    throw new MoveError("Der Turnierplan enthält feste Zeiten. Bitte zuerst mit der Spielleitung abstimmen.");
  const teamIds = [...new Set([event.teamId, ...event.tournamentParticipants.map(p => p.teamId),
    ...event.participationAudienceEntries.map(p => p.teamId), ...event.clubEventOrganisationalAudienceTeams.map(p => p.teamId)]
    .filter((v): v is string => !!v))];
  const [rosters, invitees] = await Promise.all([prisma.teamSeason.findMany({
    where: { team: { tenantId }, OR: [
      ...(event.teamSeasonId ? [{ id: event.teamSeasonId }] : []),
      { teamId: { in: teamIds }, ...(event.seasonId ? { seasonId: event.seasonId } : {status: "ACTIVE" as const}) },
    ] }, select: { id: true, teamId: true, ...members },
  }), kind === "club" && event.participationAudienceEntries.some(entry => entry.kind !== "PERSON")
    ? import("@/lib/events/club-event-participation-audience-service").then(m => m.expandClubEventAudience(tenantId, event.participationAudienceEntries.filter(entry => entry.kind !== "PERSON")))
    : []]);
  const called = [...invitees.map(personId=>({personId})), ...event.participationResponses, ...event.matchSquads.flatMap(s => s.members),
    ...event.participationAudienceEntries.flatMap(p => p.personId ? [{personId:p.personId}] : [])];
  const resourceIds = [...event.eventFacilityAllocations, ...event.tournamentResourceAllocations,
    ...event.tournamentParticipants.flatMap(p => p.dressingRoomAllocations)].map(a => a.facilityResourceId);
  return { id, kind, event, updatedAt: event.updatedAt, start: event.startAt, end: event.endAt,
    timezone, participationResponseDueAt: event.participationResponseDueAt, rosters, teamIds, called, resourceIds };
}
export type EventMoveSource = Awaited<ReturnType<typeof eventMoveSource>>;
