import { prisma } from "@/lib/db/prisma";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import { notifyPersonalDashboardDomainMutation } from "@/lib/dashboard/read-model/invalidate";
import { lockAttendanceScope, type AttendanceActor } from "@/lib/attendance/team-write-scope";
import type { ParticipationEventRef, ParticipationResponseInput } from "./types";

export class TeamResponseConflictError extends Error {}

type TeamResponse = Omit<ParticipationResponseInput, "responseSource" | "event"> & {
  event: Exclude<ParticipationEventRef, { eventKind: "CLUB_EVENT" }>;
};

/** Team management only. Personal replies and invitations use their own authority paths. */
export async function saveTeamResponse(
  tenantId: string, actor: Omit<AttendanceActor, "manager">, input: TeamResponse,
) {
  const { teamSeasonId, personId, event, status } = input;
  const anchor = event.eventKind === "TRAINING"
    ? { trainingSessionId: event.trainingSessionId, eventId: null }
    : { trainingSessionId: null, eventId: event.eventId };
  const scope = { tenantId, teamSeasonId, personId, eventKind: event.eventKind, ...anchor };
  const result = await prisma.$transaction(async tx => {
    // Reuse the team, event and roster locks. Never accept the narrower attendance-only staff grant.
    await lockAttendanceScope(tx, tenantId, { ...actor, manager: true }, teamSeasonId, event, [personId]);

    // Both unique keys span team seasons. An inconsistent older reply needs review,
    // even when it shares the requested player and one of the event anchors.
    const before = await tx.participationResponse.findFirst({
      where: {
        tenantId, personId,
        ...(event.eventKind === "TRAINING" ? { trainingSessionId: event.trainingSessionId } : { eventId: event.eventId }),
      },
      select: {
        id: true, updatedAt: true, status: true, note: true, responseSource: true,
        teamSeasonId: true, eventKind: true, trainingSessionId: true, eventId: true,
      },
    });
    if (before && (before.teamSeasonId !== teamSeasonId || before.eventKind !== event.eventKind ||
        before.trainingSessionId !== anchor.trainingSessionId || before.eventId !== anchor.eventId)) {
      throw new TeamResponseConflictError();
    }

    const note = input.note === undefined ? before?.note ?? null : input.note?.trim() || null;
    const data = {
      status, note, respondedAt: status === "OPEN" ? null : new Date(), responseSource: "TRAINER" as const,
      respondedByUserId: actor.userId, updatedByUserId: actor.userId,
    };
    const select = { id: true, status: true } as const;
    const saved = before
      ? await tx.participationResponse.update({
          where: { id: before.id, ...scope, updatedAt: before.updatedAt }, data, select,
        })
      : await tx.participationResponse.create({ data: { ...scope, ...data }, select });

    await writeAuditRecord(tx, {
      tenantId, actorUserId: actor.actorUserId, effectiveUserId: actor.userId,
      moduleKey: "participation", entityType: "ParticipationResponse", entityId: saved.id,
      action: before ? "PARTICIPATION_UPDATE" : "PARTICIPATION_RESPONSE",
      beforeJson: before ? { status: before.status, responseSource: before.responseSource } : undefined,
      afterJson: { personId, teamSeasonId, eventKind: event.eventKind, ...anchor, status, responseSource: data.responseSource },
      metadataJson: { noteChanged: (before?.note ?? null) !== note },
    });
    return saved;
  }, { isolationLevel: "Serializable", timeout: 10_000 });

  // The invalidator prioritises userId over personId. Refresh both, only after commit.
  void Promise.all([
    notifyPersonalDashboardDomainMutation({ tenantId, personId }),
    notifyPersonalDashboardDomainMutation({ tenantId, userId: actor.userId }),
  ]).catch(() => console.error("Teilnahme gespeichert, Dashboard-Aktualisierung fehlgeschlagen."));
  return result;
}
