import type { SprintBoardCard, SprintBoardColumnKey } from "./sprint-board";

export type BoardResponse = { columns: Partial<Record<SprintBoardColumnKey, SprintBoardCard[]>> };

export function flattenBoardCards(data: BoardResponse): SprintBoardCard[] | null {
  const columns = data?.columns;
  if (!columns || !Array.isArray(columns.OPEN)) return null;
  const rows = [columns.OPEN, columns.IN_PROGRESS, columns.WAITING, columns.DONE, columns.CANCELLED];
  if (rows.some((column) => column !== undefined && !Array.isArray(column))) return null;
  return rows.flatMap((column) => column ?? []);
}
