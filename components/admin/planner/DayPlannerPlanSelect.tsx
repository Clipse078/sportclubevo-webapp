"use client";

/**
 * components/admin/planner/DayPlannerPlanSelect.tsx
 *
 * DAYPLANNER-01A — the compact "[Standardplan ▼]" plan variant selector for
 * the Day Planning header (product spec's premium day header layout).
 *
 * Reuses the EXACT same WeekplannerPlan architecture as
 * WeekplannerPlanBar.tsx (same plans list, same "" = Standardplan
 * sentinel) — just a leaner, day-header-sized control with no inline
 * create/rename/archive/delete affordances. Full plan lifecycle management
 * stays on Wochenplanner (linked below) to avoid a second plan-management
 * UI; Day Planning only ever *selects* an existing plan and (per
 * DAYPLANNER-01A scope) edits its overrides.
 */

import Link from "next/link";
import { useCallback } from "react";
import { useRouter } from "next/navigation";
import type { WeekplannerPlanDto } from "@/lib/weekplanner/plan-types";

const STANDARDPLAN_VALUE = "";

type Props = {
  dayParam: string;
  weekParam: string;
  plans: WeekplannerPlanDto[];
  activePlanId: string | null;
  canManagePlans?: boolean;
};

function buildDayHref(dayParam: string, planId: string | null): string {
  const params = new URLSearchParams({ day: dayParam });
  if (planId) params.set("plan", planId);
  return `/dashboard/planner/day?${params.toString()}`;
}

export function DayPlannerPlanSelect({ dayParam, weekParam, plans, activePlanId, canManagePlans = false }: Props) {
  const router = useRouter();

  const handleSelect = useCallback(
    (value: string) => {
      router.push(buildDayHref(dayParam, value || null));
    },
    [router, dayParam],
  );

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2" data-testid="dayplanner-plan-bar">
      <label htmlFor="dayplanner-plan-select" className="sr-only">
        Tagesplan-Variante
      </label>
      <select
        id="dayplanner-plan-select"
        name="dayplannerPlan"
        data-testid="dayplanner-plan-select"
        value={activePlanId ?? STANDARDPLAN_VALUE}
        onChange={(e) => handleSelect(e.target.value)}
        className="fca-select min-h-11 w-full min-w-0 max-w-full rounded-xl px-3 text-base font-medium sm:w-auto sm:max-w-72 sm:text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)]"
      >
        <option value={STANDARDPLAN_VALUE}>Standardplan</option>
        {plans.map((plan) => (
          <option key={plan.id} value={plan.id}>
            {plan.name}
          </option>
        ))}
      </select>

      {canManagePlans && plans.length === 0 && (
        <Link
          prefetch={false}
          href={`/dashboard/planner/week?week=${encodeURIComponent(weekParam)}`}
          className="inline-flex min-h-11 min-w-0 items-center rounded-xl px-1 text-sm font-semibold text-[var(--sce-primary)] hover:underline focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]"
          data-testid="dayplanner-manage-plans-link"
        >
          Alternativplan im Wochenplaner erstellen
        </Link>
      )}
    </div>
  );
}
