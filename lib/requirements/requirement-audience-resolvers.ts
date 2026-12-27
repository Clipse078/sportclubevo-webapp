/**
 * AUFGABEN-06G6 — canonical Person-id resolvers for organisational audience selectors.
 * Server-only; tenant-scoped and fail-closed on foreign references.
 */

import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { resolveTargetGroup } from "@/lib/org/target-group-resolver";
import { currentTeamSeasonWhere } from "@/lib/teams/current-season";
import { CURRENT_ROSTER_PLAYER_STATUSES } from "@/lib/teams/player-squad-structural-filter";

function dedupePersonIds(personIds: readonly string[]): string[] {
  return [...new Set(personIds.map((id) => id.trim()).filter(Boolean))];
}

/** A login-backed audience must still have a live membership in this club. */
function activeLogin(tenantId: string): Prisma.UserWhereInput {
  return { isActive: true, tenantMemberships: { some: { tenantId, isActive: true, tenant: { status: "ACTIVE" } } } };
}

/** Current organisation hierarchy supports a root and at most two descendant levels. */
export function activeAudienceUnitWhere(tenantId: string): Prisma.OrgUnitWhereInput {
  const active = { tenantId, status: "ACTIVE" as const, archivedAt: null };
  const root = { ...active, parentId: null };
  return { ...active, OR: [
    { parentId: null },
    { parent: { ...active, OR: [{ parentId: null }, { parent: root }] } },
  ] };
}

export async function mapTenantPersonIdsForUsers(
  tenantId: string,
  userIds: readonly string[],
): Promise<string[]> {
  if (userIds.length === 0) return [];
  const rows = await prisma.person.findMany({
    where: {
      tenantId,
      userId: { in: [...userIds] },
      isActive: true,
      user: activeLogin(tenantId),
    },
    select: { id: true },
  });
  return rows.map((row) => row.id);
}

export async function resolveTeamAudiencePersonIds(
  tenantId: string,
  teamIds: readonly string[],
): Promise<string[]> {
  const uniqueTeamIds = dedupePersonIds(teamIds);
  if (uniqueTeamIds.length === 0) return [];

  const person = { tenantId, isActive: true };
  const teams = await prisma.team.findMany({
    where: { id: { in: uniqueTeamIds }, tenantId, isActive: true, tenant: { status: "ACTIVE" } },
    select: {
      teamSeasons: {
        where: { status: "ACTIVE", ...currentTeamSeasonWhere() },
        select: {
          playerSquadMembers: {
            where: { status: { in: [...CURRENT_ROSTER_PLAYER_STATUSES] }, person },
            select: { personId: true },
          },
          trainerTeamMembers: {
            where: { status: "ACTIVE", person },
            select: { personId: true },
          },
        },
      },
    },
  });

  if (teams.length !== uniqueTeamIds.length) {
    throw new Error("INVALID_TEAM_AUDIENCE");
  }
  return dedupePersonIds(teams.flatMap(team => team.teamSeasons.flatMap(season =>
    [...season.playerSquadMembers, ...season.trainerTeamMembers].map(member => member.personId),
  )));
}

export async function resolveOrgUnitAudiencePersonIds(
  tenantId: string,
  orgUnitIds: readonly string[],
  now: Date = new Date(),
): Promise<string[]> {
  const uniqueOrgUnitIds = dedupePersonIds(orgUnitIds);
  if (uniqueOrgUnitIds.length === 0) return [];

  const unit = activeAudienceUnitWhere(tenantId);
  const orgUnits = await prisma.orgUnit.findMany({
    where: { ...unit, id: { in: uniqueOrgUnitIds } },
    select: { id: true, tenantId: true, archivedAt: true, status: true },
  });
  if (orgUnits.length !== uniqueOrgUnitIds.length) {
    throw new Error("INVALID_ORG_UNIT_AUDIENCE");
  }
  for (const orgUnit of orgUnits) {
    if (orgUnit.tenantId !== tenantId || orgUnit.archivedAt != null || orgUnit.status !== "ACTIVE") {
      throw new Error("INVALID_ORG_UNIT_AUDIENCE");
    }
  }

  const memberships = await prisma.orgUnitMembership.findMany({
    where: {
      orgUnitId: { in: uniqueOrgUnitIds },
      tenantId,
      status: "ACTIVE",
      orgUnit: unit,
      // ACTIVE can also describe an appointment scheduled for next season.
      AND: [
        { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
        { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
        { OR: [{ personId: null }, { person: { tenantId, isActive: true, tenant: { status: "ACTIVE" } } }] },
        { OR: [{ userId: null }, { user: activeLogin(tenantId) }] },
      ],
    },
    select: { personId: true, userId: true, person: { select: { userId: true } } },
  });

  // A combined appointment must represent the same person and login.
  // Never expand both halves of an inconsistent historical link.
  const consistent = memberships.filter(m => !m.personId || !m.userId || m.person?.userId === m.userId);
  const directPersonIds = consistent
    .map((m) => m.personId)
    .filter((id): id is string => Boolean(id));
  const userIds = consistent
    .filter(m => !m.personId)
    .map((m) => m.userId)
    .filter((id): id is string => Boolean(id));

  const linkedPersonIds = await mapTenantPersonIdsForUsers(tenantId, userIds);
  return dedupePersonIds([...directPersonIds, ...linkedPersonIds]);
}

export async function resolveRoleAudiencePersonIds(
  tenantId: string,
  roleIds: readonly string[],
): Promise<string[]> {
  const uniqueRoleIds = dedupePersonIds(roleIds);
  if (uniqueRoleIds.length === 0) return [];

  const role = { tenantId, scope: "TENANT" as const, isArchived: false, isTemplate: false, tenant: { status: "ACTIVE" as const } };
  const roles = await prisma.role.findMany({
    where: { ...role, id: { in: uniqueRoleIds } },
    select: { id: true, tenantId: true, scope: true, isArchived: true, isTemplate: true },
  });
  if (roles.length !== uniqueRoleIds.length || roles.some(r =>
    r.scope !== "TENANT" || r.tenantId !== tenantId || r.isArchived || r.isTemplate
  )) throw new Error("INVALID_ROLE_AUDIENCE");

  const userRoles = await prisma.userRole.findMany({
    where: {
      roleId: { in: uniqueRoleIds },
      tenantId,
      orgUnitId: null,
      scopeMode: null,
      role,
      user: activeLogin(tenantId),
    },
    select: { userId: true },
  });

  return mapTenantPersonIdsForUsers(tenantId, dedupePersonIds(userRoles.map(row => row.userId)));
}

export async function resolveTargetGroupAudiencePersonIds(
  tenantId: string,
  targetGroupIds: readonly string[],
): Promise<string[]> {
  const uniqueTargetGroupIds = dedupePersonIds(targetGroupIds);
  if (uniqueTargetGroupIds.length === 0) return [];

  const groups = await prisma.targetGroup.findMany({
    where: { id: { in: uniqueTargetGroupIds }, tenantId, status: "ACTIVE" },
    select: { id: true, tenantId: true, status: true },
  });
  if (groups.length !== uniqueTargetGroupIds.length) {
    throw new Error("INVALID_TARGET_GROUP_AUDIENCE");
  }
  for (const group of groups) {
    if (group.tenantId !== tenantId || group.status !== "ACTIVE") {
      throw new Error("INVALID_TARGET_GROUP_AUDIENCE");
    }
  }

  const personIds: string[] = [];
  for (const targetGroupId of uniqueTargetGroupIds) {
    const resolved = await resolveTargetGroup(targetGroupId, tenantId);
    if (!resolved) {
      throw new Error("INVALID_TARGET_GROUP_AUDIENCE");
    }
    personIds.push(...resolved.personIds);
    const userOnlyIds = resolved.members
      .filter((m) => m.userId && !m.personId)
      .map((m) => m.userId!);
    personIds.push(...(await mapTenantPersonIdsForUsers(tenantId, userOnlyIds)));
  }
  return dedupePersonIds(personIds);
}
