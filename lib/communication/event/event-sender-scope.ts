/**
 * Resolve an event origin without granting any sender authority. A tournament
 * may have several active club teams; a teamless tournament is not a club-wide
 * event. Club-event team-only invitations use the same explicit team list.
 */
import { prisma } from "@/lib/db/prisma";

type EventSenderOrigin = { kind: "TEAMS"; teamIds: string[] } | { kind: "CLUB" };
type TeamIdentity = { id: string; tenantId: string | null; isActive: boolean };
function ownedTeam(team: TeamIdentity | null | undefined, tenantId: string) {
  return team?.tenantId === tenantId && team.isActive ? team.id : null;
}
const teamIdentity = { id: true, tenantId: true, isActive: true } as const;

export async function resolveEventSenderOrigin(input: {
  tenantId: string;
  eventId: string;
}): Promise<EventSenderOrigin | null> {
  const { tenantId, eventId } = input;
  const event = await prisma.event.findFirst({
    where: { id: eventId, tenantId, tenant: { status: "ACTIVE" } },
    select: {
      type: true, teamId: true, teamSeasonId: true,
      team: { select: teamIdentity },
      teamSeason: { select: { team: { select: teamIdentity } } },
      tournamentParticipants: { where: { tenantId, teamId: { not: null } }, orderBy: [{ displayOrder: "asc" }, { id: "asc" }], select: { team: { select: teamIdentity } } },
      participationAudienceEntries: { where: { tenantId }, orderBy: { id: "asc" }, select: { kind: true, team: { select: teamIdentity } } },
    },
  });
  if (event) {
    const primary = event.teamSeasonId
      ? ownedTeam(event.teamSeason?.team, tenantId)
      : ownedTeam(event.team, tenantId);
    // An invalid explicitly linked owner must not become a whole-club event.
    if ((event.teamSeasonId || event.teamId) && !primary) return null;
    if (event.type === "OTHER" && event.participationAudienceEntries.length > 0) {
      const teamEntries = event.participationAudienceEntries.filter(entry => entry.kind === "TEAM");
      const teams = teamEntries.map(entry => ownedTeam(entry.team, tenantId));
      if (teams.some(id => id === null)) return null;
      if (teamEntries.length === event.participationAudienceEntries.length) {
        return { kind: "TEAMS", teamIds: [...new Set(teams.filter((id): id is string => id !== null))] };
      }
      // Mixed or person/role/unit invitations use the existing club access path.
      return { kind: "CLUB" };
    }
    if (event.type === "TOURNAMENT") {
      const participants = event.tournamentParticipants.map(row => ownedTeam(row.team, tenantId));
      if (participants.some(id => id === null)) return null;
      return { kind: "TEAMS", teamIds: [...new Set([primary, ...participants].filter((id): id is string => Boolean(id)))] };
    }
    if (primary) return { kind: "TEAMS", teamIds: [primary] };
    return event.type === "OTHER" ? { kind: "CLUB" } : null;
  }

  const training = await prisma.trainingSession.findFirst({
    where: { id: eventId, tenantId, teamSeason: { team: { tenantId, isActive: true, tenant: { status: "ACTIVE" } } } },
    select: { teamSeason: { select: { teamId: true } } },
  });
  return training ? { kind: "TEAMS", teamIds: [training.teamSeason.teamId] } : null;
}
