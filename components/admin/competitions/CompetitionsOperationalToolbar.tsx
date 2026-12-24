"use client";

/**
 * Unified operational toolbar for /dashboard/competitions (DS-10 R1 Batch 01).
 */

import { useSearchParams, usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { competitionDirectoryFilters, COMPETITION_TYPE_LABELS, GENDER_LABELS } from "@/lib/competitions/directory-filters";
import { SceSearchField } from "@/components/sce/forms/SceSearchField";
import { SwitchToggle } from "@/components/ui/SwitchToggle";
import { SceDenseToolbar } from "@/components/sce/dense";
import CompetitionsSyncButton from "./CompetitionsSyncButton";
import CompetitionsCreateButton from "./CompetitionsCreateButton";

type Props = {
  initialSearch?: string;
  initialProvider?: string;
  initialIncludeArchived?: boolean;
  onDebounce: (waiting:boolean) => void;
  onFilter: (href:string) => void;
  canSync?: boolean;
  canManage?: boolean;
};

export default function CompetitionsOperationalToolbar({
  initialSearch = "",
  initialProvider = "",
  initialIncludeArchived = false,
  onDebounce,
  onFilter,
  canManage = false,
  canSync = false,
}: Props) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [search, setSearch] = useState(initialSearch);
  const [includeArchived, setIncludeArchived] = useState(initialIncludeArchived);

  const [provider, setProvider] = useState(initialProvider);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchInput = "competitions-directory-search";

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  useEffect(() => {
    function restore() {
      if (timer.current) clearTimeout(timer.current);
      onDebounce(false);
      const url = new URLSearchParams(window.location.search);
      setSearch(url.get("search") ?? "");
      setProvider(url.get("provider") ?? "");
      setIncludeArchived(url.get("includeArchived") === "true");
    }
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [onDebounce]);

  function updateParams(text: string, source: string, archived: boolean, debounce = false) {
    if (timer.current) clearTimeout(timer.current);
    const query = new URLSearchParams(searchParams.toString());
    query.delete("page");
    for (const [key, value] of Object.entries({
      search: text.trim(), provider: source, includeArchived: archived ? "true" : "",
    })) {
      if (value) query.set(key, value);
      else query.delete(key);
    }
    onDebounce(debounce);
    const apply = () => {
      timer.current = null;
      onDebounce(false);
      onFilter(query.size ? pathname + "?" + query : pathname);
    };
    if (debounce) timer.current = setTimeout(apply, 250);
    else apply();
  }

  // Deep links can narrow the result even when the toolbar controls are empty.
  const linked = competitionDirectoryFilters(searchParams.get("externalSeasonId"),
    searchParams.get("competitionType"), searchParams.get("gender"));
  const labels = [
    linked.externalSeasonId && "Saison " + linked.externalSeasonId,
    linked.competitionType && COMPETITION_TYPE_LABELS[linked.competitionType],
    linked.gender && GENDER_LABELS[linked.gender],
  ].filter(Boolean);
  const filterCount = [search.trim(), provider, includeArchived].filter(Boolean).length + labels.length;

  return (
    <SceDenseToolbar data-testid="competitions-operational-toolbar"
      className="motion-reduce:[&_[role=switch]]:transition-none motion-reduce:[&_[role=switch]_span]:transition-none"
      footer={labels.length > 0 ? (
        <p className="text-sm text-[var(--text-2)]">
          Weitere Filter <span className="font-medium text-[var(--foreground)]">{labels.join(" · ")}</span>
        </p>
      ) : null}
    >
      <div className="flex min-w-0 flex-col gap-3 md:flex-row md:flex-wrap md:items-center">
        <SceSearchField
          id={searchInput}
          value={search}
          onChange={(next) => {
            setSearch(next);
            updateParams(next, provider, includeArchived, Boolean(next));
          }}
          placeholder="Wettkampf suchen…"
          ariaLabel="Wettkampf suchen"
          testId="competitions-search"
          className="min-h-11 placeholder:text-[var(--text-2)]!"
          shellClassName="min-w-0 md:basis-56 md:max-w-sm"
        />

        <select
          value={provider}
          onChange={(e) => {
            setProvider(e.target.value);
            updateParams(search, e.target.value, includeArchived);
          }}
          className="fca-select min-h-11 min-w-0 max-w-full rounded-xl py-2 text-base sm:text-sm md:w-auto!"
          aria-label="Anbieter filtern"
          data-testid="competitions-provider-filter"
        >
          <option value="">Alle Anbieter</option>
          {provider && !["SFV","MANUAL"].includes(provider) && <option value={provider}>{provider}</option>}
          <option value="SFV">SFV</option>
          <option value="MANUAL">Manuell</option>
        </select>

        <SwitchToggle
          id="competitions-include-archived"
          label="Archivierte anzeigen"
          checked={includeArchived}
          onChange={(checked) => {
            setIncludeArchived(checked);
            updateParams(search, provider, checked);
          }}
        />

        {filterCount > 0 && (
          <button type="button" className="fca-button-secondary min-h-11 max-w-full h-auto! whitespace-normal! py-2!" onClick={() => {
            if (timer.current) clearTimeout(timer.current);
            setSearch("");
            setProvider("");
            setIncludeArchived(false);
            onDebounce(false);
            const rest = new URLSearchParams(searchParams.toString());
            for (const key of ["page","search","provider","includeArchived","externalSeasonId","competitionType","gender"]) rest.delete(key);
            onFilter(rest.size ? pathname+"?"+rest : pathname);
            document.getElementById(searchInput)?.focus();
          }}>
            Filter zurücksetzen ({filterCount})
          </button>
        )}
        {canManage ? (
          <div className="flex flex-wrap items-center gap-2 md:ml-auto">
            {canSync ? <CompetitionsSyncButton /> : null}
            <CompetitionsCreateButton />
          </div>
        ) : null}
      </div>
    </SceDenseToolbar>
  );
}
