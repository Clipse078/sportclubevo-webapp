import { prisma } from "@/lib/db/prisma";
import { isOwnAccountMembershipActive, ownAccountActiveMembershipWhere, type OwnAccountMembershipScope } from "@/lib/auth/active-tenant-membership";
import { currentTeamSeasonWhere } from "@/lib/teams/current-season";
import { selfServiceParticipationRosterWhere } from "@/lib/participation/self-service-roster-scope";
import { scheduledMemberEventWhere } from "@/lib/events/member-event-visibility";
import { trainingSeriesPublishedVisibilityWhere } from "@/lib/training/training-published-visibility";
import { createEffectivePermissionResolver } from "@/lib/permissions/services/effective-permission-resolver";
import { PERMISSIONS } from "@/lib/permissions/permissions";

const TEAM_CAP = 100;
const EVENT_CAP = 100;
const teamSelect = { id: true, teamId: true, seasonId: true, displayName: true, team: { select: { name: true } } } as const;
type TeamIdentity = { id: string; teamId: string; seasonId: string; displayName: string | null; team: { name: string } };

async function loadExactOwnTeams(scope: OwnAccountMembershipScope) {
  const { tenantId, userId } = scope;
  // An organisation membership or platform role is not a personal trainer allocation.
  const permissions = await createEffectivePermissionResolver(prisma).getEffectivePermissions({ tenantId, userId });
  const isTrainer = permissions.tenant.includes(PERMISSIONS.TRAININGS_MANAGE);
  const [players, trainers] = await Promise.all([
    prisma.playerSquadMember.findMany({
      where: { ...selfServiceParticipationRosterWhere(tenantId), person: { tenantId, userId, isActive: true, isPlayer: true } },
      select: { teamSeason: { select: teamSelect } }, take: TEAM_CAP + 1,
    }),
    isTrainer ? prisma.trainerTeamMember.findMany({
      where: {
        status: "ACTIVE",
        person: { tenantId, userId, isActive: true, user: { isActive: true, tenantMemberships: { some: { id: scope.membershipId, tenantId, isActive: true } } } },
        teamSeason: { status: "ACTIVE", ...currentTeamSeasonWhere(), team: { tenantId, isActive: true, tenant: { status: "ACTIVE" } } },
      },
      select: { teamSeason: { select: teamSelect } }, take: TEAM_CAP + 1,
    }) : [],
  ]);
  if (players.length > TEAM_CAP || trainers.length > TEAM_CAP) throw new Error("Scope limit exceeded");
  return new Map<string, TeamIdentity>([...players, ...trainers].map(({ teamSeason }) => [teamSeason.id, teamSeason]));
}

function sameTeam(initial: TeamIdentity, current: TeamIdentity | undefined) {
  return current?.teamId === initial.teamId && current.seasonId === initial.seasonId;
}

/**
 * Native schedule foundation: the actor's own published team programme only.
 * No proxy child data (verified general guardian authority remains a separate
 * gate), organisation-wide access inference, task disclosures or commands.
 * Do not enable the route until the remaining native work contract is accepted.
 */
export async function readNativeMemberSchedule(scope: OwnAccountMembershipScope, now = new Date()) {
  if (!(await isOwnAccountMembershipActive(prisma, scope))) return null;
  const { tenantId, userId, membershipId } = scope;
  const teams = await loadExactOwnTeams(scope);
  const until = new Date(now.getTime() + 45 * 86400000);
  const teamRows = [...teams.values()];
  const trainingWhere = {
    tenantId, status: "SCHEDULED" as const,
    OR: teamRows.map(t => ({ teamSeasonId: t.id, trainingSeries: { tenantId, teamSeasonId: t.id, ...trainingSeriesPublishedVisibilityWhere() } })),
  };
  const trainingSelect = {
    id: true, teamSeasonId: true, startAt: true, endAt: true, overrideStartAt: true, overrideEndAt: true, updatedAt: true,
    trainingSeries: { select: { title: true } },
  } as const;
  const eventWhere = {
    tenantId, ...scheduledMemberEventWhere(), startAt: { gte: now, lt: until },
    OR: teamRows.flatMap(t => [
      { type: "MATCH" as const, teamId: t.teamId, seasonId: t.seasonId, OR: [{ teamSeasonId: t.id }, { teamSeasonId: null }] },
      { type: "TOURNAMENT" as const, teamId: t.teamId, teamSeasonId: t.id },
    ]),
  };
  const eventSelect = { id: true, type: true, teamId: true, teamSeasonId: true, seasonId: true, title: true, startAt: true, endAt: true, allDay: true, updatedAt: true } as const;
  const [training, moved, matches] = await Promise.all([
    teams.size ? prisma.trainingSession.findMany({
      where: { ...trainingWhere, overrideStartAt: null, startAt: { gte: now, lt: until } },
      select: trainingSelect, orderBy: [{ startAt: "asc" }, { id: "asc" }], take: EVENT_CAP,
    }) : [],
    teams.size ? prisma.trainingSession.findMany({
      where: { ...trainingWhere, overrideStartAt: { gte: now, lt: until } },
      select: trainingSelect, orderBy: [{ overrideStartAt: "asc" }, { id: "asc" }], take: EVENT_CAP,
    }) : [],
    teams.size ? prisma.event.findMany({
      where: eventWhere, select: eventSelect,
      orderBy: [{ startAt: "asc" }, { id: "asc" }], take: EVENT_CAP,
    }) : [],
  ]);
  // Re-read only initially projected IDs under the live publication predicates.
  // Return current titles/timing, never a row cached before withdrawal.
  const trainingIds = [...new Set([...training, ...moved].map(row => row.id))];
  const eventIds = matches.map(row => row.id);
  const [liveTraining, liveMatches] = await Promise.all([
    trainingIds.length ? prisma.trainingSession.findMany({
      where: { ...trainingWhere, id: { in: trainingIds }, AND: [{ OR: [
        { overrideStartAt: null, startAt: { gte: now, lt: until } },
        { overrideStartAt: { gte: now, lt: until } },
      ] }] },
      select: trainingSelect,
    }) : [],
    eventIds.length ? prisma.event.findMany({ where: { ...eventWhere, id: { in: eventIds } }, select: eventSelect }) : [],
  ]);
  // Re-evaluate authoritative role and current allocation, not request-cached
  // permissions or session role labels, after the live resource checks.
  const current = await loadExactOwnTeams(scope);
  const allowed = teamRows.filter(team => sameTeam(team, current.get(team.id)));
  const allowedById = new Map(allowed.map(team => [team.id, team]));
  const member = await prisma.tenantMembership.findFirst({
    where: ownAccountActiveMembershipWhere(scope),
    select: { id: true, tenant: { select: { timezone: true } } },
  });
  if (member?.id !== membershipId) return null;
  const label = (team: TeamIdentity) => current.get(team.id)?.displayName || current.get(team.id)?.team.name || team.team.name;
  const items = [
    ...liveTraining.flatMap(row => {
      const team = row.teamSeasonId && allowedById.get(row.teamSeasonId);
      if (!team || !row.trainingSeries.title.trim() || !label(team).trim()) return [];
      return [{
        id: "reply:training:" + row.id, title: row.trainingSeries.title, label: label(team),
        startAt: (row.overrideStartAt ?? row.startAt).toISOString(), endAt: (row.overrideEndAt ?? row.endAt).toISOString(),
        version: row.updatedAt.toISOString(), actions: [] as string[],
      }];
    }),
    ...liveMatches.flatMap(row => {
      const team = allowed.find(t => t.teamId === row.teamId && (row.type === "TOURNAMENT"
        ? t.id === row.teamSeasonId : t.seasonId === row.seasonId && (row.teamSeasonId === null || t.id === row.teamSeasonId)));
      if (!team || !row.title.trim() || !label(team).trim()) return [];
      return [{
        id: "reply:event:" + row.id, title: row.title, label: label(team),
        startAt: row.startAt.toISOString(), endAt: row.endAt?.toISOString(), allDay: row.allDay,
        version: row.updatedAt.toISOString(), actions: [] as string[],
      }];
    }),
  ].sort((a, b) => a.startAt.localeCompare(b.startAt) || a.id.localeCompare(b.id)).slice(0, EVENT_CAP);
  return { contractVersion: 1, tenantId, userId, membership: membershipId, timezone: member.tenant.timezone, items };
}
