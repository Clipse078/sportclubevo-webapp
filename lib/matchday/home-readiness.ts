import type { Prisma, PrismaClient } from "@prisma/client";
import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { ownAccountMembershipScope, ownAccountActiveMembershipWhere } from "@/lib/auth/active-tenant-membership";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";
import { PERMISSIONS as P, type PermissionKey } from "@/lib/permissions/permissions";
import { currentTeamSeasonWhere } from "@/lib/teams/current-season";
import { currentTrainerAllocationWhere } from "@/lib/teams/current-trainer-scope";
import { isKnownKickoffForMatch } from "@/lib/match/kickoff-semantics";

import { currentSeasonRosterPlayerSquadMemberWhere } from "@/lib/teams/player-squad-structural-filter";
import { scheduledMemberEventWhere } from "@/lib/events/member-event-visibility";
import { homeWeekend } from "./weekend";

type AccessReader = Pick<PrismaClient, "tenantMembership" | "userRole" | "userPermissionOverride">;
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
export async function readHomeMatchReadiness(db: Pick<PrismaClient, "$transaction" | "teamSeason" | "event"> & AccessReader, window: HomeMatchWindow | { teamId: string; teamSeasonId: string; weekendAt: Date }) {
  const session = await getRequestAuthSession();
  const scope = ownAccountMembershipScope(session?.user ?? {});
  const { teamId, teamSeasonId } = window;
  if (!scope || !teamId?.trim() || !teamSeasonId?.trim()) throw unavailable();
  if ("weekendAt" in window ? !(window.weekendAt instanceof Date && Number.isFinite(+window.weekendAt)) : (
      !(window.from instanceof Date) || !(window.until instanceof Date) ||
      !(+window.until > +window.from) || +window.until - +window.from > 8 * DAY)) throw unavailable();
  const { tenantId, userId } = scope;
  const readAccess = async (tx: AccessReader) => {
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
    const teamWhere = {
      id: teamSeasonId, teamId, status: "ACTIVE", ...currentTeamSeasonWhere(),
      team: { tenantId, isActive: true },
      ...(!manager && { trainerTeamMembers: { some: currentTrainerAllocationWhere({
        tenantId, tenantKey, userId, teamId, teamSeasonId,
      }) } }),
    } as const;
    return { teamWhere, showPitch, showStaff, showSquad, timeZone: membership.tenant.timezone ?? "Europe/Zurich" };
  };
  const snapshot = await db.$transaction(async tx => {
    const { teamWhere, showPitch, showStaff, showSquad, timeZone } = await readAccess(tx);
    const activePerson = { tenantId, isActive: true };
    // Apply the participation reader's structural roster before either cap.
    // An RSVP describes a response, never medical clearance or attendance.
    const rosterPlayer = {
      ...activePerson, isPlayer: true,
      playerSquadMembers: { some: currentSeasonRosterPlayerSquadMemberWhere(teamSeasonId) },
    };
    const staffSelect = {
      trainerTeamMembers: showStaff ? {
        where: { status: "ACTIVE", person: activePerson }, select: { id: true }, take: 1,
      } : false,
      staffAssignments: showStaff ? {
        where: { role: "TRAINER", person: activePerson }, select: { id: true }, take: 1,
      } : false,
    } satisfies Prisma.TeamSeasonSelect;
    const pitchSelect = {
      pitchCode: showPitch,
      eventFacilityAllocations: {
        where: { tenantId, ...(!showPitch && { id: { in: [] } }), facilityResource: { tenantId, type: { in: ["FULL_PITCH","HALF_PITCH"] },
          status: "ACTIVE", facility: { tenantId, status: "ACTIVE" } } },
        select: { facilityResource: { select: { code: true } } }, take: 2,
      },
    } satisfies Prisma.EventSelect;
    const pitchState = (match: Prisma.EventGetPayload<{ select: typeof pitchSelect }>) => {
      const code = match.pitchCode?.trim();
      const fields = showPitch ? match.eventFacilityAllocations : [];
      // A text code alone does not prove a valid operational allocation.
      return !showPitch ? "UNKNOWN" : !fields.length && !code ? "MISSING"
        : fields.length === 1 && (!code || fields[0].facilityResource.code === code)
          ? "ALLOCATED" : "REVIEW";
    };
    const team = await tx.teamSeason.findFirst({
      where: teamWhere,
      select: {
        seasonId: true,
        ...staffSelect,
      },
    });
    if (!team) throw unavailable();

    const { from, until } = "weekendAt" in window ? homeWeekend(window.weekendAt, timeZone) : window;
    // A seasonless import can belong to a different team. Only accept the
    // exact linked team-season or the same explicit team + season pair.
    // One readiness audience. Neither team nor event management makes this
    // a draft-planning surface. Filter before pagination and evidence reads.
    const page = {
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
    } satisfies Prisma.EventFindManyArgs;
    const evidenceSelect = {
      id: true, updatedAt: true, startAt: true, ...pitchSelect,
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
    } satisfies Prisma.EventSelect;
    const squadCounts = (match: Prisma.EventGetPayload<{ select: typeof evidenceSelect }>) => {
      const selected = showSquad && match.matchSquads.length === 1 ? match.matchSquads[0].members : null;
      const responses = showSquad ? match.participationResponses : [];
      const roster = selected && selected.length <= MAX_PLAYERS && responses.length <= MAX_PLAYERS
        ? new Set(selected.map(person => person.personId)) : null;
      const confirmed = roster ? new Set(responses.filter(row => roster.has(row.personId)).map(row => row.personId)) : null;
      return roster && confirmed ? { selected: roster.size, confirmed: confirmed.size } : null;
    };
    const matches = await tx.event.findMany({
      ...page,
      select: { ...evidenceSelect, allDay: true, source: true },
    });
    const assigned = showStaff && (team.trainerTeamMembers.length > 0 || team.staffAssignments.length > 0);
    const board = {
      tenantId, teamSeasonId, timeZone,
      coverage: "HOME_TEAM_SEASON_ONLY" as const,
      truncated: matches.length > MAX_MATCHES,
      matches: matches.slice(0, MAX_MATCHES).map(match => {
        const known = !match.allDay && isKnownKickoffForMatch({ startAt: match.startAt, eventSource: match.source });
        const pitch = pitchState(match);
        return {
          eventId: match.id,
          scheduledDate: match.startAt.toISOString(),
          kickoff: known ? match.startAt.toISOString() : null,
          pitch,
          coaching: !showStaff ? "UNKNOWN" : assigned ? "ASSIGNED_UNCONFIRMED" : "MISSING",
          // Guest/release players require separate authority. Never interpret
          // this regular-player subset as the full match-day minimum.
          regularSquad: squadCounts(match),
          minimumSquad: "UNKNOWN", referee: "UNKNOWN", kit: "UNKNOWN", travel: "UNKNOWN",
        } as const;
      }),
    };
    const revisions = matches.map(({ id, updatedAt, startAt }) => ({ id, updatedAt, startAt }));
    return {
      board, assigned, staffSelect, evidenceSelect, pitchState, squadCounts,
      showPitch, showStaff, showSquad, seasonId: team.seasonId, page, revisions,
    };
  }, { isolationLevel: "RepeatableRead" });

  // Re-evaluate the actual audience outside the snapshot. A fresh request
  // can render the restricted view if a field grant disappeared mid-read.
  const current = await readAccess(db);
  if ((snapshot.showPitch && !current.showPitch) || (snapshot.showStaff && !current.showStaff) ||
      (snapshot.showSquad && !current.showSquad) || snapshot.board.timeZone !== current.timeZone) throw unavailable();
  const visible = await db.teamSeason.findFirst({
    where: { ...current.teamWhere, seasonId: snapshot.seasonId }, select: { id: true, ...snapshot.staffSelect },
  });
  if (!visible) throw unavailable();
  // An assignment or its active person can change without touching the fixture.
  if (snapshot.showStaff && snapshot.assigned !==
      (visible.trainerTeamMembers.length > 0 || visible.staffAssignments.length > 0)) throw unavailable();
  // Team access can survive a fixture withdrawal, move or reschedule. Check
  // the same ordered page, including the extra row behind the overflow hint.
  // Never combine fresh fixture identities with old assignments or deadlines.
  const latest = await db.event.findMany({
    ...snapshot.page, select: snapshot.evidenceSelect,
  });
  if (latest.length !== snapshot.revisions.length || latest.some((row, index) => {
    const before = snapshot.revisions[index];
    const match = snapshot.board.matches[index];
    if (match && snapshot.showPitch && match.pitch !== snapshot.pitchState(row)) return true;
    // Only compare visible totals. An unselected player's reply must not
    // cause a refresh or disclose a change in their participation.
    if (match && snapshot.showSquad) {
      const counts = snapshot.squadCounts(row);
      if (match.regularSquad?.selected !== counts?.selected ||
          match.regularSquad?.confirmed !== counts?.confirmed) return true;
    }
    return row.id !== before.id || +row.updatedAt !== +before.updatedAt || +row.startAt !== +before.startAt;
  })) throw unavailable();
  return snapshot.board;
}
