import type { NavigationDomain } from "@/lib/nav/app-navigation-domains";
import { foldSearch } from "./query";
import { PERMISSIONS } from "@/lib/permissions/permissions";

export type Destination = { title: string; path: string; href: string };

/** Only pass the shell's already filtered model. Never read the full nav registry here. */
export function destinations(domains: readonly NavigationDomain[], label: (d: NavigationDomain) => string) {
  const rows: Destination[] = [];
  for (const domain of domains) {
    const group = label(domain);
    for (const item of domain.destinations) {
      rows.push({ title: item.label, href: item.href, path: group });
      for (const child of item.children ?? []) {
        rows.push({ title: child.label, href: child.href, path: group + " › " + item.label });
      }
    }
  }
  return rows.filter(row => /^\/(?!\/)/.test(row.href) && !/[\\\s]/.test(row.href));
}

export function matchDestinations(rows: Destination[], raw: string) {
  const query = foldSearch(raw.slice(0, 180));
  const tokens = query.split(" ");
  const seen = new Set<string>();
  return rows.map(row => {
    const title = foldSearch(row.title);
    const text = title + " " + foldSearch(row.path);
    const score = !query ? 0 : title === query ? 4 : title.startsWith(query) ? 3 :
      title.includes(query) ? 2 : tokens.every(token => text.includes(token)) ? 1 : -1;
    return { ...row, score };
  }).filter(row => row.score >= 0).sort((a, b) => b.score - a.score)
    .filter(row => !seen.has(row.href) && seen.add(row.href)).slice(0, 8);
}

/** Commands open existing forms only. The form reauthorizes; there is no mutation
 * or caller-supplied route. Require the same create permission and visible task module. */
export function permittedSearchActions(domains:readonly NavigationDomain[],permissionKeys:readonly string[]):Destination[]{
  if(!permissionKeys.includes(PERMISSIONS.TASKS_CREATE) ||
     !domains.some(domain=>domain.id==="club"&&domain.destinations.some(item=>item.key==="aufgaben")))return [];
  return [{title:"Aufgabe erstellen",path:"Aufgaben · Formular öffnen",href:"/dashboard/aufgaben/neu"}];
}
