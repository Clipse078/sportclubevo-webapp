"use client";

import { lazy, Suspense, useState } from "react";
import type { RosterMode, TeamRosterSeasonEntry } from "./TeamRosterSeasonSection";
import { useDeferredDisclosure } from "./useDeferredDisclosure";
import { allowRoutePrefetch } from "@/lib/nav/route-prefetch-policy";

const loadRoster = () => import("./TeamRosterSeasonSection");
const TeamRosterSeasonSection = lazy(() => loadRoster().catch(() => ({
  default: function Unavailable() { return <p role="alert">Saisonkader konnte nicht geladen werden. Bitte Seite neu laden.</p>; },
})));
function warmRoster() { if (allowRoutePrefetch()) void loadRoster().catch(() => undefined); }
const loadingRoster = <p role="status" className="min-h-11 text-sm text-[var(--text-2)]">Saisonkader wird geladen …</p>;

type HistoricalSeasonsProps = {
  teamId: string;
  teamAgeGroup: string | null;
  canManage: boolean;
  canManagePeople?: boolean;
  seasons: TeamRosterSeasonEntry[];
  mode?: RosterMode;
};

export function TeamHistoricalSeasonRosters({
  teamId,
  teamAgeGroup,
  canManage,
  canManagePeople = false,
  seasons,
  mode = "all",
}: HistoricalSeasonsProps) {
  const [requested, attachDisclosure, onToggle] = useDeferredDisclosure();
  const [selected, setSelected] = useState("");
  const entry = seasons.find((item) => item.id === selected) ?? seasons[0];

  if (!entry) {
    return null;
  }

  return (
    <details ref={attachDisclosure} onToggle={onToggle} className="min-w-0 rounded-2xl border border-[var(--border)] bg-white">
      <summary onPointerEnter={warmRoster} onFocus={warmRoster} className="cursor-pointer px-4 py-4 text-sm font-semibold marker:text-[var(--sce-primary)]">
        Weitere Saisons ({seasons.length})
      </summary>
      <div className="space-y-4 border-t border-[var(--border)] bg-[var(--surface-2)] p-3 sm:p-5">
        {requested ? <>
        {seasons.length > 1 && (
          <label className="flex flex-wrap items-center gap-3 text-sm font-medium">
            Saison auswählen
            <select className="min-h-11 max-w-full rounded-xl border border-[var(--border-strong)] bg-white px-3 text-base"
              value={entry.id} onChange={(event) => setSelected(event.target.value)}>
              {seasons.map((item) => (
                <option key={item.id} value={item.id}>{item.season.name} · {item.displayName}</option>
              ))}
            </select>
          </label>
        )}
        <Suspense fallback={loadingRoster}><TeamRosterSeasonSection
          key={entry.id}
          teamId={teamId}
          teamAgeGroup={teamAgeGroup}
          canManage={canManage}
          canManagePeople={canManagePeople}
          entry={entry}
          mode={mode}
        /></Suspense>
        </> : loadingRoster}
      </div>
    </details>
  );
}
