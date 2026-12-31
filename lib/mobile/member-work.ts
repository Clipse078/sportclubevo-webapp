import "server-only";
import type { Prisma, PrismaClient } from "@prisma/client";
import { ownAccountActiveMembershipWhere, ownAccountMembershipScope } from "@/lib/auth/active-tenant-membership";
import { scheduledMemberEventWhere } from "@/lib/events/member-event-visibility";
import { selfServiceParticipationRosterWhere } from "@/lib/participation/self-service-roster-scope";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";
import { currentTeamSeasonWhere } from "@/lib/teams/current-season";
import { trainingSeriesPublishedVisibilityWhere } from "@/lib/training/training-published-visibility";

type Member = Parameters<typeof ownAccountMembershipScope>[0];
type Scope = NonNullable<ReturnType<typeof ownAccountMembershipScope>>;
type Card = { id: string; title: string; label: string; version: string; actions: []; startAt?: string; endAt?: string; due?: string; allDay?: boolean; state?: "OPEN" };
const LIMIT = 100;
const scheduleSelect = {
  id: true, teamId: true, seasonId: true, displayName: true,
  team: { select: { name: true, teamSeasons: { where: currentTeamSeasonWhere(), select: { id: true }, take: 2 } } },
  orgUnits: { where: { isPrimary: true }, take: 2, select: { tenantId: true, orgUnit: { select: { tenantId: true, status: true, archivedAt: true } } } },
} as const;
type TeamScope = Prisma.TeamSeasonGetPayload<{select: typeof scheduleSelect}>;

function uniqueSchedule(team: TeamScope) {
  return team.team.teamSeasons.length === 1 && team.team.teamSeasons[0].id === team.id;
}
function validTrainerOrg(team: TeamScope, tenantId: string) {
  const [link] = team.orgUnits;
  return team.orgUnits.length === 1 && link.tenantId === tenantId &&
    link.orgUnit.tenantId === tenantId && link.orgUnit.status === "ACTIVE" && !link.orgUnit.archivedAt;
}
function nonEmpty(value: string | null | undefined, fallback: string) {
  return value?.trim() || fallback;
}

/**
 * Narrow native read projection. No child relationship is consulted: the existing
 * GuardianRelationship and consent records are not independently verified general
 * guardian authority. No organisation-scoped permission is widened to tenant-wide.
 * This first contract is read-only and deliberately excludes operational/private notes,
 * roster names, contact details, room assignments, health, files and task context.
 */
async function snapshot(tx: Prisma.TransactionClient, scope: Scope, now: Date) {
  const { tenantId, userId, membershipId } = scope;
  const member = await tx.tenantMembership.findFirst({
    where: ownAccountActiveMembershipWhere(scope),
    select: { id: true, tenant: { select: { key: true, timezone: true } } },
  });
  if (!member) return null;
  const rights = await readFreshRecordSources(tx, { tenantId, userId, tenantKey: member.tenant.key });
  if (!rights) return null;
  const can = (key: string) => rights.tenant.includes(key) && !rights.denied.has(key);
  const trainerAllowed = (can(PERMISSIONS.TEAMS_VIEW) || can(PERMISSIONS.TEAMS_MANAGE)) &&
    (can(PERMISSIONS.TRAININGS_VIEW) || can(PERMISSIONS.TRAININGS_MANAGE));
  const roster = await tx.playerSquadMember.findMany({
    where: { ...selfServiceParticipationRosterWhere(tenantId),
      person: { tenantId, isActive: true, isPlayer: true, userId } },
    select: { personId: true, teamSeason: { select: scheduleSelect } },
    orderBy: { teamSeasonId: "asc" }, take: LIMIT,
  });
  const staff = trainerAllowed ? await tx.trainerTeamMember.findMany({
    where: { status: "ACTIVE", person: { tenantId, userId, isActive: true },
      teamSeason: { status: "ACTIVE", ...currentTeamSeasonWhere(),
        team: { tenantId, isActive: true, tenant: { status: "ACTIVE", key: member.tenant.key } } } },
    select: { personId: true, teamSeason: { select: scheduleSelect } },
    orderBy: { teamSeasonId: "asc" }, take: LIMIT,
  }) : [];
  // A corrupt or ambiguous canonical person link cannot expand an account's scope.
  const personIds = new Set([...roster, ...staff].map(row => row.personId));
  if (personIds.size > 1) return null;
  const teams = new Map<string, { row: TeamScope; player: boolean; trainer: boolean }>();
  for (const { teamSeason: row } of roster) {
    if (uniqueSchedule(row)) teams.set(row.id, { row, player: true, trainer: false });
  }
  for (const { teamSeason: row } of staff) {
    if (!uniqueSchedule(row) || !validTrainerOrg(row, tenantId)) continue;
    const before = teams.get(row.id);
    teams.set(row.id, { row, player: before?.player ?? false, trainer: true });
  }
  const ids = [...teams.keys()];
  const until = new Date(now.getTime() + 45 * 86400000);
  const [training, events, tasks] = await Promise.all([
    ids.length ? tx.trainingSession.findMany({
      where: { tenantId, teamSeasonId: { in: ids }, status: "SCHEDULED",
        trainingSeries: { tenantId, teamSeasonId: { in: ids }, ...trainingSeriesPublishedVisibilityWhere() },
        OR: [{ overrideStartAt: null, startAt: { gte: now, lt: until } }, { overrideStartAt: { gte: now, lt: until } }] },
      select: { id: true, teamSeasonId: true, startAt: true, endAt: true, overrideStartAt: true, overrideEndAt: true,
        updatedAt: true, trainingSeries: { select: { teamSeasonId: true, title: true, updatedAt: true } } },
      orderBy: [{ startAt: "asc" }, { id: "asc" }], take: LIMIT,
    }) : [],
    ids.length ? tx.event.findMany({
      where: { tenantId, ...scheduledMemberEventWhere(), startAt: { gte: now, lt: until },
        OR: [...teams.values()].flatMap(({row}) => [
          { type: "MATCH" as const, teamId: row.teamId, seasonId: row.seasonId, OR: [{teamSeasonId: null}, {teamSeasonId: row.id}] },
          { type: "TOURNAMENT" as const, teamId: row.teamId, teamSeasonId: row.id },
        ]) },
      select: { id: true, teamId: true, seasonId: true, teamSeasonId: true, type: true,
        title: true, startAt: true, endAt: true, operationalEndAtOverride: true, allDay: true, updatedAt: true },
      orderBy: [{ startAt: "asc" }, { id: "asc" }], take: LIMIT,
    }) : [],
    can(PERMISSIONS.TASKS_VIEW) ? tx.task.findMany({
      where: { tenantId, status: { in: ["OPEN", "IN_PROGRESS"] },
        assignees: { some: { tenantId, userId } },
        visibilityScope: "ASSIGNEES_ONLY", orgUnitId: null, parentTaskId: null,
        contextType: null, contextId: null, primaryInitiativeId: null },
      select: { id: true, title: true, dueAt: true, updatedAt: true },
      orderBy: [{ dueAt: "asc" }, { id: "asc" }], take: 30,
    }) : [],
  ]);
  const cards: Card[] = [];
  const teamLabel = (team: NonNullable<ReturnType<typeof teams.get>>) =>
    team.trainer ? nonEmpty(team.row.displayName, team.row.team.name) + (team.player ? " · Spieler / Trainerteam" : " · Trainerteam") : "Ich · " + nonEmpty(team.row.displayName, team.row.team.name);
  for (const e of training) {
    const team = teams.get(e.teamSeasonId);
    if (!team || e.trainingSeries.teamSeasonId !== team.row.id) continue;
    const start = e.overrideStartAt ?? e.startAt, end = e.overrideEndAt ?? e.endAt;
    if (start < now || start >= until || end <= start) continue;
    cards.push({ id: team.trainer ? "coach:TRAINING:" + e.id : "reply:TRAINING:" + e.id + ":self", title: nonEmpty(e.trainingSeries.title, "Training"),
      label: teamLabel(team), startAt: start.toISOString(), endAt: end.toISOString(),
      version: e.updatedAt.toISOString() + "/" + e.trainingSeries.updatedAt.toISOString(), actions: [] });
  }
  for (const e of events) {
    const team = [...teams.values()].find(({row}) => e.teamId === row.teamId &&
      (e.type === "MATCH" ? e.seasonId === row.seasonId && (e.teamSeasonId === null || e.teamSeasonId === row.id)
        : e.type === "TOURNAMENT" && e.teamSeasonId === row.id));
    if (!team) continue;
    const end = e.operationalEndAtOverride ?? e.endAt;
    cards.push({ id: team.trainer ? "coach:" + e.type + ":" + e.id : "reply:" + e.type + ":" + e.id + ":self", title: nonEmpty(e.title, "Termin"),
      label: teamLabel(team), startAt: e.startAt.toISOString(), ...(end && end > e.startAt ? {endAt: end.toISOString()} : {}),
      allDay: e.allDay, version: e.updatedAt.toISOString(), actions: [] });
  }
  for (const t of tasks) cards.push({ id: "task:" + t.id, title: nonEmpty(t.title, "Aufgabe"), label: "Meine Aufgabe",
    ...(t.dueAt ? {due: t.dueAt.toISOString()} : {}), state: "OPEN", version: t.updatedAt.toISOString(), actions: [] });
  cards.sort((a,b) => a.id.localeCompare(b.id));
  return { contractVersion: 1, tenantId, userId, membership: membershipId, timezone: member.tenant.timezone,
    capabilities: { guardianSchedule: false, commands: false, readOnlyTasks: true }, items: cards };
}

/** Re-read with a new database snapshot before disclosing. If roles, membership,
 * assignment, published event or task selection changed during projection, deny
 * the stale result instead of trying to merge two different scopes. */
export async function readMemberWork(db: PrismaClient, user: Member | null | undefined) {
  if (!user?.id) return { status: 401 } as const;
  const scope = ownAccountMembershipScope(user);
  if (!scope) return { status: 403 } as const;
  const now = new Date();
  const read = () => db.$transaction(tx => snapshot(tx, scope, now), { isolationLevel: "RepeatableRead" });
  const initial = await read();
  if (!initial) return { status: 403 } as const;
  const live = await read();
  if (!live) return { status: 403 } as const;
  if (JSON.stringify(initial) !== JSON.stringify(live)) return { status: 409 } as const;
  return { status: 200, body: live } as const;
}
