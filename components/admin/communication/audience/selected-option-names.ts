/** Keep selection order and the first matching option, including for restored drafts. */
export function selectedOptionNames(ids: readonly string[], options: readonly { id: string; name: string }[]) {
  if (!ids.length) return [];
  const names = new Map<string, string>();
  for (const option of options) {
    if (!names.has(option.id)) names.set(option.id, option.name);
  }
  return ids.map(id => names.get(id)).filter((name): name is string => Boolean(name));
}
