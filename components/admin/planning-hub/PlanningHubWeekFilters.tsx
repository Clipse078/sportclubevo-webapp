"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { cn } from "@/lib/cn";
import {
  buildPlanningHubHref,
  type PlanningHubActivityFilter,
  type PlanningHubUrlState,
} from "@/lib/planning-hub/planner-url";
import {
  activityFilterToSemanticType,
  activityVisualStyle,
} from "@/lib/planning-hub/activity-visual-style";

type Option = { value: string; label: string };

type PlanningHubWeekFiltersProps = {
  urlState: PlanningHubUrlState;
  teamOptions: Option[];
  facilityOptions: Option[];
  inline?: boolean;
};

const ACTIVITY_FILTERS: { key: PlanningHubActivityFilter; label: string }[] = [
  { key: "alle", label: "Alle" },
  { key: "trainings", label: "Trainings" },
  { key: "spiele", label: "Spiele" },
  { key: "turniere", label: "Turniere" },
  { key: "veranstaltungen", label: "Veranstaltungen" },
];

export default function PlanningHubWeekFilters({
  urlState,
  teamOptions,
  facilityOptions,
  inline = false,
}: PlanningHubWeekFiltersProps) {
  const router = useRouter();
  return (
    <div
      className={inline ? "flex flex-wrap items-center gap-1.5" : "flex flex-wrap items-center gap-2 py-1.5"}
      data-testid="planning-hub-filters"
    >
      <div className="flex flex-wrap gap-1">
        {ACTIVITY_FILTERS.map((filter) => {
          const dotClass =
            filter.key === "alle"
              ? null
              : activityVisualStyle(activityFilterToSemanticType(filter.key)).filterDotClass;
          return (
            <Link
              key={filter.key}
              prefetch={false}
              scroll={false}
              aria-current={urlState.activity === filter.key ? "true" : undefined}
              href={buildPlanningHubHref(urlState, { activity: filter.key })}
              className={cn(
                "inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs font-semibold transition",
                urlState.activity === filter.key
                  ? "border-[var(--sce-primary)] bg-[var(--sce-primary-light)] text-[var(--sce-primary)]"
                  : "border-[var(--border)] text-[var(--text-2)] hover:bg-[var(--surface-2)]",
              )}
            >
              {dotClass ? (
                <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", dotClass)} aria-hidden />
              ) : null}
              {filter.label}
            </Link>
          );
        })}
      </div>

      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <label className="flex min-w-0 max-w-full items-center gap-1.5 text-xs text-[var(--text-2)]">
          <span className="font-medium">Team</span>
          <select
            className="min-h-11 min-w-0 max-w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-xs"
            value={urlState.team ?? ""}
            onChange={(event) => {
              const value = event.target.value || null;
              router.push(buildPlanningHubHref(urlState, { team: value }), { scroll: false });
            }}
          >
            <option value="">Alle</option>
            {teamOptions.map((team) => (
              <option key={team.value} value={team.value}>{team.label}</option>
            ))}
          </select>
        </label>

        <label className="flex min-w-0 max-w-full items-center gap-1.5 text-xs text-[var(--text-2)]">
          <span className="font-medium">Anlage</span>
          <select
            className="min-h-11 min-w-0 max-w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-xs"
            value={urlState.facility ?? ""}
            onChange={(event) => {
              const value = event.target.value || null;
              router.push(buildPlanningHubHref(urlState, { facility: value }), { scroll: false });
            }}
          >
            <option value="">Alle</option>
            {facilityOptions.map((facility) => (
              <option key={facility.value} value={facility.value}>{facility.label}</option>
            ))}
          </select>
        </label>

        <Link
          href={buildPlanningHubHref(urlState, { conflictsOnly: !urlState.conflictsOnly })}
          className={cn(
            "inline-flex min-h-11 items-center rounded-xl border px-2.5 py-1 text-xs font-semibold transition",
            urlState.conflictsOnly
              ? "border-rose-300 bg-rose-50 text-rose-800"
              : "border-[var(--border)] text-[var(--text-2)] hover:bg-[var(--surface-2)]",
          )}
          aria-current={urlState.conflictsOnly ? "true" : undefined}
          scroll={false}
          prefetch={false}
          data-testid="planning-hub-conflicts-only"
        >
          Nur Konflikte
        </Link>
      </div>
    </div>
  );
}
