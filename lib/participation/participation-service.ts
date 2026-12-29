/**
 * lib/participation/participation-service.ts
 *
 * TEAM-COCKPIT-03A — canonical participation response write path.
 */

import { Prisma, type ParticipationResponseStatus } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { isOwnAccountMembershipActive, type OwnAccountMembershipScope } from "@/lib/auth/active-tenant-membership";
import { assertActorCanRespondForPerson } from "./authorization";
import { logAction, writeAuditRecord } from "@/lib/audit/log-action";
import {
  OwnReplyConflictError, ownReplyConfirmation, ownReplySelect, replyActions,
  replyEventSelect, replyTrainingSelect, eventReplySnapshot, trainingReplySnapshot,
} from "./confirmed-own-response";
import { resolveParticipationEventContext } from "./event-reference";
import {
  ParticipationTenantMismatchError,
  ParticipationUnauthorizedError,
  ParticipationValidationError,
} from "./errors";
import { lockResponseScope } from "./response-scope-lock";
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

type ResponseWriter = Pick<Prisma.TransactionClient, "participationResponse">;
type ParticipationResponseWriteContext = {
  write: <T>(run: (db: ResponseWriter) => Promise<T>) => Promise<T>;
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
  const updated = await ctx.write(db => db.participationResponse.update({
    where: {
      id: existing.id, tenantId: ctx.tenantId, personId: ctx.input.personId,
      ...(ctx.input.responseSource === "PARENT" || ctx.input.responseSource === "PLAYER" ? {
        teamSeasonId: ctx.input.teamSeasonId, eventKind: ctx.eventContext.eventKind,
        eventId: ctx.eventContext.eventId, trainingSessionId: ctx.eventContext.trainingSessionId,
      } : {}),
    },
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
  }));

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
  db: Pick<Prisma.TransactionClient, "person" | "playerSquadMember"> = prisma,
): Promise<void> {
  const [person, squadMember] = await Promise.all([
    db.person.findFirst({
      where: { id: personId, tenantId, ...(selfService ? { isActive: true } : {}) },
      select: { id: true, isPlayer: true },
    }),
    db.playerSquadMember.findFirst({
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
  const verifyActor = async (db: Prisma.TransactionClient = prisma) => {
    if (!ownAccountScope || !actorUserId || ownAccountScope.userId !== actorUserId ||
        ownAccountScope.tenantId !== tenantId || !ownAccountScope.membershipId) {
      throw new ParticipationUnauthorizedError();
    }
    const actor = await assertActorCanRespondForPerson(tenantId, actorUserId, input.personId, db);
    if (actor.source !== input.responseSource || !(await isOwnAccountMembershipActive(db, ownAccountScope))) {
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

  // Each insert, update and unique-conflict retry must acquire its own
  // authorization snapshot. Emit audit and cache effects only after commit.
  const write: ParticipationResponseWriteContext["write"] = async run => {
    if (!selfService) return run(prisma);
    if (!ownAccountScope || !initialActorPersonId) throw new ParticipationUnauthorizedError();
    return prisma.$transaction(async tx => {
      await lockResponseScope(tx, ownAccountScope, initialActorPersonId, input);
      const currentActorPersonId = await verifyActor(tx);
      if (initialActorPersonId !== currentActorPersonId) throw new ParticipationUnauthorizedError();
      await assertPersonOnRoster(tenantId, input.teamSeasonId, input.personId, true, tx);
      const currentEvent = await resolveParticipationEventContext(
        tenantId, input.teamSeasonId, input.event, { strictTeamScope: true }, tx,
      );
      if (currentEvent.teamSeasonId !== eventContext.teamSeasonId ||
          currentEvent.eventKind !== eventContext.eventKind ||
          currentEvent.trainingSessionId !== eventContext.trainingSessionId ||
          currentEvent.eventId !== eventContext.eventId ||
          +currentEvent.date !== +eventContext.date) {
        throw new ParticipationUnauthorizedError();
      }
      try {
        return await run(tx);
      } catch (error) {
        // A response which has left this exact team/event cannot be edited.
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
          throw new ParticipationUnauthorizedError();
        }
        throw error;
      }
    }, { isolationLevel: "ReadCommitted" });
  };

  const writeContext: ParticipationResponseWriteContext = {
    write,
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
    const created = await write(db => db.participationResponse.create({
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
    }));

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

/**
 * Guarded own-account confirmation for the native client. The canonical
 * participation entity, roster policy, exact membership, event resolver and
 * authority locks remain shared with the existing web writer. Do NOT use this
 * for proxy, staff, club-event or unversioned web submissions.
 */
export async function saveConfirmedOwnParticipation(
  scope: OwnAccountMembershipScope,
  command: { category: "training" | "event"; resourceId: string; teamSeasonId: string; version: string; action: typeof replyActions[number] },
) {
  const { tenantId, userId } = scope;
  if (!replyActions.includes(command.action) || !/^[a-f0-9]{64}$/.test(command.version)) throw new OwnReplyConflictError();
  const saved = await prisma.$transaction(async tx => {
    if (!(await isOwnAccountMembershipActive(tx, scope))) throw new ParticipationUnauthorizedError();
    const actor = await tx.person.findFirst({
      where: { tenantId, userId, isActive: true, isPlayer: true }, select: { id: true },
    });
    if (!actor) throw new ParticipationUnauthorizedError();
    const personId = actor.id, teamSeasonId = command.teamSeasonId;
    const input: ParticipationResponseInput = {
      personId, teamSeasonId, status: command.action, responseSource: "PLAYER",
      // The lock represents the exact calendar row independently of match/tournament type;
      // resolve the actual type from the locked row, never from the caller.
      event: command.category === "training"
        ? { eventKind: "TRAINING", trainingSessionId: command.resourceId }
        : { eventKind: "MATCH", eventId: command.resourceId },
    };
    await lockResponseScope(tx, scope, personId, input);
    const currentActor = await assertActorCanRespondForPerson(tenantId, userId, personId, tx);
    if (currentActor.source !== "PLAYER" || currentActor.actorPersonId !== personId ||
        !(await isOwnAccountMembershipActive(tx, scope))) throw new ParticipationUnauthorizedError();
    await assertPersonOnRoster(tenantId, teamSeasonId, personId, true, tx);

    const snapshot = command.category === "training"
      ? await tx.trainingSession.findFirst({
          where: { id: command.resourceId, tenantId, teamSeasonId }, select: replyTrainingSelect,
        }).then(row => row ? trainingReplySnapshot(row) : null)
      : await tx.event.findFirst({
          where: { id: command.resourceId, tenantId }, select: replyEventSelect,
        }).then(row => row ? eventReplySnapshot(row) : null);
    if (!snapshot) throw new ParticipationUnauthorizedError();
    const event = snapshot.kind === "TRAINING"
      ? { eventKind: "TRAINING" as const, trainingSessionId: snapshot.id }
      : { eventKind: snapshot.kind, eventId: snapshot.id };
    const context = await resolveParticipationEventContext(tenantId, teamSeasonId, event, { strictTeamScope: true }, tx);
    const anchor = { eventKind: context.eventKind, eventId: context.eventId, trainingSessionId: context.trainingSessionId };
    const before = await tx.participationResponse.findFirst({
      where: { tenantId, personId, ...(context.eventKind === "TRAINING"
        ? { trainingSessionId: context.trainingSessionId } : { eventId: context.eventId }) },
      select: ownReplySelect,
    });
    const confirmed = ownReplyConfirmation(scope, personId, teamSeasonId, snapshot, before, new Date());
    if (!confirmed || confirmed.version !== command.version) throw new OwnReplyConflictError();
    const data = { status: command.action, responseSource: "PLAYER" as const,
      respondedAt: new Date(), respondedByUserId: userId, updatedByUserId: userId };
    // Preserve pre-existing notes; the native command changes only the RSVP.
    // CAS and unique constraints prevent a late confirmation or duplicate retry
    // from overwriting another response, even if an older web client also writes.
    const select = { id: true, status: true } as const;
    const result = before
      ? await tx.participationResponse.update({
          where: { id: before.id, tenantId, personId, teamSeasonId, ...anchor, updatedAt: before.updatedAt }, data, select,
        })
      : await tx.participationResponse.create({ data: { tenantId, personId, teamSeasonId, ...anchor, ...data }, select });
    await writeAuditRecord(tx, {
      tenantId, actorUserId: userId, effectiveUserId: userId, moduleKey: "participation",
      entityType: "ParticipationResponse", entityId: result.id, action: before ? "PARTICIPATION_UPDATE" : "PARTICIPATION_RESPONSE",
      beforeJson: before ? { status: before.status } : undefined,
      afterJson: { personId, teamSeasonId, ...anchor, status: result.status, responseSource: "PLAYER" },
      metadataJson: { channel: "native-confirmed-own" },
    });
    return { result, personId };
  }, { isolationLevel: "Serializable", timeout: 10_000 });
  // Dashboard invalidation after commit only, for both affected scopes.
  void Promise.all([
    notifyPersonalDashboardDomainMutation({ tenantId, personId: saved.personId }),
    notifyPersonalDashboardDomainMutation({ tenantId, userId }),
  ]).catch(() => console.error("Teilnahme gespeichert, Dashboard-Aktualisierung fehlgeschlagen."));
  return saved.result;
}
