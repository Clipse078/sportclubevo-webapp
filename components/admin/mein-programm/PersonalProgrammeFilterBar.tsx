"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { cn } from "@/lib/cn";
import type { ProgrammeActivityKind } from "@/lib/programme-engine/types";
import { PROGRAMME_ACTIVITY_KINDS } from "@/lib/programme-engine/types";
import {
  buildMeinProgrammHref,
  type MeinProgrammUrlState,
} from "@/lib/personal-agenda/mein-programm-url";

const ACTIVITY_KIND_LABELS: Record<ProgrammeActivityKind, string> = {
  TRAINING: "Training",
  MATCH: "Spiel",
  TOURNAMENT: "Turnier",
  CLUB_EVENT: "Veranstaltung",
};

type Props = {
  urlState: MeinProgrammUrlState;
  teamLabels: Record<string, string>;
};

export default function PersonalProgrammeFilterBar({ urlState, teamLabels }: Props) {
  const router = useRouter();
  const teamIds = Object.keys(teamLabels);

  const navigate = useCallback(
    (patch: Partial<MeinProgrammUrlState>) => {
      router.push(buildMeinProgrammHref(urlState, patch));
    },
    [router, urlState],
  );

  const filtersActive =
    urlState.teamIds.length > 0 || urlState.activityKinds.length > 0;

  const resetHref = buildMeinProgrammHref(urlState, {
    teamIds: [],
    activityKinds: [],
  });

  const toggleActivityKind = (kind: ProgrammeActivityKind) => {
    const set = new Set(urlState.activityKinds);
    if (set.has(kind)) set.delete(kind);
    else set.add(kind);
    navigate({ activityKinds: [...set] });
  };

  const toggleTeam = (teamId: string) => {
    const set = new Set(urlState.teamIds);
    if (set.has(teamId)) set.delete(teamId);
    else set.add(teamId);
    navigate({ teamIds: [...set] });
  };

  return (
    <div
      className="flex min-w-0 flex-col gap-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3"
      data-testid="personal-programme-filters"
    >
      {teamIds.length > 1 ? (
        <fieldset className="min-w-0 space-y-2">
          <legend className="text-sm font-semibold text-[var(--foreground)]">
            Team
          </legend>
          <div className="flex flex-wrap gap-2">
            {teamIds.map((teamId) => {
              const active = urlState.teamIds.includes(teamId);
              return (
                <button
                  key={teamId}
                  type="button"
                  aria-pressed={active}
                  data-testid={`personal-programme-team-${teamId}`}
                  className={cn(
                    "min-h-11 min-w-0 max-w-full rounded-xl border px-3 py-2 text-sm font-medium [overflow-wrap:anywhere] motion-safe:transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)]",
                    active
                      ? "border-[var(--sce-primary)] bg-[var(--surface-2)] font-semibold text-[var(--sce-primary)] ring-1 ring-inset ring-[var(--sce-primary)]"
                      : "border-[var(--border)] text-[var(--text-2)]",
                  )}
                  onClick={() => toggleTeam(teamId)}
                >
                  {teamLabels[teamId] ?? teamId}
                </button>
              );
            })}
          </div>
        </fieldset>
      ) : null}

      <fieldset className="min-w-0 space-y-2">
        <legend className="text-sm font-semibold text-[var(--foreground)]">
          Aktivitätstyp
        </legend>
        <div className="flex flex-wrap gap-2">
          {PROGRAMME_ACTIVITY_KINDS.map((kind) => {
            const active = urlState.activityKinds.includes(kind);
            return (
              <button
                key={kind}
                type="button"
                aria-pressed={active}
                data-testid={`personal-programme-activity-type-${kind.toLowerCase()}`}
                className={cn(
                  "min-h-11 min-w-0 max-w-full rounded-xl border px-3 py-2 text-sm font-medium [overflow-wrap:anywhere] motion-safe:transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)]",
                  active
                    ? "border-[var(--sce-primary)] bg-[var(--surface-2)] font-semibold text-[var(--sce-primary)] ring-1 ring-inset ring-[var(--sce-primary)]"
                    : "border-[var(--border)] text-[var(--text-2)]",
                )}
                onClick={() => toggleActivityKind(kind)}
              >
                {ACTIVITY_KIND_LABELS[kind]}
              </button>
            );
          })}
        </div>
      </fieldset>

      {filtersActive ? (
        <Link
          href={resetHref}
          className="inline-flex min-h-11 items-center self-start rounded-xl px-2 text-sm font-semibold text-[var(--sce-primary)] hover:underline focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]"
          data-testid="personal-programme-filter-reset"
        >
          Filter zurücksetzen
        </Link>
      ) : null}
    </div>
  );
}
