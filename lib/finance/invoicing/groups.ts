import type { Contact } from "./model";

export function changeGroup(
  selected: Contact[],
  matches: Contact[],
  add: boolean,
) {
  const byKey = new Map(selected.map((p) => [p.key, p]));
  for (const person of matches) {
    if (!add) byKey.delete(person.key);
    else if (!byKey.has(person.key)) byKey.set(person.key, person);
  }
  return Array.from(byKey.values());
}

export function matchesGroup(p: Contact, group: string, team: string) {
  return (
    (!group || !!p.categories?.includes(group)) &&
    (!team || !!p.teams?.some((t) => t.id === team))
  );
}
