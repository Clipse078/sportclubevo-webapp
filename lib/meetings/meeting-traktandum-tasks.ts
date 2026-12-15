import { PERMISSIONS } from "@/lib/permissions/permissions";
import { buildTaskReadWhere, hasTaskPermission } from "@/lib/tasks/visibility";
import type { TaskServiceContext } from "@/lib/tasks/types";
import "server-only";

import { TaskContextType } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import type { ActorContext } from "@/lib/visibility/actor-context";
import { requireMeetingAccess } from "@/lib/visibility/visibility-guards";
import { getTaskServiceContext } from "@/lib/tasks/server-context";
import { createTaskWithContextDefaults } from "@/lib/tasks/contextual-task-create";
import { TaskValidationError } from "@/lib/tasks/errors";
import {
  buildTraktandumTaskOccurrenceKey,
  parseAgendaItemIdFromTraktandumTaskOccurrenceKey,
  traktandumTaskOccurrenceKeyPrefixForAgenda,
} from "@/lib/meetings/meeting-traktandum-task-link";
import { createMeetingDecisionTask } from "@/lib/meetings/meeting-decision-tasks";
import {
  assertMeetingTaskIdempotencyPayloadMatches,
  isPrismaUniqueConstraintError,
  type MeetingTaskIdempotencyPayload,
} from "@/lib/meetings/meeting-task-create-idempotency";
import type { AgendaLinkedTaskSummary } from "@/lib/meetings/agenda-item-ergebnisse";

const IDEMPOTENCY_TASK_SELECT = {
  id: true,
  title: true,
  description: true,
  dueAt: true,
  priority: true,
  orgUnitId: true,
  assignees: { select: { userId: true } },
} as const;

async function assertAgendaInMeeting(actor: ActorContext, meetingId: string, agendaItemId: string) {
  if (!actor.tenantId) {
    throw new Error("Sitzung nicht verfügbar.");
  }
  const item = await prisma.meetingAgendaItem.findFirst({
    where: {
      id: agendaItemId.trim(),
      meetingId,
      meeting: { tenantId: actor.tenantId },
    },
    select: { id: true, meetingId: true },
  });
  if (!item) {
    throw new Error("Traktandum gehört nicht zu dieser Sitzung.");
  }
  return item;
}

async function loadTaskForIdempotency(tenantId: string, occurrenceKey: string) {
  return prisma.task.findFirst({
    where: { tenantId, seriesOccurrenceKey: occurrenceKey },
    select: IDEMPOTENCY_TASK_SELECT,
  });
}

function normalizedPayloadFromInput(
  title: string,
  input: CreateMeetingTraktandumTaskInput,
): MeetingTaskIdempotencyPayload {
  const dueAt =
    input.dueAt && !Number.isNaN(Date.parse(input.dueAt)) ? new Date(input.dueAt) : null;
  return {
    title,
    description: input.description,
    dueAt,
    priority: input.priority,
    orgUnitId: input.orgUnitId,
    assigneeUserIds: input.assigneeUserIds,
  };
}

export type CreateMeetingTraktandumTaskInput = {
  title: string;
  description?: string | null;
  dueAt?: string | null;
  priority?: string;
  orgUnitId?: string | null;
  assigneeUserIds?: string[];
  idempotencyKey?: string | null;
  clientRequestId?: string | null;
};

export async function createMeetingTraktandumTask(
  actor: ActorContext,
  meetingId: string,
  agendaItemId: string,
  input: CreateMeetingTraktandumTaskInput,
) {
  const writeGuard = await requireMeetingAccess({ actor, id: meetingId, access: "write" });
  if (!writeGuard.ok) {
    throw new Error("Keine Berechtigung.");
  }
  await assertAgendaInMeeting(actor, meetingId, agendaItemId);

  const ctx = await getTaskServiceContext();
  if (!ctx) {
    throw new Error("Nicht angemeldet.");
  }

  const title = input.title.trim();
  if (!title) {
    throw new TaskValidationError("Titel ist erforderlich.");
  }

  const clientRequestId = input.clientRequestId?.trim() || input.idempotencyKey?.trim() || null;
  const payload = normalizedPayloadFromInput(title, input);

  let occurrenceKey: string | null = null;
  if (clientRequestId) {
    occurrenceKey = buildTraktandumTaskOccurrenceKey(agendaItemId, clientRequestId);
    const existing = await loadTaskForIdempotency(ctx.tenantId, occurrenceKey);
    if (existing) {
      assertMeetingTaskIdempotencyPayloadMatches(payload, existing);
      return { taskId: existing.id, deduplicated: true as const };
    }
  }

  const dueAt =
    input.dueAt && !Number.isNaN(Date.parse(input.dueAt)) ? new Date(input.dueAt) : null;

  try {
    const task = await createTaskWithContextDefaults(ctx, {
      task: {
        title,
        description: input.description?.trim() || null,
        dueAt,
        priority: (input.priority as never) ?? undefined,
        orgUnitId: input.orgUnitId ?? null,
        assigneeUserIds: input.assigneeUserIds ?? [],
        seriesOccurrenceKey: occurrenceKey,
      },
      trustedContext: {
        contextType: TaskContextType.MEETING,
        contextId: meetingId,
      },
    });
    return { taskId: task.id, deduplicated: false as const };
  } catch (error) {
    if (occurrenceKey && isPrismaUniqueConstraintError(error)) {
      const raced = await loadTaskForIdempotency(ctx.tenantId, occurrenceKey);
      if (raced) {
        assertMeetingTaskIdempotencyPayloadMatches(payload, raced);
        return { taskId: raced.id, deduplicated: true as const };
      }
    }
    throw error;
  }
}

export async function createMeetingTraktandumTaskForDecision(
  actor: ActorContext,
  meetingId: string,
  agendaItemId: string,
  decisionId: string,
  input: CreateMeetingTraktandumTaskInput,
) {
  await assertAgendaInMeeting(actor, meetingId, agendaItemId);
  const decision = await prisma.meetingDecision.findFirst({
    where: {
      id: decisionId.trim(),
      meetingId,
      meeting: { tenantId: actor.tenantId ?? undefined },
    },
    select: { id: true, sourceAgendaItemId: true },
  });
  if (!decision) {
    throw new Error("Beschluss gehört nicht zu dieser Sitzung.");
  }
  if (decision.sourceAgendaItemId && decision.sourceAgendaItemId !== agendaItemId) {
    throw new Error("Beschluss gehört nicht zu diesem Traktandum.");
  }

  return createMeetingDecisionTask(actor, meetingId, decisionId, {
    title: input.title,
    description: input.description,
    dueAt: input.dueAt,
    priority: input.priority,
    orgUnitId: input.orgUnitId,
    assigneeUserIds: input.assigneeUserIds,
    idempotencyKey: input.idempotencyKey ?? input.clientRequestId,
    clientRequestId: input.clientRequestId ?? input.idempotencyKey,
  });
}

export async function countAgendaLinkedTasks(
  tenantId: string,
  meetingId: string,
  agendaItemIds: string[],
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (agendaItemIds.length === 0) return counts;

  const prefixes = agendaItemIds.map((id) => traktandumTaskOccurrenceKeyPrefixForAgenda(id));
  const directTasks = await prisma.task.findMany({
    where: {
      tenantId,
      OR: prefixes.map((prefix) => ({ seriesOccurrenceKey: { startsWith: prefix } })),
    },
    select: { seriesOccurrenceKey: true, taskSeriesId: true },
  });

  for (const task of directTasks) {
    if (task.taskSeriesId) continue;
    const agendaItemId = parseAgendaItemIdFromTraktandumTaskOccurrenceKey(task.seriesOccurrenceKey);
    if (!agendaItemId) continue;
    counts.set(agendaItemId, (counts.get(agendaItemId) ?? 0) + 1);
  }

  const decisions = await prisma.meetingDecision.findMany({
    where: {
      meetingId,
      meeting: { tenantId },
      sourceAgendaItemId: { in: agendaItemIds },
    },
    select: { id: true, sourceAgendaItemId: true },
  });
  if (decisions.length > 0) {
    const byAgenda = new Map<string, string[]>();
    for (const decision of decisions) {
      if (!decision.sourceAgendaItemId) continue;
      const list = byAgenda.get(decision.sourceAgendaItemId) ?? [];
      list.push(decision.id);
      byAgenda.set(decision.sourceAgendaItemId, list);
    }
    const decisionTasks = await prisma.task.findMany({
      where: {
        tenantId,
        contextType: TaskContextType.MEETING_DECISION,
        contextId: { in: decisions.map((d) => d.id) },
      },
      select: { contextId: true },
    });
    const decisionAgenda = new Map(decisions.map((d) => [d.id, d.sourceAgendaItemId]));
    for (const task of decisionTasks) {
      const agendaItemId = task.contextId ? decisionAgenda.get(task.contextId) : null;
      if (!agendaItemId) continue;
      counts.set(agendaItemId, (counts.get(agendaItemId) ?? 0) + 1);
    }
  }

  return counts;
}

const AGENDA_TASK_SUMMARY_SELECT = {
  id: true,
  title: true,
  status: true,
  dueAt: true,
  createdAt: true,
  seriesOccurrenceKey: true,
  contextType: true,
  contextId: true,
  taskSeriesId: true,
  assignees: {
    select: {
      user: { select: { firstName: true, lastName: true } },
    },
  },
} as const;

export function mapPrismaTaskToAgendaLinkedSummary(
  task: {
    id: string;
    title: string;
    status: import("@prisma/client").TaskStatus;
    dueAt: Date | null;
    createdAt: Date;
    seriesOccurrenceKey: string | null;
    contextType: import("@prisma/client").TaskContextType | null;
    contextId: string | null;
    assignees: Array<{ user: { firstName: string | null; lastName: string | null } }>;
  },
  agendaItemId: string,
  decisionId: string | null,
): AgendaLinkedTaskSummary {
  return {
    id: task.id,
    title: task.title,
    status: task.status,
    dueAt: task.dueAt,
    assigneeLabel: assigneeLabelFromTask(task.assignees),
    agendaItemId,
    decisionId,
    createdAt: task.createdAt,
  };
}

export async function getAgendaLinkedTaskSummaryById(
  actor: ActorContext,
  meetingId: string,
  agendaItemId: string,
  taskId: string,
  decisionId: string | null,
): Promise<AgendaLinkedTaskSummary | null> {
  if (!actor.tenantId) return null;
  const task = await prisma.task.findFirst({
    where: { id: taskId, tenantId: actor.tenantId },
    select: AGENDA_TASK_SUMMARY_SELECT,
  });
  if (!task) return null;
  await assertAgendaInMeeting(actor, meetingId, agendaItemId);
  return mapPrismaTaskToAgendaLinkedSummary(task, agendaItemId, decisionId);
}

function assigneeLabelFromTask(
  assignees: Array<{ user: { firstName: string | null; lastName: string | null } }>,
): string | null {
  const labels = assignees
    .map((a) => `${a.user.firstName ?? ""} ${a.user.lastName ?? ""}`.trim())
    .filter(Boolean);
  if (labels.length === 0) return null;
  if (labels.length === 1) return labels[0]!;
  return `${labels[0]} +${labels.length - 1}`;
}

export async function listAgendaLinkedTaskSummaries(
  tenantId: string,
  meetingId: string,
  agendaItemIds: string[],
  ctx: TaskServiceContext,
  snapshot?: {
    tenantId: string;
    meetingId: string;
    decisions: ReadonlyArray<{ id: string; sourceAgendaItemId: string | null }>;
  },
): Promise<AgendaLinkedTaskSummary[]> {
  if (agendaItemIds.length === 0 || ctx.tenantId !== tenantId || !hasTaskPermission(ctx, PERMISSIONS.TASKS_VIEW)) return [];
  const readWhere = buildTaskReadWhere(ctx);

  const summaries: AgendaLinkedTaskSummary[] = [];
  const seen = new Set<string>();

  const prefixes = agendaItemIds.map((id) => traktandumTaskOccurrenceKeyPrefixForAgenda(id));
  const directTasks = await prisma.task.findMany({
    where: {
      tenantId,
      AND: [readWhere],
      OR: prefixes.map((prefix) => ({ seriesOccurrenceKey: { startsWith: prefix } })),
    },
    select: AGENDA_TASK_SUMMARY_SELECT,
    orderBy: { createdAt: "asc" },
  });

  for (const task of directTasks) {
    if (task.taskSeriesId || seen.has(task.id)) continue;
    const agendaItemId = parseAgendaItemIdFromTraktandumTaskOccurrenceKey(task.seriesOccurrenceKey);
    if (!agendaItemId) continue;
    seen.add(task.id);
    summaries.push({
      id: task.id,
      title: task.title,
      status: task.status,
      dueAt: task.dueAt,
      assigneeLabel: assigneeLabelFromTask(task.assignees),
      agendaItemId,
      decisionId: null,
      createdAt: task.createdAt,
    });
  }

  // Only reuse decisions from the same guarded detail load. Standalone callers
  // and mismatched snapshots still perform the tenant-scoped lookup.
  const agendaIds = new Set(agendaItemIds);
  const decisions = snapshot?.tenantId === tenantId && snapshot.meetingId === meetingId
    ? snapshot.decisions.filter(d => d.sourceAgendaItemId && agendaIds.has(d.sourceAgendaItemId))
    : await prisma.meetingDecision.findMany({
    where: {
      meetingId,
      meeting: { tenantId },
      sourceAgendaItemId: { in: agendaItemIds },
    },
    select: { id: true, sourceAgendaItemId: true },
  });

  if (decisions.length > 0) {
    const decisionAgenda = new Map(decisions.map((d) => [d.id, d.sourceAgendaItemId]));
    const decisionTasks = await prisma.task.findMany({
      where: {
        tenantId,
        AND: [readWhere],
        contextType: TaskContextType.MEETING_DECISION,
        contextId: { in: decisions.map((d) => d.id) },
      },
      select: AGENDA_TASK_SUMMARY_SELECT,
      orderBy: { createdAt: "asc" },
    });
    for (const task of decisionTasks) {
      if (seen.has(task.id)) continue;
      const agendaItemId = task.contextId ? decisionAgenda.get(task.contextId) : null;
      if (!agendaItemId) continue;
      seen.add(task.id);
      summaries.push({
        id: task.id,
        title: task.title,
        status: task.status,
        dueAt: task.dueAt,
        assigneeLabel: assigneeLabelFromTask(task.assignees),
        agendaItemId,
        decisionId: task.contextId,
        createdAt: task.createdAt,
      });
    }
  }

  return summaries;
}