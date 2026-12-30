import { createHash } from "node:crypto";
import type { AttendanceEventKind, ParticipationResponseStatus, Prisma } from "@prisma/client";
import type { OwnAccountMembershipScope } from "@/lib/auth/active-tenant-membership";

export const REPLY_WINDOW_MS = 45 * 86400000;
export const ownReplySelect = {
  id: true, teamSeasonId: true, eventKind: true, eventId: true, trainingSessionId: true,
  status: true, updatedAt: true,
} as const satisfies Prisma.ParticipationResponseSelect;
type Reply = Prisma.ParticipationResponseGetPayload<{ select: typeof ownReplySelect }>;

export const replyTrainingSelect = {
  id: true, teamSeasonId: true, startAt: true, endAt: true, overrideStartAt: true, overrideEndAt: true,
  updatedAt: true, participationResponseDueAt: true,
  trainingSeries: { select: { title: true, updatedAt: true } },
} as const satisfies Prisma.TrainingSessionSelect;
export const replyEventSelect = {
  id: true, type: true, teamId: true, teamSeasonId: true, seasonId: true, title: true,
  startAt: true, endAt: true, allDay: true, updatedAt: true, participationResponseDueAt: true,
} as const satisfies Prisma.EventSelect;
type Training = Prisma.TrainingSessionGetPayload<{ select: typeof replyTrainingSelect }>;
type Event = Prisma.EventGetPayload<{ select: typeof replyEventSelect }>;

export function trainingReplySnapshot(row: Training) {
  return {
    id: row.id, kind: "TRAINING" as const, title: row.trainingSeries.title,
    startAt: row.overrideStartAt ?? row.startAt, endAt: row.overrideEndAt ?? row.endAt,
    dueAt: row.participationResponseDueAt, updatedAt: row.updatedAt, seriesUpdatedAt: row.trainingSeries.updatedAt,
  };
}
export function eventReplySnapshot(row: Event) {
  if (row.type !== "MATCH" && row.type !== "TOURNAMENT") return null;
  return {
    id: row.id, kind: row.type, title: row.title, startAt: row.startAt, endAt: row.endAt,
    dueAt: row.participationResponseDueAt, updatedAt: row.updatedAt, allDay: row.allDay,
  };
}
type Snapshot = ReturnType<typeof trainingReplySnapshot> | NonNullable<ReturnType<typeof eventReplySnapshot>>;
export const replyActions = ["YES", "NO", "MAYBE"] as const satisfies readonly ParticipationResponseStatus[];

export class OwnReplyConflictError extends Error {
  constructor() { super("Die Teilnahme-Anfrage wurde geändert oder ist nicht mehr offen."); }
}

export function replyMatchesScope(reply: Reply, teamSeasonId: string, eventKind: AttendanceEventKind, id: string) {
  return reply.teamSeasonId === teamSeasonId && reply.eventKind === eventKind &&
    (eventKind === "TRAINING"
      ? reply.trainingSessionId === id && reply.eventId === null
      : reply.eventId === id && reply.trainingSessionId === null);
}

/** Version binds every displayed confirmation-relevant field, exact actor and
 * current response, not merely the event timestamp. It is a precondition, not authority. */
export function ownReplyConfirmation(
  scope: OwnAccountMembershipScope, personId: string, teamSeasonId: string,
  event: Snapshot, reply: Reply | null, now: Date,
) {
  const due = event.dueAt;
  if (!due || +due <= +now || +due >= +event.startAt || +event.startAt >= +now + REPLY_WINDOW_MS ||
      (reply && !replyMatchesScope(reply, teamSeasonId, event.kind, event.id))) return null;
  const version = createHash("sha256").update(JSON.stringify([
    "own-reply-v1", scope.tenantId, scope.userId, scope.membershipId, personId, teamSeasonId,
    event.kind, event.id, event.title, event.startAt.toISOString(), event.endAt?.toISOString() ?? null,
    due.toISOString(), event.updatedAt.toISOString(),
    "seriesUpdatedAt" in event ? event.seriesUpdatedAt.toISOString() : event.allDay,
    reply ? [reply.id, reply.updatedAt.toISOString(), reply.status] : null,
  ])).digest("hex");
  return { version, state: reply?.status ?? "OPEN", due: due.toISOString(), actions: [...replyActions] };
}
