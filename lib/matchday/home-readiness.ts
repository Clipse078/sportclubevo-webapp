import type { PrismaClient } from "@prisma/client";
import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { isOwnAccountMembershipActive, ownAccountMembershipScope, ownAccountActiveMembershipWhere } from "@/lib/auth/active-tenant-membership";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";
import { PERMISSIONS as P, type PermissionKey } from "@/lib/permissions/permissions";
import { currentTeamSeasonWhere } from "@/lib/teams/current-season";
import { currentTrainerAllocationWhere } from "@/lib/teams/current-trainer-scope";
import { isKnownKickoffForMatch } from "@/lib/match/kickoff-semantics";

import { currentSeasonRosterPlayerSquadMemberWhere } from "@/lib/teams/player-squad-structural-filter";
import { scheduledMemberEventWhere } from "@/lib/events/member-event-visibility";
import { homeWeekend } from "./weekend";

const unavailable = () => new Error("Spielübersicht nicht verfügbar.");
const MAX_MATCHES = 32;
const MAX_PLAYERS = 100;
const DAY = 86_400_000;

export type HomeMatchWindow = {
  teamId: string;
  teamSeasonId: string;
  from: Date;
  until: Date;
};

/** Server only. The parent chooses an explicit half-open interval in club
 * time. No supplied tenant, user, minimum, invitation or permission snapshot.
 * The output is evidence for the home pilot, never issuance of a task. */
export async function readHomeMatchReadiness(db: Pick<PrismaClient, "$transaction" | "tenantMembership">, window: HomeMatchWindow | { teamId: string; teamSeasonId: string; weekendAt: Date }) {
  const session = await getRequestAuthSession();
  const scope = ownAccountMembershipScope(session?.user ?? {});
  const { teamId, teamSeasonId } = window;
  if (!scope || !teamId?.trim() || !teamSeasonId?.trim()) throw unavailable();
  if ("weekendAt" in window ? !(window.weekendAt instanceof Date && Number.isFinite(+window.weekendAt)) : (
      !(window.from instanceof Date) || !(window.until instanceof Date) ||
      !(+window.until > +window.from) || +window.until - +window.from > 8 * DAY)) throw unavailable();
  const { tenantId, userId } = scope;
  const result = await db.$transaction(async tx => {
    const membership = await tx.tenantMembership.findFirst({
      where: ownAccountActiveMembershipWhere(scope),
      select: { tenant: { select: { key: true, timezone: true } } },
    });
    if (!membership) throw unavailable();
    const tenantKey = membership.tenant.key;
    const rights = await readFreshRecordSources(tx, { tenantId, tenantKey, userId });
    const has = (key: PermissionKey) => !!rights?.tenant.includes(key) && !rights.denied.has(key);
    if (!rights || !has(P.EVENTS_VIEW) || !has(P.TEAMS_VIEW)) throw unavailable();
    const manager = has(P.EVENTS_MANAGE) || has(P.TEAMS_MANAGE);
    const showPitch = has(P.FACILITIES_VIEW);
    const showStaff = has(P.PEOPLE_VIEW) && has(P.USERS_MANAGE_MEMBERSHIPS);
    // The operational participation audience requires a separate live
    // communication-view grant, even when the actor can manage fixtures.
    const showSquad = has(P.PEOPLE_VIEW) && has(P.COMMUNICATION_TEAM_VIEW);
    const activePerson = { tenantId, isActive: true };
    // Apply the participation reader's structural roster before either cap.
    // An RSVP describes a response, never medical clearance or attendance.
    const rosterPlayer = {
      ...activePerson, isPlayer: true,
      playerSquadMembers: { some: currentSeasonRosterPlayerSquadMemberWhere(teamSeasonId) },
    };
    const team = await tx.teamSeason.findFirst({
      where: {
        id: teamSeasonId, teamId, status: "ACTIVE", ...currentTeamSeasonWhere(),
        team: { tenantId, isActive: true },
        ...(!manager && { trainerTeamMembers: { some: currentTrainerAllocationWhere({
          tenantId, tenantKey, userId, teamId, teamSeasonId,
        }) } }),
      },
      select: {
        seasonId: true,
        trainerTeamMembers: showStaff ? {
          where: { status: "ACTIVE", person: activePerson }, select: { id: true }, take: 1,
        } : false,
        staffAssignments: showStaff ? {
          where: { role: "TRAINER", person: activePerson }, select: { id: true }, take: 1,
        } : false,
      },
    });
    if (!team) throw unavailable();

    const timeZone = membership.tenant.timezone ?? "Europe/Zurich";
    const { from, until } = "weekendAt" in window ? homeWeekend(window.weekendAt, timeZone) : window;
    // A seasonless import can belong to a different team. Only accept the
    // exact linked team-season or the same explicit team + season pair.
    // One readiness audience. Neither team nor event management makes this
    // a draft-planning surface. Filter before pagination and evidence reads.
    const matches = await tx.event.findMany({
      where: {
        tenantId, teamId, type: "MATCH", homeAway: "HOME", ...scheduledMemberEventWhere(),
        startAt: { gte: from, lt: until },
        OR: [
          { teamSeasonId, seasonId: team.seasonId },
          { teamSeasonId, seasonId: null },
          { teamSeasonId: null, seasonId: team.seasonId },
        ],
      },
      orderBy: [{ startAt: "asc" }, { id: "asc" }], take: MAX_MATCHES + 1,
      select: {
        id: true, startAt: true, allDay: true, source: true,
        pitchCode: showPitch,
        eventFacilityAllocations: {
          where: { tenantId, ...(!showPitch && { id: { in: [] } }), facilityResource: { tenantId, type: { in: ["FULL_PITCH","HALF_PITCH"] },
            status: "ACTIVE", facility: { tenantId, status: "ACTIVE" } } },
          select: { facilityResource: { select: { code: true } } }, take: 2,
        },
        matchSquads: {
          where: { tenantId, teamSeasonId, ...(!showSquad && { id: { in: [] } }) }, take: 2,
          select: { members: {
            where: { person: rosterPlayer },
            select: { personId: true }, take: MAX_PLAYERS + 1,
          } },
        },
        participationResponses: showSquad ? {
          where: { tenantId, teamSeasonId, eventKind: "MATCH", trainingSessionId: null,
            person: rosterPlayer, status: "YES" },
          select: { personId: true }, take: MAX_PLAYERS + 1,
        } : false,
      },
    });
    const assigned = showStaff && (team.trainerTeamMembers.length > 0 || team.staffAssignments.length > 0);
    return {
      tenantId, teamSeasonId, timeZone,
      coverage: "HOME_TEAM_SEASON_ONLY" as const,
      truncated: matches.length > MAX_MATCHES,
      matches: matches.slice(0, MAX_MATCHES).map(match => {
        const known = !match.allDay && isKnownKickoffForMatch({ startAt: match.startAt, eventSource: match.source });
        const code = match.pitchCode?.trim();
        const fields = showPitch ? match.eventFacilityAllocations : [];
        // A text code alone does not prove a valid operational allocation.
        const pitch = !showPitch ? "UNKNOWN" : !fields.length && !code ? "MISSING"
          : fields.length === 1 && (!code || fields[0].facilityResource.code === code)
            ? "ALLOCATED" : "REVIEW";
        const selected = showSquad && match.matchSquads.length === 1 ? match.matchSquads[0].members : null;
        const responses = showSquad ? match.participationResponses : [];
        const roster = selected && selected.length <= MAX_PLAYERS && responses.length <= MAX_PLAYERS
          ? new Set(selected.map(person => person.personId)) : null;
        const confirmed = roster ? new Set(responses.filter(row => roster.has(row.personId)).map(row => row.personId)) : null;
        return {
          eventId: match.id,
          scheduledDate: match.startAt.toISOString(),
          kickoff: known ? match.startAt.toISOString() : null,
          pitch,
          coaching: !showStaff ? "UNKNOWN" : assigned ? "ASSIGNED_UNCONFIRMED" : "MISSING",
          // Guest/release players require separate authority. Never interpret
          // this regular-player subset as the full match-day minimum.
          regularSquad: roster && confirmed ? { selected: roster.size, confirmed: confirmed.size } : null,
          minimumSquad: "UNKNOWN", referee: "UNKNOWN", kit: "UNKNOWN", travel: "UNKNOWN",
        } as const;
      }),
    };
  }, { isolationLevel: "RepeatableRead" });
  // A repeatable snapshot cannot see a membership replaced during the read.
  if (!await isOwnAccountMembershipActive(db, scope)) throw unavailable();
  return result;
}
