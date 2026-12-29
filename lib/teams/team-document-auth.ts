import { hasStaffAccess } from "./staff-service";
/**
 * TEAM-COCKPIT-PREMIUM-01J-C — Team Document authorization.
 *
 * Private Team Documents are scoped to the particular team. Tenant-wide
 * teams.view / teams.manage alone do NOT grant access.
 *
 * Access paths:
 *   A. Authenticated user is allocated to the target team (current season).
 *   B. Authenticated user is Club Admin for the active tenant.
 *   C. Authenticated user is an SCE platform Superadmin.
 *
 * Management (upload/rename/delete):
 *   - Club Admin and SCE Superadmin: full manage access.
 *   - Active TrainerTeamMember on the team's current season: manage access.
 *   - Active PlayerSquadMember: view/download only.
 */

import { auth } from "@/auth";
import { notFound, redirect } from "next/navigation";
import type { Session } from "next-auth";
import { prisma } from "@/lib/db/prisma";
import { isTenantClubAdmin } from "@/lib/roles/is-tenant-club-admin";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { currentTeamSeasonWhere } from "@/lib/teams/current-season";

import { usablePlatformSuperAdminWhere } from "@/lib/security/platform-superadmin";

import { CURRENT_ROSTER_PLAYER_STATUSES } from "./player-squad-structural-filter";

export type TeamDocumentAccess = {
  userId: string;
  tenantId: string;
  tenantKey: string;
  teamId: string;
  canViewDocuments: boolean;
  canManageDocuments: boolean;
};

export type ResolveTeamDocumentAccessInput = {
  membershipId: string | null;
  userId: string;
  tenantId: string;
  tenantKey: string;
  teamId: string;
};

export type TeamDocumentAllocation = {
  isAllocated: boolean;
  isPlayer: boolean;
  isTrainer: boolean;
};

export async function isPlatformSuperAdmin(userId: string): Promise<boolean> {
  const count = await prisma.userRole.count({
    where: {
      ...usablePlatformSuperAdminWhere,
      userId,
    },
  });
  return count > 0;
}

export { isTenantClubAdmin } from "@/lib/roles/is-tenant-club-admin";

export async function resolvePersonIdForUser(
  userId: string,
  tenantId: string,
): Promise<string | null> {
  const person = await prisma.person.findFirst({
    where: { userId, tenantId, isActive: true },
    select: { id: true },
  });
  return person?.id ?? null;
}

/**
 * Resolves whether a Person is currently allocated to a Team via the team's
 * canonical current-season roster (PlayerSquadMember / TrainerTeamMember).
 */
export async function resolvePersonCurrentTeamAllocation(
  personId: string,
  teamId: string,
  tenantId: string,
  account: { userId: string; membershipId: string; tenantKey: string },
): Promise<TeamDocumentAllocation> {
  const currentTeamSeason = await prisma.teamSeason.findFirst({
    where: {
      teamId,
      team: { tenantId, isActive: true },
      status: "ACTIVE",
      ...currentTeamSeasonWhere(),
    },
    select: { id: true },
  });

  if (!currentTeamSeason) {
    return { isAllocated: false, isPlayer: false, isTrainer: false };
  }

  // Do not authorize from IDs read before a profile change, membership
  // replacement or season rollover. Recheck the whole path on each grant.
  const person = {
    tenantId, userId: account.userId, isActive: true,
    user: { isActive: true, tenantMemberships: { some: {
      id: account.membershipId, tenantId, isActive: true,
    } } },
  };
  const teamSeason = {
    teamId, status: "ACTIVE" as const, ...currentTeamSeasonWhere(),
    team: { tenantId, isActive: true, tenant: { key: account.tenantKey, status: "ACTIVE" as const } },
  };
  const [playerMembership, trainerMembership] = await Promise.all([
    prisma.playerSquadMember.findFirst({
      where: {
        teamSeasonId: currentTeamSeason.id,
        personId,
        person: { ...person, isPlayer: true },
        teamSeason,
        status: { in: [...CURRENT_ROSTER_PLAYER_STATUSES] },
      },
      select: { id: true },
    }),
    prisma.trainerTeamMember.findFirst({
      where: {
        teamSeasonId: currentTeamSeason.id,
        personId, person, teamSeason,
        status: "ACTIVE",
      },
      select: { id: true },
    }),
  ]);

  const isPlayer = Boolean(playerMembership);
  const isTrainer = Boolean(trainerMembership);

  return {
    isAllocated: isPlayer || isTrainer,
    isPlayer,
    isTrainer,
  };
}

/**
 * Authoritative Team Document access resolver.
 *
 * Returns null when the team does not exist in the tenant or when the viewer
 * lacks view access (fail-closed, non-enumerable).
 */
export async function resolveTeamDocumentAccess(
  input: ResolveTeamDocumentAccessInput,
): Promise<TeamDocumentAccess | null> {
  const { userId, teamId, tenantId, tenantKey, membershipId } = input;
  if (![userId, teamId, tenantId, tenantKey].every(id => typeof id === "string" && id.trim())) return null;
  const team = await prisma.team.findFirst({
    where: { id: input.teamId, tenantId: input.tenantId, tenant: { key: input.tenantKey, status: "ACTIVE" } },
    select: { id: true },
  });
  if (!team) return null;

  const grant = (canManageDocuments: boolean): TeamDocumentAccess => ({
    userId, tenantId, tenantKey, teamId, canViewDocuments: true, canManageDocuments,
  });
  // A platform-only administrator can legitimately have no tenant membership.
  if (await isPlatformSuperAdmin(userId)) return grant(true);
  if (!membershipId?.trim()) return null;
  const activeMembership = () => prisma.tenantMembership.findFirst({
    where: { id: membershipId, tenantId, userId, isActive: true,
      tenant: { key: tenantKey, status: "ACTIVE" }, user: { isActive: true } },
    select: { id: true },
  });
  if (!(await activeMembership())) return null;
  const [isClubAdmin, personId] = await Promise.all([
    isTenantClubAdmin(userId, tenantId, tenantKey),
    resolvePersonIdForUser(userId, tenantId),
  ]);
  if (isClubAdmin) return (await activeMembership()) ? grant(true) : null;
  if (!personId) return null;
  const allocation = await resolvePersonCurrentTeamAllocation(personId, teamId, tenantId, {
    userId, tenantKey, membershipId,
  });
  if (allocation.isAllocated) return grant(allocation.isTrainer);
  if (await hasStaffAccess({ userId, tenantId, teamId, membershipId }, "readDocuments")) return grant(false);
  return null;
}

/**
 * Server Component / page guard for Team Documents.
 * Uses notFound() for denied access (non-enumerable).
 */
export async function requireTeamDocumentAccess(
  teamId: string,
): Promise<TeamDocumentAccess> {
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }

  const tenant = await getActiveTenant();
  if (!tenant || (session.user.activeTenantId && session.user.activeTenantId !== tenant.id)) {
    notFound();
  }

  const access = await resolveTeamDocumentAccess({
    userId: session.user.id,
    membershipId: session.user.activeMembershipId,
    tenantId: tenant.id,
    tenantKey: tenant.key,
    teamId,
  });

  if (!access) {
    notFound();
  }

  return access;
}

type ApiTeamDocumentAccessResult =
  | {
      ok: true;
      access: TeamDocumentAccess;
      session: Session;
    }
  | {
      ok: false;
      status: 401 | 403 | 404;
      error: string;
      session: Session | null;
    };

/**
 * API route guard for Team Documents.
 * Returns 404 for missing team or denied view access (non-enumerable).
 */
export async function requireApiTeamDocumentAccess(
  teamId: string,
  options?: { requireManage?: boolean },
): Promise<ApiTeamDocumentAccessResult> {
  const session = await auth();
  if (!session?.user) {
    return {
      ok: false,
      status: 401,
      error: "Unauthorized",
      session: null,
    };
  }

  const tenantId = session.user.activeTenantId;
  if (!tenantId) {
    return {
      ok: false,
      status: 403,
      error: "Forbidden",
      session,
    };
  }

  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { id: true, key: true },
  });
  if (!tenant) {
    return {
      ok: false,
      status: 404,
      error: "Team nicht gefunden.",
      session,
    };
  }

  const access = await resolveTeamDocumentAccess({
    userId: session.user.id,
    membershipId: session.user.activeMembershipId,
    tenantId: tenant.id,
    tenantKey: tenant.key,
    teamId,
  });

  if (!access) {
    return {
      ok: false,
      status: 404,
      error: "Team nicht gefunden.",
      session,
    };
  }

  if (options?.requireManage && !access.canManageDocuments) {
    return {
      ok: false,
      status: 403,
      error: "Forbidden",
      session,
    };
  }

  return {
    ok: true,
    access,
    session,
  };
}
