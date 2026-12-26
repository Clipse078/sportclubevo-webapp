/**
 * SCE-COMM-03 — Stage B: sender communication scope (authorization ≠ Zielgruppe).
 */

import { prisma } from "@/lib/db/prisma";
import { createEffectivePermissionResolver } from "@/lib/permissions/services/effective-permission-resolver";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { TENANT_ADMINISTRATION_PERMISSIONS } from "@/lib/permissions/tenant-administration";
import type { SenderCommunicationScope } from "@/lib/communication/platform/authorization/communication-authorization";
import type { CommunicationContextRef } from "@/lib/communication/platform/communication-context";
import {
  resolveOrgUnitAudiencePersonIds,
  resolveTeamAudiencePersonIds,
} from "@/lib/requirements/requirement-audience-resolvers";
import { sortPersonIds } from "@/lib/communication/platform/recipient-resolution/set-algebra";
import { resolveTeamIdForEventContextRef } from "@/lib/communication/event/event-participation-anchor";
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
        orgUnit: { tenantId, status: "ACTIVE", archivedAt: null },
        AND: [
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
}): Promise<SenderScopeResolution> {
  if ("tenantId" in input.context && input.context.tenantId !== input.tenantId) {
    return {
      scope: { tenantId: input.tenantId, senderUserId: input.senderUserId, allowedSubjectPersonIds: new Set<string>() },
      previewScopeLimited: true,
    };
  }

  const resolver = createEffectivePermissionResolver(prisma);
  const { tenant } = await resolver.getEffectivePermissions({
    userId: input.senderUserId,
    tenantId: input.tenantId,
  });

  const canManageZielgruppen = tenant.includes(PERMISSIONS.COMMUNICATION_ZIELGRUPPEN_MANAGE);
  const canSendClub = tenant.includes(PERMISSIONS.COMMUNICATION_CLUB_SEND);

  const isOrganisationContext =
    input.context.kind === "ORGANISATION" || input.context.kind === "ORG_UNIT";

  if (input.context.kind === "DIRECT") {
    const canSendTeam = tenant.includes(PERMISSIONS.COMMUNICATION_TEAM_SEND);
    const tenantAdmin = TENANT_ADMINISTRATION_PERMISSIONS.some((key) => tenant.includes(key));
    if (canSendClub || tenantAdmin) {
      const all = await loadAllActiveTenantPersonIds(input.tenantId);
      return {
        scope: {
          tenantId: input.tenantId,
          senderUserId: input.senderUserId,
          allowedSubjectPersonIds: all,
        },
        previewScopeLimited: false,
      };
    }
    if (canSendTeam) {
      const membershipScoped = await loadSenderScopedPersonIdsFromMembership({
        tenantId: input.tenantId,
        senderUserId: input.senderUserId,
      });
      return {
        scope: {
          tenantId: input.tenantId,
          senderUserId: input.senderUserId,
          allowedSubjectPersonIds: membershipScoped,
        },
        previewScopeLimited: true,
      };
    }
    return {
      scope: {
        tenantId: input.tenantId,
        senderUserId: input.senderUserId,
        allowedSubjectPersonIds: new Set<string>(),
      },
      previewScopeLimited: true,
    };
  }

  if (isOrganisationContext) {
    if (canSendClub) {
      const all = await loadAllActiveTenantPersonIds(input.tenantId);
      return {
        scope: {
          tenantId: input.tenantId,
          senderUserId: input.senderUserId,
          allowedSubjectPersonIds: all,
        },
        previewScopeLimited: false,
      };
    }
    const membershipScoped = await loadSenderScopedPersonIdsFromMembership({
      tenantId: input.tenantId,
      senderUserId: input.senderUserId,
    });
    return {
      scope: {
        tenantId: input.tenantId,
        senderUserId: input.senderUserId,
        allowedSubjectPersonIds: membershipScoped,
      },
      previewScopeLimited: true,
    };
  }

  if (canManageZielgruppen) {
    const all = await loadAllActiveTenantPersonIds(input.tenantId);
    return {
      scope: {
        tenantId: input.tenantId,
        senderUserId: input.senderUserId,
        allowedSubjectPersonIds: all,
      },
      previewScopeLimited: false,
    };
  }

  if (input.context.kind === "TEAM") {
    const teamPersonIds = await resolveTeamAudiencePersonIds(input.tenantId, [input.context.teamId]);
    return {
      scope: {
        tenantId: input.tenantId,
        senderUserId: input.senderUserId,
        allowedSubjectPersonIds: new Set(sortPersonIds(teamPersonIds)),
      },
      previewScopeLimited: true,
    };
  }

  if (input.context.kind === "EVENT") {
    const teamId = await resolveTeamIdForEventContextRef({
      tenantId: input.tenantId,
      contextEventId: input.context.eventId,
    });
    if (teamId) {
      const teamPersonIds = await resolveTeamAudiencePersonIds(input.tenantId, [teamId]);
      return {
        scope: {
          tenantId: input.tenantId,
          senderUserId: input.senderUserId,
          allowedSubjectPersonIds: new Set(sortPersonIds(teamPersonIds)),
        },
        previewScopeLimited: true,
      };
    }
  }

  const membershipScoped = await loadSenderScopedPersonIdsFromMembership({
    tenantId: input.tenantId,
    senderUserId: input.senderUserId,
  });

  return {
    scope: {
      tenantId: input.tenantId,
      senderUserId: input.senderUserId,
      allowedSubjectPersonIds: membershipScoped,
    },
    previewScopeLimited: true,
  };
}
