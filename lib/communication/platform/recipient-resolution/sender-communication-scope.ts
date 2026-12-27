/**
 * SCE-COMM-03 — Stage B: sender communication scope (authorization ≠ Zielgruppe).
 */

import { prisma } from "@/lib/db/prisma";
import { createEffectivePermissionResolver } from "@/lib/permissions/services/effective-permission-resolver";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { resolveLiveDirectMessageScope } from "@/lib/communication/direct/live-direct-scope";
import type { SenderCommunicationScope } from "@/lib/communication/platform/authorization/communication-authorization";
import type { CommunicationContextRef } from "@/lib/communication/platform/communication-context";
import {
  activeAudienceUnitWhere,
  resolveOrgUnitAudiencePersonIds,
  resolveTeamAudiencePersonIds,
} from "@/lib/requirements/requirement-audience-resolvers";
import { getTeamCommunicationAuthorizationScope, resolveTeamCommunicationFromScope } from "@/lib/communication/team/team-communication-authorization-scope";
import type { RecipientResolutionMode } from "./types";
import { resolveEventSenderOrigin } from "@/lib/communication/event/event-sender-scope";
import { currentTeamSeasonWhere } from "@/lib/teams/current-season";

async function loadAllActiveTenantPersonIds(tenantId: string): Promise<Set<string>> {
  const rows = await prisma.person.findMany({
    where: { tenantId, isActive: true },
    select: { id: true },
  });
  return new Set(rows.map((r) => r.id));
}

async function loadSenderScopedPersonIdsFromMembership(input: {
  tenantId: string;
  senderUserId: string;
}): Promise<Set<string>> {
  const { tenantId, senderUserId } = input;
  const now = new Date();
  const [memberships, teamTrainerRows, selfPerson] = await Promise.all([
    prisma.orgUnitMembership.findMany({
      where: {
        tenantId,
        userId: senderUserId,
        status: "ACTIVE",
        orgUnit: activeAudienceUnitWhere(tenantId),
        AND: [
          { OR: [{ personId: null }, { person: { tenantId, isActive: true, userId: senderUserId } }] },
          { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
          { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
        ],
      },
      select: { orgUnitId: true },
    }),
    prisma.trainerTeamMember.findMany({
      where: {
        status: "ACTIVE",
        person: { userId: senderUserId, tenantId, isActive: true },
        teamSeason: { status: "ACTIVE", team: { tenantId, isActive: true }, ...currentTeamSeasonWhere() },
      },
      select: { teamSeason: { select: { teamId: true } } },
    }),
    prisma.person.findFirst({
      where: { tenantId, userId: senderUserId, isActive: true },
      select: { id: true },
    }),
  ]);

  const orgUnitIds = [...new Set(memberships.map((m) => m.orgUnitId))];
  const teamIds = [...new Set(teamTrainerRows.map((r) => r.teamSeason.teamId))];

  const [unitPeople, teamPeople] = await Promise.all([
    orgUnitIds.length ? resolveOrgUnitAudiencePersonIds(tenantId, orgUnitIds) : [],
    teamIds.length ? resolveTeamAudiencePersonIds(tenantId, teamIds) : [],
  ]);
  const scoped = new Set<string>(unitPeople);
  for (const id of teamPeople) scoped.add(id);
  if (selfPerson) scoped.add(selfPerson.id);
  return scoped;
}

export type SenderScopeResolution = {
  scope: SenderCommunicationScope;
  /** True when preview scope is narrower than organisation-wide manage rights. */
  previewScopeLimited: boolean;
};

/**
 * Canonical sender scope adapter. Defaults fail-closed (empty scope) when
 * permission dimensions are not yet fully modelled for communication sends.
 */
export async function resolveSenderCommunicationScope(input: {
  tenantId: string;
  senderUserId: string;
  context: CommunicationContextRef;
  mode?: RecipientResolutionMode;
}): Promise<SenderScopeResolution> {
  const { tenantId, senderUserId, context } = input;
  function result(ids: Iterable<string> = [], limited = true): SenderScopeResolution {
    return {
      scope: { tenantId, senderUserId, allowedSubjectPersonIds: new Set(ids) },
      previewScopeLimited: limited,
    };
  }

  if ("tenantId" in context && context.tenantId !== tenantId) return result();

  async function forTeams(teamIds: string[]) {
    if (!teamIds.length) return result();
    // A team audience is not an authorization to see/send to that team.
    const scope = await getTeamCommunicationAuthorizationScope(tenantId, senderUserId);
    const allowed = teamIds.filter(teamId => {
      const access = resolveTeamCommunicationFromScope(scope, teamId);
      return access?.canView && (input.mode !== "DISPATCH" || access.canSend);
    });
    // Do not silently execute only part of a multi-team send. Preview may
    // show the authorised subset, but dispatch requires all originating teams.
    if (!allowed.length || (input.mode === "DISPATCH" && allowed.length !== teamIds.length)) return result();
    return result(await resolveTeamAudiencePersonIds(tenantId, allowed));
  }

  if (context.kind === "TEAM") return forTeams([context.teamId]);

  if (context.kind === "EVENT") {
    const origin = await resolveEventSenderOrigin({ tenantId, eventId: context.eventId });
    if (!origin) return result();
    if (origin.kind === "TEAMS") return forTeams(origin.teamIds);
  }

  if (context.kind === "DIRECT") {
    const authority = await resolveLiveDirectMessageScope({ tenantId, userId: senderUserId });
    if (authority === "CLUB") return result(await loadAllActiveTenantPersonIds(tenantId), false);
    if (authority === "SCOPED") return result(await loadSenderScopedPersonIdsFromMembership({tenantId, senderUserId}));
    return result();
  }

  // Effective grants alone cannot establish a live actor when a legacy
  // membership or roster falls back to a narrower scope. Require exact tenant
  // membership; the team authorization helper separately handles platform admins.
  if (!await prisma.tenantMembership.findFirst({
    where: { tenantId, userId: senderUserId, isActive: true, tenant: { status: "ACTIVE" }, user: { isActive: true } },
    select: { id: true },
  })) return result();

  if (context.kind === "ORG_UNIT" && !await prisma.orgUnit.findFirst({
    where: { id: context.orgUnitId, ...activeAudienceUnitWhere(tenantId) },
    select: { id: true },
  })) return result();
  if (context.kind === "SPONSOR" && !await prisma.sponsorOrganisation.findFirst({
    where: { tenantId, id: context.sponsorId },
    select: { id: true },
  })) return result();

  const resolver = createEffectivePermissionResolver(prisma);
  const { tenant } = await resolver.getEffectivePermissions({ userId: senderUserId, tenantId });
  const canManageZielgruppen = tenant.includes(PERMISSIONS.COMMUNICATION_ZIELGRUPPEN_MANAGE);
  const canSendClub = tenant.includes(PERMISSIONS.COMMUNICATION_CLUB_SEND);
  const scoped = async () => result(await loadSenderScopedPersonIdsFromMembership({ tenantId, senderUserId }));
  const all = async () => result(await loadAllActiveTenantPersonIds(tenantId), false);

  if (context.kind === "ORGANISATION" || context.kind === "ORG_UNIT") {
    if (canSendClub) return all();
    return scoped();
  }

  // Preserve legacy organisation-level target-group authority for valid
  // non-team contexts; sensitive rights reconciliation remains separate.
  if (canManageZielgruppen) return all();
  return scoped();
}
