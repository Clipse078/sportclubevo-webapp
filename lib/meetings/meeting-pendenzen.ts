/**
 * SCE-MTG-PEND-01 — Pendenzen unify open MeetingMassnahmen and meeting-scoped Tasks.
 */

import { startOfLocalDay } from "@/lib/tasks/management-deadline";
import { pendenzReference } from "./pendenz-reference";
import type { MeetingActionStatus, TaskStatus } from "@prisma/client";
import type { ListTasksForContextOptions } from "@/lib/tasks/context-related-task-types";

/** Same permission intersection as related tasks; includes subtasks (separate dedupe keys). */
export const PENDENZ_TASK_LIST_OPTIONS: ListTasksForContextOptions = {
  limit: 50,
  rootsOnly: false,
};

export type PendenzSourceKind = "MASSNAHME" | "AUFGABE";

export type PendenzListItem = {
  dedupeKey: string;
  sourceKind: PendenzSourceKind;
  sourceId: string;
  title: string;
  description: string | null;
  expectedOutcome: string | null;
  ownerLabel: string | null;
  deadline: Date | null;
  status: MeetingActionStatus | TaskStatus;
  statusLabel: string;
  isOverdue: boolean;
  isTerminal: boolean;
  meetingId: string;
  meetingTitle: string;
  meetingSlug: string;
  meetingDate: Date;
  contextReference: string | null;
};

export type PendenzListFilter = "open" | "all";

const TERMINAL_ACTION: MeetingActionStatus[] = ["DONE", "CANCELLED"];
const TERMINAL_TASK: TaskStatus[] = ["DONE", "CANCELLED"];

function isOverdue(deadline: Date | null, terminal: boolean, now: Date): boolean {
  if (terminal || !deadline) return false;
  return deadline.getTime() < now.getTime();
}

type ActionState = { id: string; status: MeetingActionStatus; dueDate: Date | null };
type Counts = { open: number; overdue: number };

function actionCounts(actions: ActionState[], now: Date): Counts {
  const seen = new Set<string>();
  let overdue = 0;
  for (const action of actions) {
    if (TERMINAL_ACTION.includes(action.status) || seen.has(action.id)) continue;
    seen.add(action.id);
    if (isOverdue(action.dueDate, false, now)) overdue++;
  }
  return { open: seen.size, overdue };
}

/** The server total includes actions. Preserve its task portion until the first authorized refresh. */
export function workspacePendenzenCounts(
  initialActions: ActionState[],
  actions: ActionState[],
  initial: Partial<Counts>,
  refreshedTasks: Counts | null,
  now = new Date(),
  timeZone = "Europe/Zurich",
): Counts {
  const today = startOfLocalDay(now, timeZone);
  const current = actionCounts(actions, today);
  if (refreshedTasks) {
    return { open: current.open + refreshedTasks.open, overdue: current.overdue + refreshedTasks.overdue };
  }
  if (actions === initialActions) {
    return { open: initial.open ?? current.open, overdue: initial.overdue ?? current.overdue };
  }
  const original = actionCounts(initialActions, today);
  return {
    open: current.open + Math.max(0, (initial.open ?? 0) - original.open),
    overdue: current.overdue + Math.max(0, (initial.overdue ?? 0) - original.overdue),
  };
}

export function dedupePendenzKeys(items: PendenzListItem[]): string[] {
  const seen = new Set<string>();
  const keys: string[] = [];
  for (const item of items) {
    if (seen.has(item.dedupeKey)) continue;
    seen.add(item.dedupeKey);
    keys.push(item.dedupeKey);
  }
  return keys;
}

export function countOpenPendenzen(items: PendenzListItem[]): number {
  return dedupePendenzKeys(items.filter((i) => !i.isTerminal)).length;
}

export function countOverduePendenzen(items: PendenzListItem[]): number {
  return dedupePendenzKeys(items.filter((i) => !i.isTerminal && i.isOverdue)).length;
}

export function filterPendenzen(items: PendenzListItem[], filter: PendenzListFilter, search = ""): PendenzListItem[] {
  const visible = filter === "all" ? items : items.filter((i) => !i.isTerminal);
  const query = search.trim().toLowerCase();
  if (!query) return visible;

  // Accept references pasted from printed minutes, including non-breaking dashes.
  const compact = query.replace(/[\s\u2010-\u2015-]/g, "");
  const reference = /^(?:pa|pm)?\d+$/.test(compact);
  return visible.filter((item) =>
    item.title.toLowerCase().includes(query) ||
    item.ownerLabel?.toLowerCase().includes(query) ||
    (reference && pendenzReference(item.sourceKind, item.sourceId)
      .toLowerCase().replaceAll("-", "").includes(compact)),
  );
}

export function formatOpenPendenzenCountLabel(count: number): string {
  if (count <= 0) return "Keine offenen Pendenzen";
  if (count === 1) return "1 offene Pendenz";
  return `${count} offene Pendenzen`;
}

export function mergeMeetingPendenzen(input: {
  meeting: { id: string; title: string; slug: string; meetingDate: Date };
  actions: Array<{
    id: string;
    title: string;
    description: string | null;
    expectedOutcome: string | null;
    owner: string | null;
    dueDate: Date | null;
    status: MeetingActionStatus;
    statusLabel: string;
  }>;
  tasks: Array<{
    id: string;
    title: string;
    description: string | null;
    dueAt: Date | null;
    status: TaskStatus;
    statusLabel: string;
    assigneeLabels: string[];
    contextReference: string | null;
  }>;
  now?: Date;
  timeZone?: string;
}): PendenzListItem[] {
  const now = input.now ?? new Date();
  // Meeting actions store a calendar day at UTC midnight. Tasks may carry an exact time.
  const today = startOfLocalDay(now, input.timeZone ?? "Europe/Zurich");
  const rows: PendenzListItem[] = [];

  for (const action of input.actions) {
    const terminal = TERMINAL_ACTION.includes(action.status);
    rows.push({
      dedupeKey: `massnahme:${action.id}`,
      sourceKind: "MASSNAHME",
      sourceId: action.id,
      title: action.title,
      description: action.description,
      expectedOutcome: action.expectedOutcome,
      ownerLabel: action.owner,
      deadline: action.dueDate,
      status: action.status,
      statusLabel: action.statusLabel,
      isOverdue: isOverdue(action.dueDate, terminal, today),
      isTerminal: terminal,
      meetingId: input.meeting.id,
      meetingTitle: input.meeting.title,
      meetingSlug: input.meeting.slug,
      meetingDate: input.meeting.meetingDate,
      contextReference: null,
    });
  }

  for (const task of input.tasks) {
    const terminal = TERMINAL_TASK.includes(task.status);
    const owner =
      task.assigneeLabels.length > 0 ? task.assigneeLabels.join(", ") : null;
    rows.push({
      dedupeKey: `aufgabe:${task.id}`,
      sourceKind: "AUFGABE",
      sourceId: task.id,
      title: task.title,
      description: task.description,
      expectedOutcome: null,
      ownerLabel: owner,
      deadline: task.dueAt,
      status: task.status,
      statusLabel: task.statusLabel,
      isOverdue: isOverdue(task.dueAt, terminal, now),
      isTerminal: terminal,
      meetingId: input.meeting.id,
      meetingTitle: input.meeting.title,
      meetingSlug: input.meeting.slug,
      meetingDate: input.meeting.meetingDate,
      contextReference: task.contextReference,
    });
  }

  rows.sort((a, b) => {
    if (a.isTerminal !== b.isTerminal) return a.isTerminal ? 1 : -1;
    const ad = a.deadline?.getTime() ?? Number.MAX_SAFE_INTEGER;
    const bd = b.deadline?.getTime() ?? Number.MAX_SAFE_INTEGER;
    if (ad !== bd) return ad - bd;
    return a.title.localeCompare(b.title, "de");
  });

  return rows;
}
