"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { currentTeamSeasonWhere } from "@/lib/teams/current-season";
import { evaluatePlayerBirthYearEligibility, resolveTeamBirthYearEligibility } from "@/lib/teams/player-birth-year-eligibility";
import { CURRENT_ROSTER_PLAYER_STATUSES } from "@/lib/teams/player-squad-structural-filter";
import { addPlayerToTeamSeason, addTrainerToTeamSeason } from "@/lib/teams/roster-membership-service";
import { changeStaff } from "@/lib/teams/staff-service";
import { staffRoles, type StaffRole } from "@/lib/teams/staff";
import { liveRosterActor, rosterActor } from "./roster-access";
import type { PlanningPerson } from "./roster-planning";
import { rosterEffectiveDate } from "./roster-effective-date";
import { assignRosterPrimary, readRosterPrimaries, supportsRosterPrimary } from "@/lib/teams/roster-primary";

export type RosterRole = "player" | "trainer" | StaffRole;
export type RosterPlacement = "primary" | "additional";
type Scope = { tenantId: string; seasonId: string; teamSeasonId: string };
export type RosterPreview = {
  revision: string;
  effectiveOn: string;
  rows: (PlanningPerson & { otherTeams: string[]; primaryTeam?: { name: string }; conflict?: string })[];
};
type Selection = { role: RosterRole; ids: string[]; placement?: RosterPlacement };
type SaveResult = { ok: true; count: number } | { ok: false; message: string };

const maxBatch = 12;
const genericError = "Zuweisung nicht gespeichert. Kader und Berechtigungen neu prüfen.";
const id = (value: unknown): value is string => typeof value === "string" && /^[\w-]{1,120}$/.test(value);
const validScope = (scope: Scope) => Boolean(scope && id(scope.tenantId) && id(scope.seasonId) && id(scope.teamSeasonId));
const validRole = (role: unknown): role is RosterRole =>
  role === "player" || role === "trainer" || typeof role === "string" && Object.hasOwn(staffRoles, role);

function selection(role: unknown, ids: unknown, placement: unknown): Selection | null {
  if (!validRole(role) || !Array.isArray(ids) || ids.length < 1 || ids.length > maxBatch ||
    !ids.every(id) || new Set(ids).size !== ids.length) return null;
  if (placement === undefined) return { role, ids: [...ids].sort() };
  if (role !== "player" || placement !== "primary" && placement !== "additional") return null;
  return { role, ids: [...ids].sort(), placement };
}

function mutableTeam(db: Prisma.TransactionClient, scope: Scope) {
  return db.teamSeason.findFirst({
    where: {
      id: scope.teamSeasonId, seasonId: scope.seasonId, status: "ACTIVE",
      team: { tenantId: scope.tenantId, isActive: true, tenant: { status: "ACTIVE" as const } }, ...currentTeamSeasonWhere(),
    },
    select: { id: true, teamId: true, displayName: true, updatedAt: true, team: { select: { ageGroup: true } }, season: { select: { startDate: true } } },
  });
}

type Team = NonNullable<Awaited<ReturnType<typeof mutableTeam>>>;
function teamRevision(team: Team) {
  return [team.id, team.teamId, team.displayName, team.updatedAt, team.team.ageGroup, team.season.startDate.toISOString()];
}
async function stillCurrent(scope: Scope, team: Team) {
  const current = await mutableTeam(prisma, scope);
  return Boolean(current && JSON.stringify(teamRevision(current)) === JSON.stringify(teamRevision(team)));
}
const fields = { id: true, firstName: true, lastName: true, displayName: true, imageUrl: true, dateOfBirth: true } as const;

function project(person: { id: string; firstName: string; lastName: string; displayName: string | null; imageUrl: string | null }) {
  return { id: person.id, name: person.displayName?.trim() || person.firstName + " " + person.lastName, imageUrl: person.imageUrl };
}

function peopleScope(tenantId: string, role: RosterRole) {
  return { tenantId, isActive: true, ...(role === "player" ? { isPlayer: true } : role === "trainer" ? { isTrainer: true } : {}) };
}

function eligible(team: Team, birthDate: Date | null) {
  return evaluatePlayerBirthYearEligibility({
    categoryCode: team.team.ageGroup, seasonStartDate: team.season.startDate, birthDate,
  }).ok;
}

async function inspect(db: Prisma.TransactionClient, scope: Scope, team: Team, picked: Selection, actor: string) {
  const { role, ids, placement } = picked;
  if (placement && !await supportsRosterPrimary(db)) return null;
  const people = await db.person.findMany({
    where: { ...peopleScope(scope.tenantId, role), id: { in: ids } }, select: fields,
  });
  if (people.length !== ids.length) return null;

  const teamSeason = { seasonId: scope.seasonId, status: "ACTIVE" as const, team: { tenantId: scope.tenantId, isActive: true, tenant: { status: "ACTIVE" as const } } };
  const match = { personId: { in: ids }, teamSeason, person: peopleScope(scope.tenantId, role) };
  const shape = { id: true, personId: true, teamSeasonId: true, updatedAt: true, teamSeason: { select: { displayName: true } } } as const;
  const memberships = role === "player"
    ? await db.playerSquadMember.findMany({ where: { ...match, status: { in: [...CURRENT_ROSTER_PLAYER_STATUSES] } }, select: shape })
    : role === "trainer" ? await db.trainerTeamMember.findMany({ where: { ...match, status: "ACTIVE" }, select: shape })
    : await db.teamStaffAssignment.findMany({ where: { ...match, role }, select: shape });
  const primaries = placement ? await readRosterPrimaries(db, scope, ids) : [];
  const byPerson = new Map(primaries.map(primary => [primary.personId, primary]));
  const rows = people.map(person => {
    const assignments = memberships.filter(row => row.personId === person.id);
    const primaryTeam = byPerson.get(person.id);
    const conflict = assignments.some(row => row.teamSeasonId === team.id) ? "Bereits in diesem Team"
      : role === "player" && !eligible(team, person.dateOfBirth) ? "Jahrgang für dieses Team prüfen"
      : placement === "additional" && !primaryTeam?.available ? "Zuerst ein aktives Hauptteam festlegen" : undefined;
    return {
      ...project(person),
      otherTeams: assignments.filter(row => row.teamSeasonId !== team.id).map(row => row.teamSeason.displayName)
        .sort((a, b) => a.localeCompare(b, "de-CH")),
      ...(primaryTeam ? { primaryTeam } : {}),
      conflict,
    };
  }).sort((a, b) => a.name.localeCompare(b.name, "de-CH") || a.id.localeCompare(b.id));
  const effectiveOn = rosterEffectiveDate();
  const revision = createHash("sha256").update(JSON.stringify([
    scope.tenantId, scope.seasonId, actor, teamRevision(team), role, ids, placement, effectiveOn,
    // Bind the previewed identity and eligibility context; only the digest is
    // returned, never the private birth date or contact fields.
    people.map(p => [p.id, p.firstName, p.lastName, p.displayName, p.dateOfBirth?.toISOString() ?? null]).sort(),
    memberships.map(row => [row.id, row.teamSeasonId, row.teamSeason.displayName, row.updatedAt.toISOString()]).sort(),
    primaries.map(row => [row.personId, row.teamSeasonId, row.name, row.available]).sort(),
  ])).digest("hex");
  return { revision, effectiveOn, rows };
}

export async function searchRosterPeople(scope: Scope, role: RosterRole, query: string) {
  if (!validScope(scope) || !validRole(role) || typeof query !== "string" || query.trim().length < 2 || query.length > 80 || /[%_\\\u0000-\u001f]/.test(query)) return [];
  const actor = await rosterActor(scope.tenantId, true);
  if (!actor) return [];
  const team = await mutableTeam(prisma, scope);
  if (!team) return [];
  const eligibility = role === "player" ? resolveTeamBirthYearEligibility({
    categoryCode: team.team.ageGroup, seasonStartDate: team.season.startDate,
  }) : null;
  if (eligibility?.mode === "CONFIG_INCOMPLETE") return [];
  const birthDates: Prisma.PersonWhereInput[] = eligibility?.mode === "JUNIOR_BIRTH_YEAR" ? [{
    OR: eligibility.allowedBirthYears.map(year => ({
      dateOfBirth: { gte: new Date(Date.UTC(year, 0, 1)), lt: new Date(Date.UTC(year + 1, 0, 1)) },
    })),
  }] : [];
  const roster = role === "player"
    ? { playerSquadMembers: { none: { teamSeasonId: team.id, status: { in: [...CURRENT_ROSTER_PLAYER_STATUSES] } } } }
    : role === "trainer" ? { trainerTeamMembers: { none: { teamSeasonId: team.id, status: "ACTIVE" as const } } }
    : { staffAssignments: { none: { teamSeasonId: team.id, role } } };
  const people = await prisma.person.findMany({
    where: {
      ...peopleScope(scope.tenantId, role), ...roster,
      AND: [...birthDates, ...query.trim().split(/\s+/).map<Prisma.PersonWhereInput>(term => ({ OR: [
        { firstName: { contains: term, mode: "insensitive" } },
        { lastName: { contains: term, mode: "insensitive" } },
        { displayName: { contains: term, mode: "insensitive" } },
      ] }))],
    },
    select: fields,
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }, { id: "asc" }],
    take: 12,
  });
  if (!await stillCurrent(scope, team) || await rosterActor(scope.tenantId, true) !== actor) return [];
  return people.filter(person => role !== "player" || eligible(team, person.dateOfBirth)).map(project);
}

export async function previewRosterAssignment(scope: Scope, role: RosterRole, ids: string[], placement?: RosterPlacement): Promise<RosterPreview | null> {
  const picked = selection(role, ids, placement);
  if (!validScope(scope) || !picked) return null;
  const actor = await rosterActor(scope.tenantId, true);
  if (!actor) return null;
  const team = await mutableTeam(prisma, scope);
  if (!team) return null;
  const preview = await inspect(prisma, scope, team, picked, actor);
  if (!preview || !await stillCurrent(scope, team) || await rosterActor(scope.tenantId, true) !== actor) return null;
  return { ...preview, rows: preview.rows.map(({ primaryTeam, ...row }) => ({
    ...row, ...(primaryTeam ? { primaryTeam: { name: primaryTeam.name } } : {}),
  })) };
}

async function addToRoster(tx: Prisma.TransactionClient, input: {
  tenantId: string; teamId: string; teamSeasonId: string; personId: string; isWebsiteVisible: false;
}, actor: string, role: RosterRole) {
  if (role === "player") {
    const result = await addPlayerToTeamSeason(input, tx);
    return result.ok && result.outcome !== "ALREADY_ACTIVE"
      ? { entityType: "PlayerSquadMember", entityId: result.squadMember.id, outcome: result.outcome } : null;
  }
  if (role === "trainer") {
    const result = await addTrainerToTeamSeason(input, tx);
    return result.ok && result.outcome !== "ALREADY_ACTIVE"
      ? { entityType: "TrainerTeamMember", entityId: result.trainerMember.id, outcome: result.outcome } : null;
  }
  const { tenantId, teamId, teamSeasonId, personId } = input;
  const status = await changeStaff({ tenantId, teamId, teamSeasonId }, actor, {
    action: "create", personId, role, readDocuments: false, recordAttendance: false,
  }, tx);
  if (status !== 200) return null;
  const row = await tx.teamStaffAssignment.findUnique({
    where: { teamSeasonId_personId_role: { teamSeasonId, personId, role } },
    select: { id: true },
  });
  return row ? { entityType: "TeamStaffAssignment", entityId: row.id, outcome: "CREATED" } : null;
}

export async function saveRosterAssignment(
  scope: Scope, role: RosterRole, ids: string[], revision: string, confirmed: boolean, placement?: RosterPlacement,
): Promise<SaveResult> {
  const picked = selection(role, ids, placement);
  if (!validScope(scope) || !picked || confirmed !== true || typeof revision !== "string" || !/^[a-f0-9]{64}$/.test(revision)) {
    return { ok: false, message: genericError };
  }
  const actor = await rosterActor(scope.tenantId, true);
  if (!actor) return { ok: false, message: genericError };
  try {
    const result = await prisma.$transaction(async tx => {
      const team = await mutableTeam(tx, scope);
      if (!team) return null;
      const preview = await inspect(tx, scope, team, picked, actor);
      if (!preview || preview.revision !== revision || preview.rows.some(row => row.conflict)) return null;
      if (await liveRosterActor(tx, scope.tenantId, actor, true) !== actor) return null;

      const otherTeams = new Set<string>();
      for (const { id: personId, primaryTeam } of preview.rows) {
        const result = await addToRoster(tx, {
          tenantId: scope.tenantId, teamId: team.teamId, teamSeasonId: team.id, personId, isWebsiteVisible: false,
        }, actor, picked.role);
        if (!result) throw new Error(genericError);
        if (picked.placement === "primary") {
          await assignRosterPrimary(tx, { ...scope, personId });
          if (primaryTeam) otherTeams.add(primaryTeam.teamId);
        }
        await tx.auditLog.create({
          data: {
            tenantId: scope.tenantId, actorUserId: actor, moduleKey: "teams",
            action: result.outcome === "REACTIVATED" ? "UPDATE" : "CREATE",
            entityType: result.entityType, entityId: result.entityId,
            metadataJson: {
              seasonId: scope.seasonId, teamSeasonId: team.id, personId, source: "organisation",
              ...(picked.placement ? { placement: picked.placement, previousPrimary: primaryTeam?.teamSeasonId ?? null } : {}),
            },
          },
        });
      }
      return { teamId: team.teamId, count: picked.ids.length, otherTeams: [...otherTeams] };
    }, { isolationLevel: "Serializable" });
    if (!result) return { ok: false, message: "Kaderstand geändert. Bitte eine neue Vorschau öffnen." };
    revalidatePath("/dashboard/org-units");
    revalidatePath("/dashboard/teams/" + result.teamId, "layout");
    for (const teamId of result.otherTeams) revalidatePath("/dashboard/teams/" + teamId, "layout");
    return { ok: true, count: result.count };
  } catch {
    return { ok: false, message: genericError };
  }
}
