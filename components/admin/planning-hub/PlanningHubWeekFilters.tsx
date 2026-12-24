"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useRef } from "react";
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
  const allActivities = useRef<HTMLAnchorElement>(null);
  const filtered = urlState.activity !== "alle" || urlState.team || urlState.facility || urlState.conflictsOnly;
  return (
    <div
      className={inline ? "flex flex-wrap items-center gap-1.5" : "flex flex-wrap items-center gap-2 py-1.5"}
      data-testid="planning-hub-filters"
    >
      <div className="flex min-w-0 flex-wrap gap-1" role="group" aria-label="Aktivität">
        {ACTIVITY_FILTERS.map((filter) => {
          const dotClass =
            filter.key === "alle"
              ? null
              : activityVisualStyle(activityFilterToSemanticType(filter.key)).filterDotClass;
          return (
            <Link
              key={filter.key}
              ref={filter.key==="alle" ? allActivities : undefined}
              prefetch={false}
              scroll={false}
              aria-current={urlState.activity === filter.key ? "true" : undefined}
              href={buildPlanningHubHref(urlState, { activity: filter.key })}
              className={cn(
                "inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs font-semibold transition motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)]",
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
            className="min-h-11 min-w-0 max-w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-xs focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]"
            value={urlState.team ?? ""}
            onChange={(event) => {
              const value = event.target.value || null;
              router.push(buildPlanningHubHref(urlState, { team: value }), { scroll: false });
            }}
          >
            <option value="">Alle</option>
            {urlState.team && !teamOptions.some(option=>option.value===urlState.team) &&
              <option value={urlState.team} disabled>Team fehlt</option>}
            {teamOptions.map((team) => (
              <option key={team.value} value={team.value}>{team.label}</option>
            ))}
          </select>
        </label>

        <label className="flex min-w-0 max-w-full items-center gap-1.5 text-xs text-[var(--text-2)]">
          <span className="font-medium">Anlage</span>
          <select
            className="min-h-11 min-w-0 max-w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-xs focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]"
            value={urlState.facility ?? ""}
            onChange={(event) => {
              const value = event.target.value || null;
              router.push(buildPlanningHubHref(urlState, { facility: value }), { scroll: false });
            }}
          >
            <option value="">Alle</option>
            {urlState.facility && !facilityOptions.some(option=>option.value===urlState.facility) &&
              <option value={urlState.facility} disabled>Anlage fehlt</option>}
            {facilityOptions.map((facility) => (
              <option key={facility.value} value={facility.value}>{facility.label}</option>
            ))}
          </select>
        </label>

        <Link
          href={buildPlanningHubHref(urlState, { conflictsOnly: !urlState.conflictsOnly })}
          className={cn(
            "inline-flex min-h-11 items-center rounded-xl border px-2.5 py-1 text-xs font-semibold transition motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)]",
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
        {urlState.perspective !== "liste" && filtered && <Link
          href={buildPlanningHubHref(urlState,{activity:"alle",team:null,facility:null,conflictsOnly:false})}
          prefetch={false} scroll={false}
          onClick={event=>{
            if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && event.button===0) allActivities.current?.focus({preventScroll:true});
          }}
          className="inline-flex min-h-11 items-center rounded-xl px-2 text-xs font-semibold text-[var(--sce-primary)] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]"
        >Filter zurücksetzen</Link>}
      </div>
    </div>
  );
}
