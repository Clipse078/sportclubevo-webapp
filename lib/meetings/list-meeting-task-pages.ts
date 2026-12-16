import type { TaskContextType } from "@prisma/client";
import type { ContextRelatedTaskSummaryDto } from "@/lib/tasks/context-related-task-types";
import { listTasksForContext } from "@/lib/tasks/list-tasks-for-context";
import type { TaskServiceContext } from "@/lib/tasks/types";
import { PENDENZ_TASK_LIST_OPTIONS } from "./meeting-pendenzen";

/** Follow the authorized task service cursor. Never query tasks by context alone. */
export async function listMeetingTaskPages(
  ctx: TaskServiceContext,
  type: typeof TaskContextType.MEETING | typeof TaskContextType.MEETING_DECISION,
  id: string,
): Promise<ContextRelatedTaskSummaryDto[]> {
  const tasks: ContextRelatedTaskSummaryDto[] = [];
  const seen = new Set<string>();
  let cursor: string | undefined;
  for (;;) {
    const page = await listTasksForContext(ctx, type, id, {
      ...PENDENZ_TASK_LIST_OPTIONS,
      ...(cursor ? { cursor } : {}),
    });
    for (const task of page.tasks) tasks.push(task);
    if (!page.hasMore) return tasks;
    if (!page.nextCursor || seen.has(page.nextCursor)) {
      throw new Error("Meeting task pagination did not advance");
    }
    cursor = page.nextCursor;
    seen.add(cursor);
  }
}
