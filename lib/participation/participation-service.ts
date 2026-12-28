/**
 * lib/participation/participation-service.ts
 *
 * TEAM-COCKPIT-03A — canonical participation response write path.
 */

import { Prisma, type ParticipationResponseStatus } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { isOwnAccountMembershipActive, type OwnAccountMembershipScope } from "@/lib/auth/active-tenant-membership";
import { assertActorCanRespondForPerson } from "./authorization";
import { logAction } from "@/lib/audit/log-action";
import { resolveParticipationEventContext } from "./event-reference";
import {
  ParticipationTenantMismatchError,
  ParticipationUnauthorizedError,
  ParticipationValidationError,
} from "./errors";
import { selfServiceParticipationRosterWhere } from "./self-service-roster-scope";
import { PARTICIPATION_STATUSES } from "./types";
import type { ParticipationResponseInput } from "./types";
import { notifyPersonalDashboardDomainMutation } from "@/lib/dashboard/read-model/invalidate";

function isParticipationStatus(value: string): value is ParticipationResponseStatus {
  return (PARTICIPATION_STATUSES as readonly string[]).includes(value);
}

function isPrismaUniqueConstraintError(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    return true;
  }
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "P2002"
  );
}

type ParticipationResponseWriteContext = {
  tenantId: string;
  actorUserId: string | null;
  input: ParticipationResponseInput;
  eventContext: Awaited<ReturnType<typeof resolveParticipationEventContext>>;
  note: string | null;
  respondedAt: Date | null;
};

async function applyParticipationResponseUpdate(
  existing: { id: string; status: ParticipationResponseStatus; note: string | null },
  ctx: ParticipationResponseWriteContext,
): Promise<{ id: string; status: ParticipationResponseStatus }> {
  const updated = await prisma.participationResponse.update({
    where: { id: existing.id },
    data: {
      status: ctx.input.status,
      note: ctx.note,
      respondedAt: ctx.respondedAt,
      responseSource: ctx.input.responseSource,
      respondedByUserId: ctx.actorUserId,
      updatedByUserId: ctx.actorUserId,
    },
    select: {
      id: true,
      status: true,
    },
  });

  void logAction({
    tenantId: ctx.tenantId,
    actorUserId: ctx.actorUserId,
    moduleKey: "participation",
    entityType: "ParticipationResponse",
    entityId: updated.id,
    action: "PARTICIPATION_UPDATE",
    beforeJson: {
      status: existing.status,
      note: existing.note,
    },
    afterJson: {
      status: updated.status,
      note: ctx.note,
      responseSource: ctx.input.responseSource,
    },
  });

  void notifyPersonalDashboardDomainMutation({
    tenantId: ctx.tenantId,
    personId: ctx.input.personId,
    userId: ctx.actorUserId ?? undefined,
  });

  return updated;
}

async function assertPersonOnRoster(
  tenantId: string,
  teamSeasonId: string,
  personId: string,
  selfService = false,
): Promise<void> {
  const [person, squadMember] = await Promise.all([
    prisma.person.findFirst({
      where: { id: personId, tenantId, ...(selfService ? { isActive: true } : {}) },
      select: { id: true, isPlayer: true },
    }),
    prisma.playerSquadMember.findFirst({
      where: { teamSeasonId, personId, ...(selfService ? selfServiceParticipationRosterWhere(tenantId, teamSeasonId) : {}) },
      select: { id: true },
    }),
  ]);

  if (!person) {
    throw new ParticipationTenantMismatchError("Person gehört nicht zu diesem Mandanten.");
  }

  if (!person.isPlayer || !squadMember) {
    throw new ParticipationValidationError("Person ist kein Spieler im aktuellen Kader.");
  }
}

export async function respondToParticipation(
  tenantId: string,
  actorUserId: string | null,
  input: ParticipationResponseInput,
  ownAccountScope?: OwnAccountMembershipScope,
): Promise<{ id: string; status: ParticipationResponseStatus }> {
  if (!isParticipationStatus(input.status)) {
    throw new ParticipationValidationError("Ungültiger Teilnahme-Status.");
  }

  const selfService = input.responseSource === "PLAYER" || input.responseSource === "PARENT";
  // Do not trust the supplied source label: every self-service entry point
  // must bind its authenticated, non-impersonated exact membership.
  const verifyActor = async () => {
    if (!ownAccountScope || !actorUserId || ownAccountScope.userId !== actorUserId ||
        ownAccountScope.tenantId !== tenantId || !ownAccountScope.membershipId) {
      throw new ParticipationUnauthorizedError();
    }
    const actor = await assertActorCanRespondForPerson(tenantId, actorUserId, input.personId);
    if (actor.source !== input.responseSource || !(await isOwnAccountMembershipActive(prisma, ownAccountScope))) {
      throw new ParticipationUnauthorizedError();
    }
    return actor.actorPersonId;
  };
  const initialActorPersonId = selfService ? await verifyActor() : null;
  if (selfService) {
    if (input.event.eventKind === "CLUB_EVENT") {
      // Club events have separate invitation/audience authority, not roster access.
      throw new ParticipationValidationError("Vereinsveranstaltungen erfordern eine berechtigte Einladung.");
    }
    // Derive exact current roster scope before inspecting an arbitrary event ID.
    await assertPersonOnRoster(tenantId, input.teamSeasonId, input.personId, true);
  }

  const eventContext = await resolveParticipationEventContext(
    tenantId,
    input.teamSeasonId,
    input.event,
    { strictTeamScope: selfService },
  );

  if (eventContext.teamSeasonId !== input.teamSeasonId) {
    throw new ParticipationValidationError("Team-Saison stimmt nicht mit dem Event überein.");
  }

  if (!selfService) {
    await assertPersonOnRoster(tenantId, input.teamSeasonId, input.personId);
  }

  const note =
    input.note === null || input.note === undefined ? null : String(input.note).trim() || null;

  const respondedAt = input.status === "OPEN" ? null : new Date();

  const lookupWhere: Prisma.ParticipationResponseWhereInput =
    eventContext.eventKind === "TRAINING"
      ? {
          tenantId,
          personId: input.personId,
          trainingSessionId: eventContext.trainingSessionId,
        }
      : {
          tenantId,
          personId: input.personId,
          eventId: eventContext.eventId,
        };

  const existing = await prisma.participationResponse.findFirst({
    where: lookupWhere,
    select: {
      id: true,
      status: true,
      note: true,
    },
  });

  // Revalidate the exact actor, subject, roster and event after the last
  // response lookup (also for a unique-race retry). Not an atomic transaction:
  // concurrent revocation after this check remains a release gate.
  const verifyBeforeWrite = async () => {
    if (!selfService) return;
    const [currentActorPersonId, , currentEvent] = await Promise.all([
      verifyActor(),
      assertPersonOnRoster(tenantId, input.teamSeasonId, input.personId, true),
      resolveParticipationEventContext(tenantId, input.teamSeasonId, input.event, { strictTeamScope: true }),
    ]);
    if (initialActorPersonId !== currentActorPersonId ||
        currentEvent.teamSeasonId !== eventContext.teamSeasonId ||
        currentEvent.eventKind !== eventContext.eventKind ||
        currentEvent.trainingSessionId !== eventContext.trainingSessionId ||
        currentEvent.eventId !== eventContext.eventId ||
        +currentEvent.date !== +eventContext.date) {
      throw new ParticipationUnauthorizedError();
    }
  };
  await verifyBeforeWrite();

  const writeContext: ParticipationResponseWriteContext = {
    tenantId,
    actorUserId,
    input,
    eventContext,
    note,
    respondedAt,
  };

  if (existing) {
    return applyParticipationResponseUpdate(existing, writeContext);
  }

  try {
    const created = await prisma.participationResponse.create({
      data: {
        tenantId,
        personId: input.personId,
        teamSeasonId: input.teamSeasonId,
        eventKind: eventContext.eventKind,
        trainingSessionId: eventContext.trainingSessionId,
        eventId: eventContext.eventId,
        status: input.status,
        note,
        respondedAt,
        responseSource: input.responseSource,
        respondedByUserId: actorUserId,
        updatedByUserId: actorUserId,
      },
      select: {
        id: true,
        status: true,
      },
    });

    void logAction({
      tenantId,
      actorUserId,
      moduleKey: "participation",
      entityType: "ParticipationResponse",
      entityId: created.id,
      action: "PARTICIPATION_RESPONSE",
      afterJson: {
        status: created.status,
        note,
        personId: input.personId,
        eventKind: eventContext.eventKind,
        trainingSessionId: eventContext.trainingSessionId,
        eventId: eventContext.eventId,
        responseSource: input.responseSource,
      },
    });

    void notifyPersonalDashboardDomainMutation({
      tenantId,
      personId: input.personId,
      userId: actorUserId ?? undefined,
    });

    return created;
  } catch (error) {
    if (!isPrismaUniqueConstraintError(error)) {
      throw error;
    }

    const raced = await prisma.participationResponse.findFirst({
      where: lookupWhere,
      select: {
        id: true,
        status: true,
        note: true,
      },
    });

    if (!raced) {
      throw error;
    }

    await verifyBeforeWrite();
    return applyParticipationResponseUpdate(raced, writeContext);
  }
}

export async function updateParticipationResponse(
  tenantId: string,
  actorUserId: string | null,
  input: ParticipationResponseInput,
  ownAccountScope?: OwnAccountMembershipScope,
): Promise<{ id: string; status: ParticipationResponseStatus }> {
  return respondToParticipation(tenantId, actorUserId, input, ownAccountScope);
}

export async function getParticipationResponseById(tenantId: string, responseId: string) {
  const response = await prisma.participationResponse.findFirst({
    where: { id: responseId, tenantId },
  });

  if (!response) {
    throw new ParticipationValidationError(`Teilnahme-Rückmeldung nicht gefunden: ${responseId}`);
  }

  return response;
}
