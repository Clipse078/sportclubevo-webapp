/**
 * MATCH_SQUAD_PLAYER_AVAILABILITY-01C — Spielerfreigabe authorization.
 */

import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import {
  isPlatformSuperAdmin,
  isTenantClubAdmin,
} from "@/lib/teams/team-document-auth";

import { hasCurrentTrainerAllocation } from "@/lib/teams/current-trainer-scope";

export type PlayerReleaseAccess = {
  userId: string;
  tenantId: string;
  tenantKey: string;
  teamId: string;
  teamSeasonId: string;
  canViewSource: boolean;
  canManageSource: boolean;
  canViewAsTarget: boolean;
};

export async function resolvePlayerReleaseAccess(input: {
  userId: string;
  tenantId: string;
  tenantKey: string;
  teamId: string;
  teamSeasonId: string;
}): Promise<PlayerReleaseAccess | null> {
  const teamSeason = await prisma.teamSeason.findFirst({
    where: {
      id: input.teamSeasonId,
      teamId: input.teamId,
      team: { tenantId: input.tenantId, tenant: { key: input.tenantKey, status: "ACTIVE" } },
    },
    select: { id: true },
  });
  if (!teamSeason) return null;

  // Reuse the route check only for the same user and tenant in this render.
  const [isSuperAdmin, isClubAdmin, isSourceTrainer, permissions] = await Promise.all([
    isPlatformSuperAdmin(input.userId),
    isTenantClubAdmin(input.userId, input.tenantId, input.tenantKey),
    hasCurrentTrainerAllocation(input),
    getRequestEffectivePermissions(input.userId, input.tenantId),
  ]);
  const hasEventsView = permissions.tenant.includes(PERMISSIONS.EVENTS_VIEW);
  const hasEventsManage = permissions.tenant.includes(PERMISSIONS.EVENTS_MANAGE);
  const hasTeamsManage = permissions.tenant.includes(PERMISSIONS.TEAMS_MANAGE);
  const canViewAsTarget =
    isSuperAdmin ||
    isClubAdmin ||
    hasEventsView ||
    hasEventsManage ||
    hasTeamsManage ||
    isSourceTrainer;

  const canViewSource =
    isSuperAdmin ||
    isClubAdmin ||
    hasEventsView ||
    hasEventsManage ||
    hasTeamsManage ||
    isSourceTrainer;

  const canManageSource =
    isSuperAdmin || isClubAdmin || hasEventsManage || hasTeamsManage || isSourceTrainer;

  if (!canViewSource && !canManageSource && !canViewAsTarget) {
    return null;
  }

  return {
    userId: input.userId,
    tenantId: input.tenantId,
    tenantKey: input.tenantKey,
    teamId: input.teamId,
    teamSeasonId: input.teamSeasonId,
    canViewSource,
    canManageSource,
    canViewAsTarget,
  };
}

export async function resolvePlayerReleaseTargetViewAccess(input: {
  userId: string;
  tenantId: string;
  tenantKey: string;
  targetTeamSeasonId: string;
  targetTeamId?: string;
}): Promise<boolean> {
  const target = await prisma.teamSeason.findFirst({
    where: {
      id: input.targetTeamSeasonId,
      ...(input.targetTeamId === undefined ? {} : { teamId: input.targetTeamId }),
      team: { tenantId: input.tenantId, tenant: { key: input.tenantKey, status: "ACTIVE" } },
    },
    select: { id: true, teamId: true },
  });
  if (!target) return false;

  const [isSuperAdmin, isClubAdmin, permissions, isTargetTrainer] = await Promise.all([
    isPlatformSuperAdmin(input.userId),
    isTenantClubAdmin(input.userId, input.tenantId, input.tenantKey),
    getRequestEffectivePermissions(input.userId, input.tenantId),
    hasCurrentTrainerAllocation({ ...input, teamId: target.teamId, teamSeasonId: target.id }),
  ]);

  return isSuperAdmin || isClubAdmin || isTargetTrainer ||
    permissions.tenant.includes(PERMISSIONS.EVENTS_VIEW) ||
    permissions.tenant.includes(PERMISSIONS.EVENTS_MANAGE) ||
    permissions.tenant.includes(PERMISSIONS.TEAMS_MANAGE);
}
