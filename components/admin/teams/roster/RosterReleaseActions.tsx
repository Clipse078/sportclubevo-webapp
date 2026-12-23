"use client";

import { useState } from "react";
import { SelectionActions } from "@/components/sce/list-selector/SelectionActions";

type Props = {
  page: Set<string>;
  matches: Set<string>;
  selected: Set<string>;
  onChange: (next: Set<string>) => void;
  excluded: number;
  reviewing: boolean;
};

export function RosterReleaseActions({ page, matches, selected, onChange, excluded, reviewing }: Props) {
  const [allMatches, setAllMatches] = useState(false);
  const multiple = matches.size !== page.size;
  const scope = multiple && !allMatches ? page : matches;
  function apply(add: boolean) {
    const next = new Set(selected);
    for (const id of scope) {
      if (add) next.add(id);
      else next.delete(id);
    }
    onChange(next);
  }
  return (
    <div className="space-y-1 py-2">
      {multiple && (
        <select className="min-h-11 w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-base sm:w-auto sm:text-sm"
          aria-label="Umfang der Mehrfachauswahl" value={allMatches ? "matches" : "page"}
          onChange={e => setAllMatches(e.target.value === "matches")}>
          <option value="page">Diese Seite ({page.size})</option>
          <option value="matches">Alle Treffer ({matches.size})</option>
        </select>
      )}
      <SelectionActions total={scope.size} selected={[...scope].filter(id => selected.has(id)).length}
        scope={multiple && !allMatches ? "auf dieser Seite" : "alle wählbaren Treffer"}
        add={reviewing ? undefined : () => apply(true)} remove={() => apply(false)} />
      {excluded > 0 && (
        <p className="text-xs text-[var(--muted)]">{excluded} inaktiv oder archiviert · nicht wählbar</p>
      )}
    </div>
  );
}
