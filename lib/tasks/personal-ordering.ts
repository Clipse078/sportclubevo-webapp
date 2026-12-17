import { TaskStatus } from "@prisma/client";

export type PersonalOrderableTask = {
  id: string;
  dueAt: string | null;
  status: TaskStatus;
  createdAt: string;
  priority: string;
};

type UrgencyBucket = 0 | 1 | 2 | 3 | 4;

/**
 * Operational ordering for personal work:
 * 1 overdue → 2 due today/soon → 3 upcoming with deadline → 4 no deadline
 */
export function getPersonalTaskUrgencyBucket(
  task: PersonalOrderableTask,
  now: Date = new Date(),
): UrgencyBucket {
  if (
    task.status === TaskStatus.DONE ||
    task.status === TaskStatus.CANCELLED ||
    !task.dueAt
  ) {
    return task.dueAt ? 3 : 4;
  }

  const due = new Date(task.dueAt);
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 999);

  if (due < startOfToday) return 0;
  if (due <= endOfToday) return 1;

  const soonLimit = new Date(endOfToday);
  soonLimit.setDate(soonLimit.getDate() + 3);
  if (due <= soonLimit) return 2;

  return 3;
}

/** Compute dates once per row, not on every comparison of a large inbox. */
export function personalTaskSortKey(task: PersonalOrderableTask, now: Date) {
  return {
    bucket: getPersonalTaskUrgencyBucket(task, now),
    due: task.dueAt ? Date.parse(task.dueAt) : null,
    created: Date.parse(task.createdAt),
  };
}

type TaskSortKey = ReturnType<typeof personalTaskSortKey>;

export function comparePersonalTaskKeys(a: TaskSortKey, b: TaskSortKey): number {
  if (a.bucket !== b.bucket) return a.bucket - b.bucket;
  if (a.due !== null && b.due !== null && a.due !== b.due) return a.due - b.due;
  return a.created - b.created;
}

export function comparePersonalTasks(
  a: PersonalOrderableTask,
  b: PersonalOrderableTask,
  now: Date = new Date(),
): number {
  return comparePersonalTaskKeys(personalTaskSortKey(a, now), personalTaskSortKey(b, now));
}

export function sortPersonalTasks<T extends PersonalOrderableTask>(
  tasks: T[],
  now: Date = new Date(),
): T[] {
  return tasks.map(task => ({ task, key: personalTaskSortKey(task, now) }))
    .sort((a, b) => comparePersonalTaskKeys(a.key, b.key))
    .map(row => row.task);
}
