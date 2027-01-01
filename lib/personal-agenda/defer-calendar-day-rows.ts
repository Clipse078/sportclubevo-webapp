/**
 * Reuse the precomputed visible entries. Materialize the remaining agenda
 * entries only when the calendar day dialog actually renders them.
 * A new row snapshot gets a new cache; no cross-request or cross-tenant state.
 */
export function deferCalendarDayRows<Item, Entry extends object>(
  sortedItems: readonly Item[],
  visibleEntries: readonly Entry[],
  buildEntry: (item: Item) => Entry,
): { item: Item; readonly entry: Entry }[] {
  return sortedItems.map((item, index) => {
    let cached: Entry | undefined = visibleEntries[index];
    return {
      item,
      get entry(): Entry {
        return cached ??= buildEntry(item);
      },
    };
  });
}
