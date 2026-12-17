/** Move in list order, regardless of the order in which rows were selected. */
export function moveRankedRows<T extends { id: string }>(
  rows: T[], ids: ReadonlySet<string>, destination: number,
) {
  if (!ids.size || !Number.isInteger(destination)) return rows;
  const moving: T[] = [];
  const remaining: T[] = [];
  for (const row of rows) (ids.has(row.id) ? moving : remaining).push(row);
  if (moving.length !== ids.size) return rows;
  const start = Math.max(0, Math.min(destination, remaining.length));
  remaining.splice(start, 0, ...moving);
  return remaining.every((row, index) => row === rows[index]) ? rows : remaining;
}

export function dropPosition<T extends { id: string }>(
  rows: T[], ids: ReadonlySet<string>, from: number, to: number,
) {
  if (!rows[to] || ids.has(rows[to].id)) return -1;
  const boundary = to + Number(to > from);
  let start = boundary;
  for (let i = 0; i < boundary; i++) if (ids.has(rows[i].id)) start--;
  return start;
}
