"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Search, RotateCcw } from "lucide-react";
import { cn } from "@/lib/cn";
import { buildPlanningHubHref, type PlanningHubUrlState } from "@/lib/planning-hub/planner-url";
import { planningHubFiltersActive } from "@/lib/planning-hub/list-operational";

type PlanningHubListeToolbarProps = {
  urlState: PlanningHubUrlState;
  visibleCount: number;
  scope?: "Tag" | "Woche";
  weekHasItems: boolean;
};

export default function PlanningHubListeToolbar({
  urlState,
  visibleCount,
  scope = "Woche",
  weekHasItems,
}: PlanningHubListeToolbarProps) {
  const router = useRouter();
  const [draftSearch, setDraftSearch] = useState(urlState.search);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const input = useRef<HTMLInputElement>(null);
  // A delayed search belongs only to its original week, plan and filters.
  // Include day, resource scope and time range, even when q is unchanged.
  const scopeHref = buildPlanningHubHref(urlState, { search: "" });
  const sent = useRef<string | null>(null);
  const previousScope = useRef(scopeHref);
  const [pendingSearch,setPendingSearch]=useState(false);
  const [sentSearch,setSentSearch]=useState<string|null>(null);
  const [lastUrl,setLastUrl]=useState({scope:scopeHref,search:urlState.search});
  if(lastUrl.scope!==scopeHref||lastUrl.search!==urlState.search){
    const preserve=lastUrl.scope===scopeHref&&sentSearch===urlState.search&&pendingSearch;
    setLastUrl({scope:scopeHref,search:urlState.search});
    if(!preserve){setDraftSearch(urlState.search);setPendingSearch(false);}
    setSentSearch(null);
  }

  function cancelSearch() {
    if (debounceRef.current !== null) clearTimeout(debounceRef.current);
    debounceRef.current = null;
  }

  useEffect(() => cancelSearch, []);
  useEffect(() => {
    // Receiving the previous search must not wipe a newer draft.
    if (previousScope.current !== scopeHref || sent.current !== urlState.search || debounceRef.current === null) {
      cancelSearch();
    }
    previousScope.current = scopeHref;
    sent.current = null;
  }, [scopeHref, urlState.search]);

  function commitSearch(next: string) {
    const trimmed = next.trim();
    cancelSearch();
    setPendingSearch(false);
    if (trimmed === (sent.current ?? urlState.search.trim())) return;
    sent.current = trimmed;
    setSentSearch(trimmed);
    router.replace(buildPlanningHubHref(urlState, { search: trimmed }), { scroll: false });
  }

  function scheduleCommit(next: string) {
    cancelSearch();
    setPendingSearch(true);
    debounceRef.current = setTimeout(() => commitSearch(next), 320);
  }

  const filtersActive = planningHubFiltersActive(urlState);
  const resetHref = buildPlanningHubHref(urlState, {
    activity: "alle",
    team: null,
    facility: null,
    conflictsOnly: false,
    search: "",
  });

  return (
    <div
      className="flex min-w-0 basis-full sm:flex-1 flex-wrap items-center gap-2"
      data-testid="planning-hub-liste-toolbar"
    >
      <div className="relative min-w-0 flex-1 basis-48 sm:max-w-md">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted)]"
          aria-hidden
        />
        <input
          ref={input}
          type="search"
          value={draftSearch}
          onChange={(event) => {
            const value = event.target.value;
            setDraftSearch(value);
            scheduleCommit(value);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              event.preventDefault();
              commitSearch(draftSearch);
            }
          }}
          placeholder="Team, Gegner, Anlage, Ressource …"
          className="fca-input fca-search-input min-h-11 w-full text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)]"
          aria-label="Aktivitäten durchsuchen"
          data-testid="planning-hub-liste-search"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-2)]">
        {weekHasItems ? (
          <span role="status" aria-atomic="true" data-testid="planning-hub-liste-visible-count">
            {scope} · {visibleCount} {visibleCount === 1 ? "Eintrag" : "Einträge"}
          </span>
        ) : null}
        {(filtersActive || urlState.search.trim()) && (
          <Link
            prefetch={false}
            scroll={false}
            onClick={event => {
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
              cancelSearch();
              sent.current = null;
              setSentSearch(null);
              setPendingSearch(false);
              setDraftSearch("");
              input.current?.focus({preventScroll:true});
            }}
            href={resetHref}
            className={cn(
              "inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-[var(--border)] px-2.5 py-1 font-semibold transition motion-reduce:transition-none",
              "text-[var(--text-2)] hover:bg-[var(--surface-2)]",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)]",
            )}
            title="Filter zurücksetzen"
            data-testid="planning-hub-liste-reset-filters"
          >
            <RotateCcw aria-hidden size={16} className="mr-1" />
            <span>Filter zurücksetzen</span>
          </Link>
        )}
      </div>
    </div>
  );
}
