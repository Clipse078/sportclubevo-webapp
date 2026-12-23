"use client";

/**
 * Unified operational toolbar for /dashboard/competitions (DS-10 R1 Batch 01).
 */

import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { useCallback, useState } from "react";
import { SceSearchField } from "@/components/sce/forms/SceSearchField";
import { SwitchToggle } from "@/components/ui/SwitchToggle";
import { SceDenseToolbar } from "@/components/sce/dense";
import CompetitionsSyncButton from "./CompetitionsSyncButton";
import CompetitionsCreateButton from "./CompetitionsCreateButton";

type Props = {
  initialSearch?: string;
  initialProvider?: string;
  initialIncludeArchived?: boolean;
  canManage?: boolean;
};

export default function CompetitionsOperationalToolbar({
  initialSearch = "",
  initialProvider = "",
  initialIncludeArchived = false,
  canManage = false,
}: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [search, setSearch] = useState(initialSearch);
  const [includeArchived, setIncludeArchived] = useState(initialIncludeArchived);

  const updateParams = useCallback(
    (updates: Record<string, string | undefined>) => {
      const params = new URLSearchParams(searchParams.toString());

      for (const [key, value] of Object.entries(updates)) {
        if (value === undefined || value === "") {
          params.delete(key);
        } else {
          params.set(key, value);
        }
      }

      router.replace(`${pathname}?${params.toString()}`);
    },
    [router, pathname, searchParams],
  );

  return (
    <SceDenseToolbar data-testid="competitions-operational-toolbar">
      <div className="flex min-w-0 flex-col gap-3 xl:flex-row xl:flex-wrap xl:items-center">
        <SceSearchField
          value={search}
          onChange={(next) => {
            setSearch(next);
            updateParams({ search: next || undefined });
          }}
          placeholder="Wettkampf suchen…"
          ariaLabel="Wettkampf suchen"
          testId="competitions-search"
          shellClassName="min-w-0 flex-1 xl:max-w-sm"
        />

        <select
          value={initialProvider}
          onChange={(e) => updateParams({ provider: e.target.value || undefined })}
          className="fca-select min-h-11 min-w-0 max-w-full rounded-xl py-2 text-base sm:text-sm xl:w-auto"
          aria-label="Provider filtern"
          data-testid="competitions-provider-filter"
        >
          <option value="">Alle Provider</option>
          <option value="SFV">SFV</option>
          <option value="MANUAL">Manuell</option>
        </select>

        <SwitchToggle
          id="competitions-include-archived"
          label="Archivierte anzeigen"
          checked={includeArchived}
          onChange={(checked) => {
            setIncludeArchived(checked);
            updateParams({ includeArchived: checked ? "true" : undefined });
          }}
        />

        {(search || initialProvider || includeArchived || searchParams.get("externalSeasonId") || searchParams.get("competitionType") || searchParams.get("gender")) && (
          <button type="button" className="fca-button-secondary" onClick={() => { setSearch(""); setIncludeArchived(false); router.replace(pathname); }}>
            Filter zurücksetzen
          </button>
        )}
        {canManage ? (
          <div className="flex flex-wrap items-center gap-2 xl:ml-auto">
            <CompetitionsSyncButton />
            <CompetitionsCreateButton />
          </div>
        ) : null}
      </div>
    </SceDenseToolbar>
  );
}
