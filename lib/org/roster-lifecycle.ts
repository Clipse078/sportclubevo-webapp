"use server";

import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db/prisma";
import { currentTeamSeasonWhere } from "@/lib/teams/current-season";
import { evaluatePlayerBirthYearEligibility } from "@/lib/teams/player-birth-year-eligibility";
import { CURRENT_ROSTER_PLAYER_STATUSES } from "@/lib/teams/player-squad-structural-filter";
import { changeSquad } from "@/lib/teams/squad-change";
import { assignRosterPrimary, readRosterPrimaries, supportsRosterPrimary } from "@/lib/teams/roster-primary";
import { changeStaff } from "@/lib/teams/staff-service";
import { staffRoles, type StaffRole } from "@/lib/teams/staff";
import { liveRosterActor, rosterActor } from "./roster-access";
import { rosterEffectiveDate } from "./roster-effective-date";

type Scope = { tenantId: string; seasonId: string; teamSeasonId: string };
export type RosterChange =
  | { kind: "end"; role: "player" | "trainer"; personId: string }
  | { kind: "end"; role: "staff"; staffRole: StaffRole; personId: string }
  | { kind: "primary"; role: "player"; personId: string }
  | { kind: "transfer"; role: "player"; personId: string; targetId: string };

export type RosterChangePreview = {
  revision: string;
  effectiveOn: string;
  sourceName: string;
  targetName?: string;
  primaryName?: string;
  sourceIsPrimary?: boolean;
  otherTeams: string[];
  conflict?: string;
};

const validId = (value: unknown): value is string => typeof value === "string" && /^[\w-]{1,120}$/.test(value);

function validScope(scope: Scope) {
  return scope && validId(scope.tenantId) && validId(scope.seasonId) && validId(scope.teamSeasonId);
}

function validChange(change: RosterChange): boolean {
  if (!change || !validId(change.personId)) return false;
  if (change.role === "staff") return change.kind === "end" && Object.hasOwn(staffRoles, change.staffRole);
  if (change.kind === "primary") return change.role === "player";
  return change.kind === "end" ? change.role === "player" || change.role === "trainer"
    : change.kind === "transfer" && change.role === "player" && validId(change.targetId);
}

function teamScope(scope: Scope) {
  return {
    seasonId: scope.seasonId,
    status: "ACTIVE" as const,
    team: { tenantId: scope.tenantId, isActive: true, tenant: { status: "ACTIVE" as const } },
    ...currentTeamSeasonWhere(),
  };
}

function sourceScope(scope: Scope, change: RosterChange) {
  return {
    teamSeasonId: scope.teamSeasonId, personId: change.personId, teamSeason: teamScope(scope),
    person: { tenantId: scope.tenantId, isActive: true },
  };
}

async function inspect(db: Prisma.TransactionClient, scope: Scope, change: RosterChange, actor: string) {
  const where = sourceScope(scope, change);
  const effectiveOn = rosterEffectiveDate();
  if (change.role === "staff") {
    const source = await db.teamStaffAssignment.findFirst({
      where: { ...where, role: change.staffRole },
      select: {
        id: true, revision: true, readDocuments: true, recordAttendance: true,
        teamSeason: { select: { displayName: true, teamId: true } },
      },
    });
    if (!source) return null;
    const conflict = source.readDocuments || source.recordAttendance
      ? "Diese Staff-Zuweisung hat Zugriffsrechte. Bitte im Trainerteam verwalten." : undefined;
    const revision = createHash("sha256").update(JSON.stringify([
      scope.tenantId, scope.seasonId, scope.teamSeasonId, actor, change.personId, change.staffRole,
      source.id, source.revision, source.teamSeason.teamId, source.teamSeason.displayName, conflict, effectiveOn,
    ])).digest("hex");
    return { kind: "staff" as const, source, staffRole: change.staffRole, conflict, revision, effectiveOn, otherTeams: [], target: undefined };
  }
  const select = {
    id: true, status: true, updatedAt: true,
    person: { select: { isPlayer: true, dateOfBirth: true } },
    teamSeason: { select: { displayName: true, teamId: true } },
  } as const;
  const source = change.role === "player"
    ? await db.playerSquadMember.findFirst({ where: { ...where, status: { in: [...CURRENT_ROSTER_PLAYER_STATUSES] } }, select })
    : await db.trainerTeamMember.findFirst({ where: { ...where, status: "ACTIVE" }, select });
  if (!source) return null;
  const primaryAvailable = change.role === "player" && await supportsRosterPrimary(db);
  if (change.kind === "primary" && (!primaryAvailable || !source.person.isPlayer)) return null;
  const [primary] = primaryAvailable ? await readRosterPrimaries(db, scope, [change.personId]) : [];

  let target;
  let conflict = change.kind === "primary" && primary?.teamSeasonId === scope.teamSeasonId
    ? "Dieses Team ist bereits als Hauptteam festgelegt." : undefined;
  let otherTeams: string[] = [];
  let otherRevisions: unknown[] = [];
  if (change.kind === "transfer") {
    if (change.targetId === scope.teamSeasonId || !source.person.isPlayer) return null;
    target = await db.teamSeason.findFirst({
      where: { ...teamScope(scope), id: change.targetId, teamId: { not: source.teamSeason.teamId } },
      select: {
        id: true, teamId: true, displayName: true, updatedAt: true,
        team: { select: { ageGroup: true } }, season: { select: { startDate: true } },
        playerSquadMembers: {
          where: { personId: change.personId, person: { tenantId: scope.tenantId } },
          select: { id: true },
        },
      },
    });
    if (!target) return null;
    if (target.playerSquadMembers.length) conflict = "Für diese Person besteht bereits ein Eintrag im Zielkader.";
    else if (!evaluatePlayerBirthYearEligibility({
      categoryCode: target.team.ageGroup, seasonStartDate: target.season.startDate, birthDate: source.person.dateOfBirth,
    }).ok) conflict = "Jahrgang für das Zielteam prüfen.";

    const other = await db.playerSquadMember.findMany({
      where: {
        personId: change.personId, person: { tenantId: scope.tenantId, isActive: true },
        teamSeason: teamScope(scope), teamSeasonId: { notIn: [scope.teamSeasonId, target.id] },
        status: { in: [...CURRENT_ROSTER_PLAYER_STATUSES] },
      },
      select: { id: true, teamSeasonId: true, updatedAt: true, teamSeason: { select: { displayName: true } } },
    });
    otherRevisions = other.map(row => [row.id, row.teamSeasonId, row.updatedAt, row.teamSeason.displayName]).sort();
    otherTeams = other.map(row => row.teamSeason.displayName).sort((a, b) => a.localeCompare(b, "de-CH"));
  }

  const revision = createHash("sha256").update(JSON.stringify([
    scope.tenantId, scope.seasonId, scope.teamSeasonId, actor, change.kind, change.role, change.personId,
    source.id, source.status, source.updatedAt, source.teamSeason.teamId, source.teamSeason.displayName,
    source.person.isPlayer, source.person.dateOfBirth,
    target?.id, target?.teamId, target?.updatedAt, target?.displayName, target?.team.ageGroup,
    target?.season.startDate, target?.playerSquadMembers.map(row => row.id).sort(),
    conflict, otherRevisions, primary, effectiveOn,
  ])).digest("hex");
  return { kind: "roster" as const, source, target, conflict, revision, effectiveOn, otherTeams, primary };
}

export async function previewRosterChange(scope: Scope, change: RosterChange): Promise<RosterChangePreview | null> {
  if (!validScope(scope) || !validChange(change)) return null;
  const actor = await rosterActor(scope.tenantId, true);
  if (!actor) return null;
  const preview = await inspect(prisma, scope, change, actor);
  if (!preview || await rosterActor(scope.tenantId, true) !== actor) return null;
  return {
    sourceName: preview.source.teamSeason.displayName, targetName: preview.target?.displayName,
    revision: preview.revision, effectiveOn: preview.effectiveOn, conflict: preview.conflict, otherTeams: preview.otherTeams,
    ...(preview.kind === "roster" && preview.primary ? {
      primaryName: preview.primary.name, sourceIsPrimary: preview.primary.teamSeasonId === scope.teamSeasonId,
    } : {}),
  };
}

export async function saveRosterChange(scope: Scope, change: RosterChange, revision: string, confirmed: boolean) {
  const failure = { ok: false as const, message: "Änderung nicht gespeichert. Bitte eine neue Vorschau laden." };
  if (!validScope(scope) || !validChange(change) || confirmed !== true || typeof revision !== "string" || !/^[a-f0-9]{64}$/.test(revision)) return failure;
  const actor = await rosterActor(scope.tenantId, true);
  if (!actor) return failure;
  try {
    const teams = await prisma.$transaction(async tx => {
      const preview = await inspect(tx, scope, change, actor);
      if (!preview || preview.conflict || revision !== preview.revision) return null;
      if (await liveRosterActor(tx, scope.tenantId, actor, true) !== actor) return null;
      const { tenantId, teamSeasonId, seasonId } = scope;
      if (preview.kind === "staff") {
        const { source, staffRole } = preview;
        const teamId = source.teamSeason.teamId;
        const status = await changeStaff({ tenantId, teamId, teamSeasonId }, actor, {
          action: "remove", id: source.id, revision: source.revision,
        }, tx);
        if (status !== 200) return null;
        await tx.auditLog.create({
          data: {
            tenantId, actorUserId: actor, moduleKey: "teams", action: "DELETE",
            entityType: "TeamStaffAssignment", entityId: source.id, beforeJson: { role: staffRole },
            metadataJson: { teamSeasonId, seasonId, personId: change.personId, source: "organisation" },
          },
        });
        return [teamId];
      }
      const { source, target } = preview;
      const teamId = source.teamSeason.teamId;
      if (change.kind === "primary") {
        await assignRosterPrimary(tx, { ...scope, personId: change.personId });
        await tx.auditLog.create({ data: {
          tenantId, actorUserId: actor, moduleKey: "teams", entityType: "PlayerSquadMember",
          entityId: source.id, action: "SET_PRIMARY_TEAM",
          beforeJson: { teamSeasonId: preview.primary?.teamSeasonId ?? null },
          afterJson: { teamSeasonId }, metadataJson: { seasonId, personId: change.personId, source: "organisation" },
        } });
        return preview.primary ? [teamId, preview.primary.teamId] : [teamId];
      }
      if (change.kind === "transfer") {
        if (!target) return null;
        const primaryTransfer = preview.primary?.teamSeasonId === teamSeasonId;
        const result = await changeSquad({
          tenantId, teamId, teamSeasonId, squadMemberId: source.id, actor,
        }, { action: "transfer", targetId: target.id, version: source.updatedAt.toISOString(), shirtNumber: null }, tx, primaryTransfer);
        return result.status === 200 ? [teamId, target.teamId] : null;
      }

      const where = { ...sourceScope(scope, change), id: source.id, updatedAt: source.updatedAt };
      const archived = { status: "ARCHIVED" as const, isWebsiteVisible: false };
      const changed = change.role === "player"
        ? await tx.playerSquadMember.updateMany({
          where: { ...where, status: { in: [...CURRENT_ROSTER_PLAYER_STATUSES] } }, data: { ...archived, showInMatchPlan: false },
        })
        : await tx.trainerTeamMember.updateMany({ where: { ...where, status: "ACTIVE" }, data: archived });
      if (changed.count !== 1) return null;
      const endedPrimary = preview.primary?.teamSeasonId === teamSeasonId;
      await tx.auditLog.create({
        data: {
          tenantId, actorUserId: actor, moduleKey: "teams",
          entityType: change.role === "player" ? "PlayerSquadMember" : "TrainerTeamMember",
          entityId: source.id, action: "ARCHIVE",
          beforeJson: { status: source.status, ...(endedPrimary ? { rosterPrimarySeasonId: seasonId } : {}) },
          afterJson: { ...archived, ...(endedPrimary ? { rosterPrimarySeasonId: null } : {}) },
          metadataJson: { teamSeasonId, seasonId, personId: change.personId, source: "organisation" },
        },
      });
      return [teamId];
    }, { isolationLevel: "Serializable" });

    if (!teams) return failure;
    revalidatePath("/dashboard/org-units");
    for (const team of teams) revalidatePath("/dashboard/teams/" + team, "layout");
    return { ok: true as const };
  } catch {
    return failure;
  }
}
