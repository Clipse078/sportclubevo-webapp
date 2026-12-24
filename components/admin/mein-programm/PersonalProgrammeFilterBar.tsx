"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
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

  const [expanded, setExpanded] = useState(false);
  const selected = new Set(urlState.teamIds);
  const collapsed = teamIds.filter((id, index) => index < 4 || selected.has(id));
  const visibleTeams = expanded || teamIds.length <= 6 ? teamIds : collapsed;
  const missingTeams = [...new Set(urlState.teamIds)].filter((id) => !Object.hasOwn(teamLabels, id));
  const count = new Set(urlState.teamIds).size + new Set(urlState.activityKinds).size;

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
      className="flex min-w-0 flex-col gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 [[data-sce-theme=white]_&]:bg-[linear-gradient(115deg,var(--surface)_50%,var(--sce-primary-light))] forced-colors:bg-none!"
      data-testid="personal-programme-filters"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <span role="status" className="text-sm font-semibold text-[var(--foreground)]">
          {count ? `Terminfilter (${count})` : "Alle Termine"}
        </span>
        {count > 0 ? (
          <Link
            href={resetHref}
            prefetch={false}
            className="inline-flex min-h-11 items-center rounded-xl px-2 text-sm font-semibold text-[var(--sce-primary)] hover:underline focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]"
            data-testid="personal-programme-filter-reset"
          >
            Filter zurücksetzen
          </Link>
        ) : null}
      </div>
      {urlState.view === "kalender" && urlState.quelle === "alle" ? (
        <p className="text-sm text-[var(--text-2)]">Team und Aktivität filtern nur Termine. Aufgaben bleiben sichtbar.</p>
      ) : null}
      {teamIds.length > 1 || urlState.teamIds.length > 0 ? (
        <fieldset className="min-w-0 space-y-2">
          <legend className="text-sm font-semibold text-[var(--foreground)]">
            Team
          </legend>
          <div className="flex flex-wrap gap-2">
            {missingTeams.length ? (
              <button
                type="button"
                className="min-h-11 max-w-full rounded-xl border border-[var(--border)] px-3 py-2 text-sm font-semibold underline focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]"
                onClick={() => navigate({ teamIds: urlState.teamIds.filter((id) => Object.hasOwn(teamLabels, id)) })}
              >
                {missingTeams.length === 1 ? "Team nicht verfügbar" : `${missingTeams.length} Teams nicht verfügbar`} · Filter entfernen
              </button>
            ) : null}
            {teamIds.length > 6 && collapsed.length < teamIds.length ? (
              <button
                type="button"
                className="min-h-11 max-w-full rounded-xl px-3 text-sm font-semibold text-[var(--sce-primary)] underline focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]"
                aria-expanded={expanded}
                onClick={() => setExpanded((value) => !value)}
              >
                {expanded ? "Weniger Teams" : `Alle ${teamIds.length} Teams`}
              </button>
            ) : null}
            {visibleTeams.map((teamId) => {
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
                      ? "border-[var(--sce-primary)] bg-[var(--surface-2)] font-semibold text-[var(--foreground)] forced-colors:underline ring-1 ring-inset ring-[var(--sce-primary)]"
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
                    ? "border-[var(--sce-primary)] bg-[var(--surface-2)] font-semibold text-[var(--foreground)] forced-colors:underline ring-1 ring-inset ring-[var(--sce-primary)]"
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
    </div>
  );
}
