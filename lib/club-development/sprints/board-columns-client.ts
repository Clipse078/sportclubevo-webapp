import type { SprintBoardCard, SprintBoardColumnKey } from "./sprint-board";

export type BoardResponse = { columns: Partial<Record<SprintBoardColumnKey, SprintBoardCard[]>> };

export function flattenBoardCards(data: BoardResponse): SprintBoardCard[] | null {
  const columns = data?.columns;
  if (!columns || !Array.isArray(columns.OPEN)) return null;
  const rows = [columns.OPEN, columns.IN_PROGRESS, columns.WAITING, columns.DONE, columns.CANCELLED];
  if (rows.some((column) => column !== undefined && !Array.isArray(column))) return null;
  return rows.flatMap((column) => column ?? []);
}

/** Reconcile a refreshed board in one pass while preserving bulk move order. */
export function retainPhaseSelection(
  previous: Set<string>,
  rows: readonly Pick<SprintBoardCard, "taskId" | "status">[],
): Set<string> {
  if (!previous.size) return previous;
  const retained = new Set<string>();
  for (const row of rows) {
    if (previous.has(row.taskId) && row.status !== "DONE" && row.status !== "CANCELLED") {
      retained.add(row.taskId);
      if (retained.size === previous.size) return previous;
    }
  }
  return new Set([...previous].filter((id) => retained.has(id)));
}
