"use client";

import { SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/cn";
import type { WeekplannerPlanDto } from "@/lib/weekplanner/plan-types";
import type { WochenplanPlanDto } from "@/lib/wochenplan/plan-types";
import type { WeekplannerWeek } from "@/lib/weekplanner/types";
import PlanningManagementPageHeader from "@/components/admin/planning/PlanningManagementPageHeader";
import PlanningWeekNavigation from "@/components/admin/planning/PlanningWeekNavigation";
import SceActivityCreateMenu, {
  type SceActivityCreatePermissions,
} from "@/components/sce/activity-create/SceActivityCreateMenu";
import type { TrainingComposerCreateSurfaceProps } from "@/lib/training/composer/load-training-composer-create-surface-props.server";
import type { MatchComposerCreateSurfaceProps } from "@/lib/matchcenter/composer/load-match-composer-create-surface-props.server";
import type { TournamentComposerCreateSurfaceProps } from "@/lib/tournaments/composer/load-tournament-composer-create-surface-props.server";
import type { ClubEventComposerCreateSurfaceProps } from "@/lib/club-events/composer/load-club-event-composer-create-surface-props.server";
import PlanningHubConflictAttention from "@/components/admin/planning-hub/PlanningHubConflictAttention";
import PlanningHubWeekFilters from "@/components/admin/planning-hub/PlanningHubWeekFilters";
import PlanningHubListeToolbar from "@/components/admin/planning-hub/PlanningHubListeToolbar";
import {
  applyListOperationalFilters,
  listOperationalVisibleItemCount,
  listOperationalWeekHasAnyItems,
} from "@/lib/planning-hub/list-operational";
import PlanningHubPlannerViewOptions from "@/components/admin/planning-hub/PlanningHubPlannerViewOptions";
import {
  buildPlanningHubHref,
  isPlanningHubResourceTimelinePerspective,
  preserveCalendarZeitForHeute,
  type PlanningHubUrlState,
} from "@/lib/planning-hub/planner-url";
import PlanningHubResourceScopeControl from "@/components/admin/planning-hub/PlanningHubResourceScopeControl";
import { pickFacilityGroupsForCategory } from "@/lib/planning-hub/resource-timeline/adaptive-lanes";
import type { FacilityGroup } from "@/components/admin/training/FacilityResourceSelector";
import type { PlanningConflictIncident } from "@/lib/planning-hub/conflict-attention";
import { WeekplannerPlanBar } from "./WeekplannerPlanBar";

export type WeekPlannerWeekNav = {
  param: string;
  previousParam: string;
  nextParam: string;
  rangeLabel: string;
};

export type WeekPlannerChromeProps = {
  weekNav: WeekPlannerWeekNav;
  urlState: PlanningHubUrlState;
  todayParam: string;
  wochenplanPlans?: WochenplanPlanDto[];
  plans?: WeekplannerPlanDto[];
  viewedWochenplanPlanId?: string | null;
  selectedPlanParam?: string | null;
  materializedWeekplannerPlanId?: string | null;
  canManagePlans?: boolean;
  createPermissions?: SceActivityCreatePermissions;
  trainingComposer?: TrainingComposerCreateSurfaceProps | null;
  matchComposer?: MatchComposerCreateSurfaceProps | null;
  tournamentComposer?: TournamentComposerCreateSurfaceProps | null;
  clubEventComposer?: ClubEventComposerCreateSurfaceProps | null;
  teamOptions?: { value: string; label: string }[];
  facilityOptions?: { value: string; label: string }[];
  week?: WeekplannerWeek;
  incompleteCount?: number;
  onReviewConflicts?: (incidents: PlanningConflictIncident[]) => void;
  resourceTimelineCatalog?: { PITCH_HALL: FacilityGroup[]; DRESSING_ROOM: FacilityGroup[] };
  hidePlanningPageHeader?: boolean;
};

function weekHref(param: string, urlState: PlanningHubUrlState): string {
  return buildPlanningHubHref({ ...urlState, week: param });
}

export default function WeekPlannerChrome({
  weekNav,
  urlState,
  todayParam,
  wochenplanPlans = [],
  plans = [],
  viewedWochenplanPlanId = null,
  selectedPlanParam = null,
  materializedWeekplannerPlanId = null,
  canManagePlans = false,
  createPermissions,
  trainingComposer = null,
  matchComposer = null,
  tournamentComposer = null,
  clubEventComposer = null,
  teamOptions = [],
  facilityOptions = [],
  week,
  incompleteCount = 0,
  onReviewConflicts,
  resourceTimelineCatalog,
  hidePlanningPageHeader = false,
}: WeekPlannerChromeProps) {
  const resolvedUrlState = { ...urlState, week: weekNav.param };

  const activityNames = { alle: "", spiele: "Spiele", trainings: "Trainings", turniere: "Turniere", veranstaltungen: "Veranstaltungen" };
  const activeFilters = [
    activityNames[urlState.activity],
    urlState.team && (teamOptions.find(t => t.value === urlState.team)?.label || "Team"),
    urlState.facility && (facilityOptions.find(f => f.value === urlState.facility)?.label || "Anlage"),
    urlState.conflictsOnly && "Nur Konflikte",
  ].filter(Boolean);
  const listeFilteredWeek =
    week && urlState.perspective === "liste"
      ? applyListOperationalFilters(week, {
          activity: resolvedUrlState.activity,
          team: resolvedUrlState.team,
          facility: resolvedUrlState.facility,
          conflictsOnly: resolvedUrlState.conflictsOnly,
          search: resolvedUrlState.search,
        })
      : null;

  const resourceScopeFacilityGroups =
    urlState.perspective === "spielfeld"
      ? pickFacilityGroupsForCategory(resourceTimelineCatalog ?? { PITCH_HALL: [], DRESSING_ROOM: [] }, "pitch")
      : urlState.perspective === "garderobe"
        ? pickFacilityGroupsForCategory(resourceTimelineCatalog ?? { PITCH_HALL: [], DRESSING_ROOM: [] }, "dressing")
        : [];

  const todayHref = buildPlanningHubHref(resolvedUrlState, {
    week: todayParam,
    calendarZeit: preserveCalendarZeitForHeute(resolvedUrlState.calendarZeit),
  });

  return (
    <div className="w-full space-y-3" data-testid="weekplanner-management-chrome">
      {hidePlanningPageHeader ? null : (
        <PlanningManagementPageHeader
          breadcrumbLeaf="Wochenplaner"
          title="Wochenplaner"
          subtitle="Zentrale Wochenplanung und operative Übersicht über Trainings, Spiele, Turniere und Veranstaltungen."
          subtitleTestId="weekplanner-header-subtitle"
          actions={
            createPermissions ? (
              <SceActivityCreateMenu
                permissions={createPermissions}
                trainingComposer={trainingComposer}
                matchComposer={matchComposer}
                tournamentComposer={tournamentComposer}
                clubEventComposer={clubEventComposer}
                plannerUrlState={resolvedUrlState}
                reconcilePlanningHub
              />
            ) : null
          }
        />
      )}

      <div
        className="space-y-2 rounded-2xl border border-[var(--sce-surface-border)] bg-[var(--surface)] p-2 shadow-sm sm:px-4 sm:py-3"
        data-testid="planning-hub-command-surface"
      >
        <div
          className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1"
          data-testid="weekplanner-primary-planning-bar"
        >
          <PlanningWeekNavigation
            rangeLabel={weekNav.rangeLabel}
            previousWeekHref={weekHref(weekNav.previousParam, resolvedUrlState)}
            nextWeekHref={weekHref(weekNav.nextParam, resolvedUrlState)}
            todayHref={todayHref}
          />
          <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
            <WeekplannerPlanBar
              weekParam={weekNav.param}
              wochenplanPlans={wochenplanPlans}
              weekplannerPlans={plans}
              selectedPlanParam={selectedPlanParam ?? viewedWochenplanPlanId}
              materializedWeekplannerPlanId={materializedWeekplannerPlanId}
              canManage={canManagePlans}
              compact
            />
            {week && onReviewConflicts ? (
              <div className="min-w-0" data-testid="weekplanner-conflict-context">
                <PlanningHubConflictAttention
                  week={week}
                  incompleteCount={incompleteCount}
                  onReviewConflicts={onReviewConflicts}
                />
              </div>
            ) : null}
          </div>
        </div>

        <div
          className="flex flex-col gap-2 lg:flex-row lg:flex-wrap lg:items-center"
          data-testid="planning-hub-toolbar"
        >
          <div className="flex min-w-0 flex-col gap-2 lg:flex-row lg:items-center">
            <div
              className="inline-flex w-full max-w-full shrink-0 overflow-x-auto rounded-xl sm:w-auto border border-[var(--border)] bg-[var(--surface-2)] p-0.5 [scrollbar-width:thin]"
              role="group"
              aria-label="Ansicht"
              data-testid="planning-hub-perspective"
            >
            {(
              [
                ["liste", "Liste"],
                ["spielfeld", "Spielfeld"],
                ["garderobe", "Garderobe"],
                ["kalender", "Kalender"],
              ] as const
            ).map(([perspective, label]) => {
              const active = urlState.perspective === perspective;
              return (
                <Link
                  key={perspective}
                  scroll={false}
                  prefetch={false}
                  href={buildPlanningHubHref(resolvedUrlState, { perspective })}
                  data-testid={`planning-hub-perspective-${perspective}`}
                  aria-current={active ? "true" : undefined}
                  className={cn(
                    "inline-flex min-h-11 flex-1 items-center justify-center rounded-lg px-1 py-2 text-[11px] sm:flex-none sm:px-3 sm:text-sm font-semibold transition-colors duration-150",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)] focus-visible:ring-offset-1",
                    active
                      ? "bg-[var(--sce-primary)] text-white shadow-sm"
                      : "text-[var(--text-2)] hover:text-[var(--foreground)]",
                  )}
                >
                  {label}
                </Link>
              );
            })}
          </div>

          {isPlanningHubResourceTimelinePerspective(urlState.perspective) &&
          resourceScopeFacilityGroups.length > 0 ? (
            <div className="min-w-0 flex-1">
              <PlanningHubResourceScopeControl
                urlState={resolvedUrlState}
                facilityGroups={resourceScopeFacilityGroups}
                perspectiveLabel={
                  urlState.perspective === "garderobe" ? "Garderoben" : "Spielfelder"
                }
              />
            </div>
          ) : null}
          </div>
        </div>

        <div
          className="flex min-w-0 flex-wrap items-center gap-2 lg:flex-1"
          data-testid="planning-hub-filter-panel"
        >
          {urlState.perspective === "liste" && week ? (
            <PlanningHubListeToolbar
              urlState={resolvedUrlState}
              visibleCount={listeFilteredWeek ? listOperationalVisibleItemCount(listeFilteredWeek) : 0}
              weekHasItems={listOperationalWeekHasAnyItems(week)}
            />
          ) : null}
          <details key={urlState.perspective} className="group min-w-0 flex-1 open:basis-full">
            <summary className="flex min-h-11 min-w-0 cursor-pointer list-none items-center gap-2 rounded-xl bg-[var(--surface-2)] px-3 text-xs font-semibold text-[var(--foreground)] group-open:text-[var(--sce-primary)]">
              <SlidersHorizontal size={16} aria-hidden className="shrink-0" />
              Filter
              {activeFilters.length > 0 && <span className="truncate text-[var(--sce-primary)]">{activeFilters.join(" · ")}</span>}
            </summary>
            <div className="pt-2">
            <PlanningHubWeekFilters
              urlState={resolvedUrlState}
              teamOptions={teamOptions}
              facilityOptions={facilityOptions}
              inline
            />
            </div>
          </details>
          <PlanningHubPlannerViewOptions className="ml-auto min-h-11" />
        </div>
      </div>
    </div>
  );
}
