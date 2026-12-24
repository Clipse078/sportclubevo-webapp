"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { allowRoutePrefetch } from "@/lib/nav/route-prefetch-policy";
import { useRouter } from "next/navigation";
import { listOperationalRowStatus, formatListOperationalDayHeading } from "@/lib/planning-hub/list-operational";
import { SlidersHorizontal, ChevronLeft, ChevronRight } from "lucide-react";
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
import {
  applyListOperationalFilters,
  listOperationalVisibleItemCount,
  listOperationalWeekHasAnyItems,
} from "@/lib/planning-hub/list-operational";
import {
  buildPlanningHubHref,
  isPlanningHubResourceTimelinePerspective,
  preserveCalendarZeitForHeute,
  type PlanningHubUrlState,
} from "@/lib/planning-hub/planner-url";
import { pickFacilityGroupsForCategory } from "@/lib/planning-hub/resource-timeline/adaptive-lanes";
import type { FacilityGroup } from "@/components/admin/training/FacilityResourceSelector";
import type { PlanningConflictIncident } from "@/lib/planning-hub/conflict-attention";
import { WeekplannerPlanBar } from "./WeekplannerPlanBar";

const PlanningHubWeekFilters = dynamic(() => import("@/components/admin/planning-hub/PlanningHubWeekFilters"), { loading: () => <span role="status">Wird geladen…</span> });
const PlanningHubResourceScopeControl = dynamic(() => import("@/components/admin/planning-hub/PlanningHubResourceScopeControl"), { loading: () => <span role="status">Wird geladen…</span> });
import PlanningHubPlannerViewOptions from "@/components/admin/planning-hub/PlanningHubPlannerViewOptions";
const PlanningHubListeToolbar = dynamic(() => import("@/components/admin/planning-hub/PlanningHubListeToolbar"), { loading: () => <span role="status">Wird geladen…</span> });

const shortDay = new Intl.DateTimeFormat("de-CH", { weekday: "short", timeZone: "UTC" });

export type WeekPlannerWeekNav = {
  param: string;
  previousParam: string;
  nextParam: string;
  rangeLabel: string;
};

export type WeekPlannerChromeProps = {
  incidents?: PlanningConflictIncident[];
  daily?: { filteredWeek?: WeekplannerWeek; selectedDay:string|null; defaultDay:string; today:string; choose:(day:string|null)=>void };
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

function warmWeekList() {
  if (allowRoutePrefetch()) {
    void import("@/components/admin/planning-hub/PlanningHubListeView").catch(() => undefined);
  }
}

function weekHref(param: string, urlState: PlanningHubUrlState): string {
  return buildPlanningHubHref({ ...urlState, week: param });
}

export default function WeekPlannerChrome({
  daily,
  incidents,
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
  const router = useRouter();
  // Mount on first expansion, then retain the draft search and preferences.
  const [filtersMounted, setFiltersMounted] = useState(false);
  const resolvedUrlState = { ...urlState, week: weekNav.param };

  const activityNames = { alle: "", spiele: "Spiele", trainings: "Trainings", turniere: "Turniere", veranstaltungen: "Veranstaltungen" };
  const activeFilters = [
    activityNames[urlState.activity],
    urlState.team && (teamOptions.find(t => t.value === urlState.team)?.label || "Team"),
    urlState.facility && (facilityOptions.find(f => f.value === urlState.facility)?.label || "Anlage"),
    urlState.conflictsOnly && "Nur Konflikte",
    urlState.perspective === "liste" && urlState.search.trim() && "Suche",
  ].filter(Boolean);
  const listeFilteredWeek =
    week && urlState.perspective === "liste"
      ? daily?.filteredWeek ?? applyListOperationalFilters(week, {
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

  if (daily && listeFilteredWeek && week) {
    const facilities = new Map(facilityOptions.map(option=>[option.value, option.label]));
    for(const group of [...resourceTimelineCatalog?.PITCH_HALL ?? [], ...resourceTimelineCatalog?.DRESSING_ROOM ?? []]) {
      facilities.set(group.facilityId,group.facilityName);
    }
    const activeDay = listeFilteredWeek.days.find(d => d.dayKey===daily.selectedDay);
    const scopeDays = activeDay ? [activeDay] : listeFilteredWeek.days;
    let visibleCount = 0;
    let openCount = 0;
    for (const day of scopeDays) {
      visibleCount += day.items.length;
      for (const item of day.items) if (listOperationalRowStatus(item) !== "ready") openCount++;
    }
    const selectStyle = "min-h-11 min-w-0 max-w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2 text-xs font-semibold sm:max-w-44 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)]";
    const navStyle = "inline-flex size-11 shrink-0 items-center justify-center rounded-xl hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]";
    const viewStyle = "min-h-11 rounded-lg px-3 text-xs font-semibold aria-pressed:bg-[var(--sce-primary)] aria-pressed:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)]";
    return <div className="space-y-2" data-testid="weekplanner-management-chrome">
      <div data-testid="planning-hub-command-surface" className="space-y-2">
        <div data-testid="weekplanner-primary-planning-bar" className="flex flex-wrap items-center gap-1 rounded-2xl border border-[var(--border)] bg-[var(--surface)] [[data-sce-theme=white]_&]:bg-[linear-gradient(115deg,var(--surface),var(--sce-primary-light))] forced-colors:bg-none! p-2 shadow-sm lg:flex-nowrap">
          <Link href={weekHref(weekNav.previousParam,resolvedUrlState)} className={navStyle} aria-label="Vorherige Woche" data-testid="weekplanner-previous-week" prefetch={false} scroll={false}><ChevronLeft size={18}/></Link>
          <strong className="mr-2 text-sm" data-testid="weekplanner-range-label" title={weekNav.rangeLabel}>{week.weekNumberLabel}</strong>
          <Link href={buildPlanningHubHref(resolvedUrlState,{week:todayParam,day:daily.today})} onClick={()=>daily.choose(daily.today)} prefetch={false} scroll={false} data-testid="weekplanner-today" className="inline-flex min-h-11 items-center rounded-xl border border-[var(--border)] px-3 text-sm font-semibold text-[var(--sce-primary)]">Heute</Link>
          <div className="@container order-last grid min-w-0 basis-full grid-cols-4 min-[390px]:grid-cols-7 gap-0.5 lg:order-none lg:flex-1 lg:gap-2" role="group" aria-label="Tagesplanung">
            {listeFilteredWeek.days.map(d=>{
              const date = new Date(d.dayKey+"T12:00:00Z");
              return <button key={d.dayKey} type="button" onClick={()=>daily.choose(d.dayKey)}
                aria-current={d.dayKey===daily.today?"date":undefined} aria-pressed={activeDay===d}
                aria-label={formatListOperationalDayHeading(d.dayKey,"de-CH","UTC")+" · "+d.items.length+(d.items.length===1?" Aktivität":" Aktivitäten")}
                className="min-h-11 min-w-0 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)] border border-[var(--border)] py-1 text-xs hover:border-[var(--sce-primary)] aria-pressed:border-transparent aria-pressed:bg-[var(--sce-primary)] aria-pressed:text-white sm:text-sm">
                <strong>{shortDay.format(date).replace(".","")} <span className="block min-[440px]:inline">{date.getUTCDate()}</span></strong>
                <span className="block text-xs tabular-nums">{d.items.length || "–"}<span className="hidden @[46rem]:inline">{d.items.length===1?" Aktivität":d.items.length?" Aktivitäten":""}</span></span>
              </button>;
            })}
          </div>
          <Link href={weekHref(weekNav.nextParam,resolvedUrlState)} className={navStyle+" ml-auto"} aria-label="Nächste Woche" data-testid="weekplanner-next-week" prefetch={false} scroll={false}><ChevronRight size={18}/></Link>
        </div>
        <div className="flex flex-wrap items-center gap-2" data-testid="planning-hub-toolbar">
          <div className="grid w-full grid-cols-2 gap-1 min-[420px]:grid-cols-3 sm:flex sm:w-auto sm:flex-wrap sm:gap-2">
            <select className={selectStyle} aria-label="Team" value={urlState.team??""} onChange={e=>router.push(buildPlanningHubHref(resolvedUrlState,{team:e.target.value||null}),{scroll:false})}>
              <option value="">Alle Teams</option>
              {urlState.team && !teamOptions.some(t=>t.value===urlState.team) && <option value={urlState.team} disabled>Team fehlt</option>}
              {teamOptions.map(t=><option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
            <select className={selectStyle} aria-label="Aktivität" value={urlState.activity} onChange={e=>router.push(buildPlanningHubHref(resolvedUrlState,{activity:e.target.value as PlanningHubUrlState["activity"]}),{scroll:false})}>
              {Object.entries(activityNames).map(([value,name])=><option key={value} value={value}>{name||"Alle Aktivitäten"}</option>)}
            </select>
            <select className={selectStyle+" max-[419px]:col-span-2"} aria-label="Anlage" value={urlState.facility??""} onChange={e=>router.push(buildPlanningHubHref(resolvedUrlState,{facility:e.target.value||null}),{scroll:false})}>
              <option value="">Alle Anlagen</option>
              {urlState.facility && !facilities.has(urlState.facility) && <option value={urlState.facility} disabled>Anlage fehlt</option>}
              {Array.from(facilities,([id,name])=><option key={id} value={id}>{name}</option>)}
            </select>
          </div>
          {openCount>0 && <span className="flex items-center gap-1.5 text-xs font-medium"><span className="size-2 rounded-full bg-amber-500"/>{openCount} offen</span>}
          <div className="ml-auto flex rounded-xl border border-[var(--border)] bg-[var(--surface)] p-0.5" role="group" aria-label="Planung" data-testid="planning-hub-perspective">
            <button type="button" className={viewStyle} aria-pressed={!!activeDay} onClick={()=>daily.choose(activeDay?.dayKey??daily.defaultDay)}>Tagesplan</button>
            <button type="button" className={viewStyle} aria-pressed={!activeDay} data-testid="planning-hub-perspective-liste" aria-current="true"
              onPointerEnter={event => { if (event.pointerType === "mouse") warmWeekList(); }}
              onPointerDown={warmWeekList}
              onFocus={warmWeekList}
              onClick={() => daily.choose(null)}
            >Woche</button>
          </div>
          <details onToggle={event => { if (event.currentTarget.open) setFiltersMounted(true); }} className="group min-w-0 open:basis-full" data-testid="planning-hub-filter-panel">
            <summary aria-label={activeFilters.length ? "Suche und weitere Ansichten · "+activeFilters.length+" aktiv" : "Suche und weitere Ansichten"}
              title="Suche und weitere Ansichten" className={navStyle+" relative cursor-pointer border border-[var(--border)] bg-[var(--surface)]"}>
              <SlidersHorizontal size={17} aria-hidden />
              {activeFilters.length>0 && <span aria-hidden="true" className="absolute -right-1 -top-1 grid size-5 place-items-center rounded-full bg-[var(--sce-primary)] text-xs font-semibold text-white forced-colors:border">{activeFilters.length}</span>}
            </summary>
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl bg-[var(--surface)] p-2">
              {filtersMounted && <PlanningHubListeToolbar urlState={resolvedUrlState} visibleCount={visibleCount} scope={activeDay?"Tag":"Woche"} weekHasItems={listOperationalWeekHasAnyItems(week)}/>}
              <Link prefetch={false} scroll={false} href={buildPlanningHubHref(resolvedUrlState,{conflictsOnly:!urlState.conflictsOnly})} className={selectStyle+" inline-flex items-center"}>{urlState.conflictsOnly?"Konfliktfilter entfernen":"Nur Konflikte"}</Link>
              {(["spielfeld","garderobe","kalender"] as const).map(view=><Link key={view} prefetch={false} scroll={false} data-testid={"planning-hub-perspective-"+view} className={selectStyle+" inline-flex items-center capitalize"} href={buildPlanningHubHref(resolvedUrlState,{perspective:view,day:activeDay?.dayKey})}>{view}</Link>)}
              {filtersMounted && <PlanningHubPlannerViewOptions/>}
            </div>
          </details>
        </div>
        <div className="flex flex-wrap items-center gap-2 empty:hidden">
          {urlState.search && <Link prefetch={false} scroll={false} className={selectStyle+" inline-flex items-center gap-2 sm:max-w-sm"} href={buildPlanningHubHref(resolvedUrlState,{search:""})}>
            <span className="truncate">Suche · {urlState.search}</span>
            <span aria-hidden="true">×</span><span className="sr-only">Suche entfernen</span>
          </Link>}
          {urlState.conflictsOnly && <Link prefetch={false} scroll={false} className={selectStyle+" inline-flex items-center"} href={buildPlanningHubHref(resolvedUrlState,{conflictsOnly:false})}>Nur Konflikte ×</Link>}
          <WeekplannerPlanBar weekParam={weekNav.param} wochenplanPlans={wochenplanPlans} weekplannerPlans={plans} selectedPlanParam={selectedPlanParam??viewedWochenplanPlanId} materializedWeekplannerPlanId={materializedWeekplannerPlanId} canManage={canManagePlans} compact/>
          {onReviewConflicts && <PlanningHubConflictAttention incidents={incidents} week={week} incompleteCount={incompleteCount} onReviewConflicts={onReviewConflicts}/>}
        </div>
      </div>
    </div>;
  }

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
                <PlanningHubConflictAttention incidents={incidents}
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
              className="grid w-full min-w-0 max-w-full grid-cols-2 min-[390px]:flex flex-wrap rounded-xl sm:w-auto border border-[var(--border)] bg-[var(--surface-2)] p-0.5 [scrollbar-width:thin]"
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
                    "inline-flex min-h-11 flex-1 items-center justify-center rounded-lg px-1 py-2 text-[11px] sm:flex-auto sm:px-3 sm:text-sm font-semibold transition-colors duration-150 motion-reduce:transition-none",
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
            <summary className="flex min-h-11 min-w-0 cursor-pointer list-none items-center gap-2 rounded-xl bg-[var(--surface-2)] px-3 text-xs font-semibold text-[var(--foreground)] group-open:text-[var(--sce-primary)] focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]">
              <SlidersHorizontal size={16} aria-hidden className="shrink-0" />
              <span className="shrink-0">Filter{activeFilters.length ? " ("+activeFilters.length+")" : ""}</span>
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
