import type { MatchSquadPlayerPresentation as Player } from "@/lib/match-squad/types";

export type SquadFilter = "ALL" | Player["presentationStatus"] | "CONFLICT";
export type SquadAction = "add" | "remove";

export function normalize(text: string) {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

export function squadMatches(query: string, filter: SquadFilter) {
  const terms = normalize(query).split(/\s+/).filter(Boolean);
  return (player: Player) => {
    if (filter === "CONFLICT" && !player.availabilityConflict) return false;
    if (filter !== "ALL" && filter !== "CONFLICT" && player.presentationStatus !== filter) return false;
    if (!terms.length) return true;
    const name = normalize(player.displayName);
    return terms.every(term => /^#?\d+$/.test(term)
      ? player.shirtNumber != null && String(player.shirtNumber) === term.replace(/^#/, "")
      : name.includes(term));
  };
}

// Release assignments and stale roster records need their own individual decisions.
export function batchEligible(row: Player, action: SquadAction) {
  if (!row.rosterEligible || row.externalRelease || row.staleRosterSelection) return false;
  return action === "remove" ? row.canRemove : row.canSelect && row.availability !== "UNAVAILABLE";
}

export function squadChange(
  selected: Player[], remaining: Player[], action: SquadAction, requested: ReadonlySet<string>,
) {
  const current = new Set(selected.map(row => row.personId));
  const changed: Player[] = [];
  for (const row of action === "add" ? remaining : selected) {
    const id = row.personId;
    if (!requested.has(id) || !batchEligible(row, action)) continue;
    if (action === "add" ? current.has(id) : !current.has(id)) continue;
    if (action === "add") current.add(id);
    else current.delete(id);
    changed.push(row);
  }
  return { changed, ids: [...current] };
}
