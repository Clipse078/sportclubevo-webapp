/** A delayed reply must neither displace an explicit choice nor revive a removed permission. */
export type SearchChoice = { query: string; href: string; record: boolean; index: number };

export function visibleSearchResults<Row extends { title: string; href: string; record: boolean }>(
  query: string, pages: Row[], records: Row[], choice: SearchChoice | null,
) {
  const text = query.trim().toLocaleLowerCase();
  const exact = pages.find(row => row.title.trim().toLocaleLowerCase() === text);
  const entries = exact ? [exact, ...records, ...pages.filter(row => row !== exact)] : [...records, ...pages];
  const limit = text ? 8 : 5;
  const pinned = choice?.query === query
    ? entries.find(row => row.href === choice.href && row.record === choice.record)
    : undefined;
  if (!pinned || !choice) return { results: entries.slice(0, limit), selected: 0, hasSelection: false };

  const results = entries.filter(row => row !== pinned).slice(0, limit - 1);
  const first = exact && exact !== pinned ? 1 : 0;
  const selected = Math.min(results.length, Math.max(first, choice.index));
  results.splice(selected, 0, pinned);
  return { results, selected, hasSelection: true };
}
