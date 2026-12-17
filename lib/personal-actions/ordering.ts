import { comparePersonalTaskKeys, personalTaskSortKey } from "@/lib/tasks/personal-ordering";
import type { PersonalAction } from "./types";

const epoch = new Date(0).toISOString();

function actionRow(action: PersonalAction, now: Date) {
  const deadline = action.dueAt ? personalTaskSortKey({
    id: action.id,
    dueAt: action.dueAt,
    status: "OPEN",
    createdAt: action.createdAt ?? epoch,
    priority: action.priority ?? "NORMAL",
  }, now) : null;
  const start = action.context?.eventStartAt;
  const event = start ? Date.parse(start) : NaN;
  return { action, deadline, event: Number.isNaN(event) ? null : event };
}

type ActionRow = ReturnType<typeof actionRow>;

function compareRows(a: ActionRow, b: ActionRow): number {
  if (a.deadline && b.deadline) {
    const diff = comparePersonalTaskKeys(a.deadline, b.deadline);
    if (diff !== 0) return diff;
  } else if (a.deadline || b.deadline) {
    return a.deadline ? -1 : 1;
  }

  // Undated actions use event start and ID, never the creation timestamp.
  if (a.event !== b.event) {
    if (a.event === null) return 1;
    if (b.event === null) return -1;
    return a.event - b.event;
  }
  return a.action.id.localeCompare(b.action.id);
}

export function comparePersonalActions(a: PersonalAction, b: PersonalAction, now: Date = new Date()): number {
  return compareRows(actionRow(a, now), actionRow(b, now));
}

export function sortPersonalActions(actions: PersonalAction[], now: Date = new Date()): PersonalAction[] {
  return actions.map(action => actionRow(action, now)).sort(compareRows).map(row => row.action);
}

export function dedupePersonalActionsById(actions: PersonalAction[]): PersonalAction[] {
  const byId = new Map<string, PersonalAction>();
  for (const action of actions) {
    if (!byId.has(action.id)) {
      byId.set(action.id, action);
    }
  }
  return [...byId.values()];
}
