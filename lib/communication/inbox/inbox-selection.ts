import { COMMUNICATION_INBOX_BULK_MAX_IDS } from "./inbox-mailbox-constants";

type Row = { id: string };

/** A cursor page may overlap the previous one if an item moved in the meantime. */
export function mergeInboxPage<T extends Row>(previous: readonly T[], page: readonly T[]) {
  const rows = new Map<string, T>();
  for (const row of previous) rows.set(row.id, row);
  for (const row of page) rows.set(row.id, row);
  return [...rows.values()];
}

export function loadedInboxSelection(rows: readonly Row[], selected: ReadonlySet<string>) {
  const result = new Set<string>();
  if (!selected.size) return result;
  for (const { id } of rows) {
    if (selected.has(id)) result.add(id);
    if (result.size === selected.size) break;
  }
  return result;
}

/** Keep manual picks, then fill free slots in visible list order on explicit request. */
export function addLoadedConversations(rows: readonly Row[], selected: ReadonlySet<string>) {
  const next = loadedInboxSelection(rows, selected);
  for (const { id } of rows) {
    if (next.size >= COMMUNICATION_INBOX_BULK_MAX_IDS) break;
    next.add(id);
  }
  return next;
}
