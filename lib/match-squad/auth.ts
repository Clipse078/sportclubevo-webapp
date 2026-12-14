/**
 * MATCH_SQUAD_PLAYER_AVAILABILITY-01A — centralized squad authorization.
 */

import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { createEffectivePermissionResolver } from "@/lib/permissions/services/effective-permission-resolver";
import {
  isPlatformSuperAdmin,
  isTenantClubAdmin,
  resolvePersonIdForUser,
} from "@/lib/teams/team-document-auth";
import { MatchSquadForbiddenError } from "@/lib/match-squad/errors";

export type MatchSquadAccess = {
  userId: string;
  tenantId: string;
  tenantKey: string;
  teamId: string;
  teamSeasonId: string;
  canView: boolean;
  canEdit: boolean;
  canViewPlanningNotes?: boolean;
};

export async function resolveMatchSquadAccess(input: {
  userId: string;
  tenantId: string;
  tenantKey: string;
  teamId: string;
  teamSeasonId: string;
}): Promise<MatchSquadAccess | null> {
  // The relation predicate validates both the team and its tenant in this read.
  const teamSeason = await prisma.teamSeason.findFirst({
    where: {
      id: input.teamSeasonId,
      teamId: input.teamId,
      team: { tenantId: input.tenantId },
    },
    select: { id: true },
  });
  if (!teamSeason) return null;

  const effectiveResolver = createEffectivePermissionResolver(prisma);
  const [isSuperAdmin, isClubAdmin, personId, permissions] =
    await Promise.all([
      isPlatformSuperAdmin(input.userId),
      isTenantClubAdmin(input.userId, input.tenantId, input.tenantKey),
      resolvePersonIdForUser(input.userId, input.tenantId),
      effectiveResolver.getEffectivePermissions({
        userId: input.userId,
        tenantId: input.tenantId,
      }),
    ]);

  // Evaluate all three capabilities against one tenant snapshot. Platform
  // permissions must never be used as a tenant-wide grant here.
  const hasEventsView = permissions.tenant.includes(PERMISSIONS.EVENTS_VIEW);
  const hasEventsManage = permissions.tenant.includes(PERMISSIONS.EVENTS_MANAGE);
  const hasTeamsManage = permissions.tenant.includes(PERMISSIONS.TEAMS_MANAGE);

  let isActiveTrainerOnTeamSeason = false;
  if (personId) {
    const trainer = await prisma.trainerTeamMember.findFirst({
      where: {
        teamSeasonId: input.teamSeasonId,
        personId,
        status: "ACTIVE",
      },
      select: { id: true },
    });
    isActiveTrainerOnTeamSeason = Boolean(trainer);
  }

  const canView =
    isSuperAdmin ||
    isClubAdmin ||
    hasEventsView ||
    hasEventsManage ||
    hasTeamsManage ||
    isActiveTrainerOnTeamSeason;

  const canEdit =
    isSuperAdmin ||
    isClubAdmin ||
    hasEventsManage ||
    hasTeamsManage ||
    isActiveTrainerOnTeamSeason;

  if (!canView) return null;

  return {
    userId: input.userId,
    tenantId: input.tenantId,
    tenantKey: input.tenantKey,
    teamId: input.teamId,
    teamSeasonId: input.teamSeasonId,
    canView,
    canEdit,
    canViewPlanningNotes: hasTeamsManage || isActiveTrainerOnTeamSeason,
  };
}

export function assertMatchSquadMutationAllowed(access: MatchSquadAccess): void {
  if (!access.canEdit) {
    throw new MatchSquadForbiddenError();
  }
}
