"use client";

import Link from "next/link";
import { buildSelectedTrainingTeamHref } from "@/lib/training/management-navigation";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

type Props = {
  resetHref: string;
  teamValue: string | undefined;
  statusValue: string | undefined;
  archived?: boolean;
  searching?: boolean;
  teamOptions: { id: string; label: string }[];
  teamHrefByValue: Record<string, string>;
  statusHrefByValue: Record<string, string>;
};

const selector = "fca-input block w-full min-w-0 max-w-full min-h-11 text-sm focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]";

export default function TrainingManagementFilterRail({
  resetHref,
  teamValue,
  statusValue,
  archived = false,
  searching = false,
  teamOptions,
  teamHrefByValue,
  statusHrefByValue,
}: Props) {
  const router = useRouter();
  const [pending, transition] = useTransition();
  const team = teamValue ?? "";
  const missing = Boolean(team) && !teamOptions.some(option => option.id === team);
  const status = statusValue || (archived ? "ALL" : "");
  const count = Number(searching) + Number(Boolean(team)) + Number(Boolean(status));

  function navigate(href?: string) {
    if (!pending && href) transition(() => router.replace(href, { scroll: false }));
  }

  return (
    <section
      className="min-w-0 rounded-xl border border-[var(--sce-surface-border)] bg-[var(--sce-surface-standard)] p-3 shadow-[var(--sce-surface-shadow)] sm:col-span-2 min-[105rem]:col-span-1 [[data-sce-theme=white]_&]:bg-[linear-gradient(115deg,var(--surface),var(--sce-primary-light))] forced-colors:bg-none!"
      aria-label="Filter"
      aria-busy={pending}
      data-testid="training-filter-rail"
    >
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-2">
        <h3 className="text-sm font-semibold text-[var(--foreground)]">Filter ({count})</h3>
        {count > 0 && (
          <Link
            prefetch={false}
            href={resetHref}
            className="inline-flex min-h-11 items-center rounded-lg text-sm font-medium text-[var(--sce-primary)] hover:underline focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]"
            data-testid="training-filter-reset"
          >
            Zurücksetzen
          </Link>
        )}
      </div>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2 min-[105rem]:grid-cols-1">
        <label className="block min-w-0 space-y-1">
          <span className="text-xs font-medium text-[var(--text-2)]">Team</span>
          <select
            className={selector}
            value={team}
            disabled={pending}
            onChange={e => navigate(buildSelectedTrainingTeamHref(teamHrefByValue[""] ?? "", e.target.value))}
            aria-label="Team filtern"
            data-testid="training-team-filter"
          >
            <option value="">Alle Teams</option>
            {missing && <option value={team} disabled>Team nicht verfügbar</option>}
            {teamOptions.map(option => (
              <option key={option.id} value={option.id}>{option.label}</option>
            ))}
          </select>
        </label>
        <label className="block min-w-0 space-y-1">
          <span className="text-xs font-medium text-[var(--text-2)]">Teamstatus</span>
          <select
            className={selector}
            value={status}
            disabled={pending}
            onChange={e => navigate(statusHrefByValue[e.target.value])}
            aria-label="Status filtern"
            data-testid="training-status-filter"
          >
            <option value="">Alle ohne Archiv</option>
            <option value="ALL">Alle inkl. Archiv</option>
            <option value="ACTIVE">Aktiv</option>
            <option value="INACTIVE">Inaktiv</option>
            <option value="ARCHIVED">Archiviert</option>
          </select>
        </label>
      </div>
      {archived && (status === "ACTIVE" || status === "INACTIVE") && (
        <p className="mt-2 text-xs text-[var(--text-2)]">Inkl. archivierter Serien dieser Teams</p>
      )}
    </section>
  );
}
