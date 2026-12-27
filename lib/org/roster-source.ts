import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { evaluatePlayerBirthYearEligibility } from "@/lib/teams/player-birth-year-eligibility";
import { CURRENT_ROSTER_PLAYER_STATUSES } from "@/lib/teams/player-squad-structural-filter";
import { staffRoles } from "@/lib/teams/staff";
import { reviewerLabels } from "../reviewer-labels";
import { rosterActor } from "./roster-access";
import { readRosterPrimaries, supportsRosterPrimary } from "@/lib/teams/roster-primary";
import {
  planningSeasons, type PlanningPerson, type PlanningRow, type PlanningTeam,
} from "./roster-planning";

const personFields = { id: true, firstName: true, lastName: true, displayName: true, imageUrl: true } as const;
type Name = { id: string; firstName: string; lastName: string; displayName: string | null };

function personName(person: Name) {
  return person.displayName?.trim() || [person.firstName, person.lastName].filter(Boolean).join(" ");
}

function liveTeam(tenantId: string) {
  return { status: "ACTIVE" as const, team: { tenantId, isActive: true, tenant: { status: "ACTIVE" as const } } };
}

const teamLimit = 150;
const rosterLimit = 4000;

export async function loadRosterPlan(tenantId: string, from?: string, to?: string) {
  const actor = await rosterActor(tenantId);
  if (!actor) return null;
  const plan = await readRosterPlan(prisma, tenantId, from, to);
  // Older environments deliberately do not infer a primary team. Resolve
  // only marks that match this exact tenant's visible seasonal memberships.
  if (!plan.tooLarge && plan.current && plan.rows.length && await supportsRosterPrimary(prisma)) {
    const [current, upcoming] = await Promise.all([
      readRosterPrimaries(prisma, { tenantId, seasonId: plan.current.id }, plan.rows.filter(row => row.current.length).map(row => row.id)),
      plan.upcoming ? readRosterPrimaries(prisma, { tenantId, seasonId: plan.upcoming.id }, plan.rows.filter(row => row.upcoming.length).map(row => row.id)) : [],
    ]);
    const marks = (entries: typeof current) => {
      const result = new Map<string, string | null>();
      for (const mark of entries) {
        result.set(mark.personId, result.has(mark.personId) || !mark.available ? null : mark.teamSeasonId);
      }
      return result;
    };
    const currentMarks = marks(current);
    const upcomingMarks = marks(upcoming);
    for (const row of plan.rows) {
      const currentMark = currentMarks.get(row.id);
      const upcomingMark = upcomingMarks.get(row.id);
      row.currentPrimary = currentMark && row.current.includes(currentMark) ? currentMark : null;
      row.upcomingPrimary = upcomingMark && row.upcoming.includes(upcomingMark) ? upcomingMark : null;
    }
  }
  return (await rosterActor(tenantId)) === actor ? plan : null;
}

export async function readRosterPlan(
  db: Prisma.TransactionClient, tenantId: string, from?: string, to?: string, personIds?: string[],
) {
  const teamScope = liveTeam(tenantId);
  const seasonRows = await db.season.findMany({
    where: { teamSeasons: { some: teamScope } },
    select: { id: true, name: true, startDate: true, endDate: true, isActive: true },
    orderBy: [{ isActive: "desc" }, { startDate: "desc" }, { id: "asc" }],
  });
  const seasons = seasonRows.map(season => ({
    id: season.id, name: season.name, start: Number(season.startDate), end: Number(season.endDate),
    active: season.isActive,
  }));
  const selection = planningSeasons(seasons, from, to);
  const { current, upcoming } = selection;
  const base = { ...selection, seasons };
  if (!current) return { ...base, tooLarge: false as const, rows: [], currentTeams: [], upcomingTeams: [] };

  const seasonIds = upcoming ? [current.id, upcoming.id] : [current.id];
  const teams = await db.teamSeason.findMany({
    where: { ...teamScope, seasonId: { in: seasonIds } },
    select: { id: true, teamId: true, seasonId: true, displayName: true, team: { select: { ageGroup: true } } },
    orderBy: [{ displayName: "asc" }, { id: "asc" }],
    take: teamLimit + 1,
  });
  if (teams.length > teamLimit) return { ...base, tooLarge: true as const };
  const names = new Map<string, string>();
  for (const seasonId of seasonIds) {
    for (const { id, name } of reviewerLabels(teams.filter(team => team.seasonId === seasonId)
      .map(team => ({ id: team.id, name: team.displayName })), "Team")) names.set(id, name);
  }
  const teamList = (seasonId?: string): PlanningTeam[] => teams.filter(team => team.seasonId === seasonId)
    .map(team => ({ id: team.id, teamId: team.teamId, name: names.get(team.id) ?? team.displayName, ageGroup: team.team.ageGroup }));
  const currentTeams = teamList(current.id);
  const upcomingTeams = teamList(upcoming?.id);
  const memberships = personIds?.length === 0 ? [] : await db.playerSquadMember.findMany({
    where: {
      teamSeasonId: { in: teams.map(team => team.id) },
      teamSeason: { ...teamScope, seasonId: { in: seasonIds } },
      status: { in: [...CURRENT_ROSTER_PLAYER_STATUSES] },
      person: { tenantId, isActive: true, ...(personIds ? { id: { in: personIds } } : {}) },
    },
    select: { teamSeasonId: true, person: { select: { ...personFields, isPlayer: true, dateOfBirth: true } } },
    take: rosterLimit + 1,
  });
  if (memberships.length > rosterLimit) return { ...base, tooLarge: true as const };

  const marker = new Set(currentTeams.map(team => team.id));
  const groups = Array.from(new Set(upcomingTeams.map(team => team.ageGroup ?? "")));
  const byPerson = new Map<string, PlanningRow>();
  for (const { person, teamSeasonId } of memberships) {
    let row = byPerson.get(person.id);
    if (!row) {
      const blockedGroups = upcoming ? groups.filter(categoryCode => !person.isPlayer ||
        !evaluatePlayerBirthYearEligibility({
          categoryCode, seasonStartDate: new Date(upcoming.start), birthDate: person.dateOfBirth,
        }).ok) : [];
      row = { id: person.id, name: personName(person), imageUrl: person.imageUrl, current: [], upcoming: [], blockedGroups };
      byPerson.set(person.id, row);
    }
    (marker.has(teamSeasonId) ? row.current : row.upcoming).push(teamSeasonId);
  }
  const rows = Array.from(byPerson.values()).sort((a, b) => a.name.localeCompare(b.name, "de-CH") || a.id.localeCompare(b.id));
  return { ...base, tooLarge: false as const, rows, currentTeams, upcomingTeams };
}

export type TeamRosterPerson = PlanningPerson & {
  roles: string[];
  placement?: "primary" | "additional";
};

export async function loadOrganisationTeamRoster(tenantId: string, seasonId: string, teamSeasonId: string) {
  const actor = await rosterActor(tenantId);
  if (!actor) return null;
  const person = { tenantId, isActive: true };
  const row = await prisma.teamSeason.findFirst({
    where: { ...liveTeam(tenantId), id: teamSeasonId, seasonId },
    select: {
      id: true, teamId: true, displayName: true,
      season: { select: { name: true, startDate: true, endDate: true, isActive: true } },
      playerSquadMembers: {
        where: { status: { in: [...CURRENT_ROSTER_PLAYER_STATUSES] }, person },
        select: { person: { select: personFields } },
      },
      trainerTeamMembers: {
        where: { status: "ACTIVE", person },
        select: { roleLabel: true, person: { select: personFields } },
      },
      staffAssignments: {
        where: { person },
        select: { role: true, readDocuments: true, recordAttendance: true, person: { select: personFields } },
      },
    },
  });
  if (!row) return null;

  const [editor, primaryAvailable] = await Promise.all([rosterActor(tenantId, true), supportsRosterPrimary(prisma)]);
  const mayEdit = editor === actor && row.season.isActive;
  const players = row.playerSquadMembers.map(member => member.person.id);
  const [destinations, primaries] = await Promise.all([
    mayEdit && players.length ? prisma.teamSeason.findMany({
      where: { ...liveTeam(tenantId), seasonId, id: { not: row.id }, season: { isActive: true } },
      select: { id: true, displayName: true },
      orderBy: [{ displayName: "asc" }, { id: "asc" }],
    }) : [],
    primaryAvailable ? readRosterPrimaries(prisma, { tenantId, seasonId }, players) : [],
  ]);
  // The active team or season can change while destination and primary
  // information is being resolved. Recheck the row and editor authority before
  // returning any mutation affordances; historic roster reads remain read-only.
  const [live, reader, writer] = await Promise.all([
    prisma.teamSeason.findFirst({ where: { ...liveTeam(tenantId), id: row.id, seasonId },
      select: { id: true, season: { select: { isActive: true } } } }),
    rosterActor(tenantId), mayEdit ? rosterActor(tenantId, true) : null,
  ]);
  if (!live || reader !== actor) return null;
  const canAdd = mayEdit && writer === actor && live.season.isActive;
  const people = new Map<string, TeamRosterPerson>();
  function add(person: Name & { imageUrl: string | null }, role: string) {
    const entry = people.get(person.id) ?? {
      id: person.id, name: personName(person), imageUrl: person.imageUrl, roles: [],
    };
    if (!entry.roles.includes(role)) entry.roles.push(role);
    people.set(person.id, entry);
  }
  for (const record of row.playerSquadMembers) add(record.person, "Spieler/in");
  for (const record of row.trainerTeamMembers) add(record.person, record.roleLabel ? "Trainerteam · " + record.roleLabel : "Trainer/in");
  for (const record of row.staffAssignments) add(record.person, "Staff · " + staffRoles[record.role]);
  for (const primary of primaries) {
    const entry = people.get(primary.personId);
    if (entry && primary.available) entry.placement = primary.teamSeasonId === row.id ? "primary" : "additional";
  }
  return { id: row.id, teamId: row.teamId, name: row.displayName, seasonName: row.season.name,
    start: Number(row.season.startDate), end: Number(row.season.endDate),
    people: Array.from(people.values()).sort((a, b) => a.name.localeCompare(b.name, "de-CH")),
    destinations: canAdd ? destinations : [], players, primaryAvailable,
    trainers: row.trainerTeamMembers.map(member => member.person.id),
    editableStaff: canAdd ? row.staffAssignments
      .filter(record => !record.readDocuments && !record.recordAttendance)
      .map(record => ({ personId: record.person.id, role: record.role })) : [],
    canAdd,
  };
}
