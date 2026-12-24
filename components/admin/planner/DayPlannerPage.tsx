import Link from "next/link";
import { PitchGlyph } from "@/components/design-system/icons/PitchGlyph";
import { MatchSceIcon, TrainingSceIcon } from "@/components/icons/domain-sce-icon-components";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  DoorOpen,
  Info,
  MapPin,
  Calendar,
  Trophy } from "lucide-react";
import { cn } from "@/lib/cn";
import { SectionCard } from "@/components/ui/page/SectionCard";
import { EmptyState } from "@/components/ui/page/EmptyState";
import type { WeekplannerDay, WeekplannerItem, WeekplannerResourceRef } from "@/lib/weekplanner/types";
import {
  weekplannerConflictBadgeTitle,
  weekplannerConflictSummaryLine } from "@/lib/weekplanner/conflict-presenters";
import { toWeekplannerPlanActivityType, type WeekplannerPlanDto } from "@/lib/weekplanner/plan-types";
import { planOverrideKey } from "@/lib/weekplanner/plan-override-key";
import { DayPlannerPlanSelect } from "./DayPlannerPlanSelect";
import {
  WeekplannerAllocationOverrideEditor,
  type WeekplannerOverrideRow } from "./WeekplannerAllocationOverrideEditor";
import { WeekplannerActivityTimeOverrideEditor } from "./WeekplannerActivityTimeOverrideEditor";
import { WeekplannerActivityOverridePanel } from "./WeekplannerActivityOverridePanel";
import { WeekplannerOverridePanelProvider } from "./WeekplannerOverridePanelContext";
import type { FacilityGroup } from "@/components/admin/training/FacilityResourceSelector";

/**
 * DAYPLANNER-01A — Canonical Day Planning foundation.
 *
 * Day Planning is a ONE-DAY operational projection of the exact same
 * effective planning state Weekplanner already resolves — see
 * lib/weekplanner/queries.ts#getWeekplannerDay's doc comment. This
 * component therefore reuses the identical WeekplannerItem/WeekplannerDay
 * read model, the identical WeekplannerPlan architecture (plan selection,
 * "override by presence" semantics), and — where an alternative plan is
 * selected and the caller can manage plans — the EXACT SAME override
 * editors already used by Wochenplanner (WeekplannerActivityTimeOverride-
 * Editor / WeekplannerAllocationOverrideEditor). No second override editor,
 * no second conflict engine, no DayPlanner-specific persistence.
 *
 * Deliberately NOT "Weekplanner squeezed into one column": a single
 * chronological time-anchored timeline, restrained type labels, no
 * oversized cards, no KPI blocks.
 */

type OverrideEditingContext = {
  planId: string;
  planName: string;
  overridesByKey: Record<string, WeekplannerOverrideRow[]>;
  facilityGroupsByAllocationGroup: { PITCH_HALL: FacilityGroup[]; DRESSING_ROOM: FacilityGroup[] };
};

type DayPlannerPageProps = {
  day: WeekplannerDay;
  /** "YYYY-MM-DD" — the currently viewed day. */
  dayParam: string;
  previousParam: string;
  nextParam: string;
  /** "YYYY-MM-DD" that resolves to today (Europe/Zurich) — powers "Heute". */
  todayParam: string;
  /** Monday "YYYY-MM-DD" of the week containing `dayParam` — plans are week-scoped; also used for the "manage plans" deep-link. */
  weekParam: string;
  weekDays?: readonly string[];
  planUnavailable?: boolean;
  locale?: string;
  timezone?: string;
  plans?: WeekplannerPlanDto[];
  activePlanId?: string | null;
  canManagePlans?: boolean;
  overrideEditing?: OverrideEditingContext;
};

const TYPE_META: Record<WeekplannerItem["type"], { label: string; badgeClass: string; icon: typeof TrainingSceIcon }> = {
  TRAINING: { label: "Training", badgeClass: "border-emerald-200 bg-emerald-50 text-emerald-800", icon: TrainingSceIcon },
  MATCH: { label: "Match", badgeClass: "border-blue-200 bg-blue-50 text-blue-700", icon: MatchSceIcon },
  TOURNAMENT: { label: "Turnier", badgeClass: "border-amber-200 bg-amber-50 text-amber-800", icon: Trophy },
  VERANSTALTUNG: { label: "Veranstaltung", badgeClass: "border-violet-200 bg-violet-50 text-violet-700", icon: Calendar } };

function dayHref(dayParam: string, planId?: string | null): string {
  const params = new URLSearchParams({ day: dayParam });
  if (planId) params.set("plan", planId);
  return `/dashboard/planner/day?${params.toString()}`;
}

function formatTimeRange(startAt: Date, endAt: Date, clock: Intl.DateTimeFormat): string {
  const start = clock.format(startAt);
  const end = clock.format(endAt);
  return start === end ? start : `${start} – ${end}`;
}

// The day key is already local to the tenant. Format the civil date without shifting it again.
function formatDayHeading(dayKey: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC" }).format(new Date(`${dayKey}T12:00:00.000Z`));
}

function isToday(dayKey: string, todayParam: string): boolean {
  return dayKey === todayParam;
}

function activityIdOf(item: WeekplannerItem): string {
  return item.type === "TRAINING" ? item.trainingSessionId : item.eventId;
}

function isItemOverridden(item: WeekplannerItem): boolean {
  const resourceOverridden =
    item.pitchOverridden ||
    item.dressingRoomOverridden ||
    (item.type === "TOURNAMENT" && item.participantAllocations.some((p) => p.dressingRoomOverridden));
  return item.timeOverridden || resourceOverridden;
}

function toStandardplanRows(
  refs: WeekplannerResourceRef[],
): { facilityResourceId: string; facilityResourceName: string; facilityResourceCode: string }[] {
  return refs.map((ref) => ({
    facilityResourceId: ref.facilityResourceId,
    facilityResourceName: ref.name,
    facilityResourceCode: ref.code }));
}

function ResourceChips({
  icon: Icon,
  refs,
  emptyLabel,
  overridden }: {
  icon: typeof MapPin | typeof PitchGlyph;
  refs: WeekplannerResourceRef[];
  emptyLabel?: string;
  overridden?: boolean;
}) {
  if (refs.length === 0) {
    return emptyLabel ? (
      <span className="inline-flex max-w-full items-center gap-1 text-[11px] text-[var(--text-2)]">
        <Icon className="h-3 w-3 shrink-0" />
        {emptyLabel}
      </span>
    ) : null;
  }

  return (
    <div className="flex flex-wrap items-center gap-1">
      {refs.map((ref) => (
        <span
          key={ref.facilityResourceId}
          className={cn(
            "inline-flex min-w-0 max-w-full items-center gap-1 rounded-xl border px-2 py-0.5 text-[11px] font-medium",
            overridden ? "border-blue-200 bg-blue-50 text-blue-700" : "border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-2)]",
          )}
          title={ref.facilityName}
        >
          <Icon className="h-3 w-3 shrink-0" />
          <span className="min-w-0 [overflow-wrap:anywhere]">{ref.name}</span>
        </span>
      ))}
    </div>
  );
}

function ConflictBadge({
  item,
  locale,
  timezone }: {
  item: WeekplannerItem;
  locale: string;
  timezone: string;
}) {
  if (item.conflicts.length === 0) return null;
  const primary = item.conflicts[0];
  const line = weekplannerConflictSummaryLine(primary, locale, timezone);
  const title = weekplannerConflictBadgeTitle(item.conflicts, locale, timezone);

  return (
    <div
      className="mt-2 inline-flex max-w-full items-center gap-1.5 rounded-md border border-[color-mix(in_srgb,var(--warning)_35%,transparent)] bg-[color-mix(in_srgb,var(--warning)_12%,var(--surface))] px-2.5 py-1 text-[11px] font-medium text-[var(--foreground)]"
      title={title}
      data-testid="dayplanner-conflict-badge"
    >
      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[var(--warning)]" aria-hidden />
      <span className="min-w-0 [overflow-wrap:anywhere]">{line}</span>
    </div>
  );
}

function formatStandardSummary(item: WeekplannerItem, clock: Intl.DateTimeFormat): string {
  const parts = [formatTimeRange(item.canonicalStartAt, item.canonicalEndAt, clock)];
  for (const ref of item.canonicalPitchAllocations) parts.push(ref.name);
  for (const ref of item.canonicalDressingRoomAllocations) parts.push(ref.name);
  return parts.join(" · ");
}

function OverrideIndicator({
  item,
  planName,
  clock }: {
  item: WeekplannerItem;
  planName: string;
  clock: Intl.DateTimeFormat;
}) {
  if (!isItemOverridden(item)) return null;

  return (
    <div className="mt-1.5 space-y-0.5" data-testid="dayplanner-override-indicator">
      <p className="text-xs font-semibold text-[var(--sce-primary)] [overflow-wrap:anywhere]">{planName} angepasst</p>
      <p className="text-xs text-[var(--text-2)]">Standard: {formatStandardSummary(item, clock)}</p>
    </div>
  );
}

function TimelineRow({
  item,
  clock,
  locale,
  timezone,
  planName,
  overrideEditing }: {
  item: WeekplannerItem;
  locale: string;
  timezone: string;
  clock: Intl.DateTimeFormat;
  planName?: string | null;
  overrideEditing?: OverrideEditingContext;
}) {
  const meta = TYPE_META[item.type];
  const Icon = meta.icon;
  const hasConflict = item.conflicts.length > 0;
  const activityId = activityIdOf(item);
  const activityKey = `${item.type}:${activityId}`;
  const planActivityType = toWeekplannerPlanActivityType(item.type);

  const timeEditor = overrideEditing && planActivityType ? (
    <WeekplannerActivityTimeOverrideEditor
      planId={overrideEditing.planId}
      activityType={planActivityType}
      activityId={activityId}
      effectiveStartAt={item.startAt.toISOString()}
      effectiveEndAt={item.endAt.toISOString()}
      isOverridden={item.timeOverridden}
      timeZone={timezone}
    />
  ) : null;

  return (
    <div
      className="flex min-w-0 gap-2 px-3 py-3 @max-[15rem]:flex-col [overflow-wrap:anywhere] sm:gap-4 sm:px-5 sm:py-4"
      data-testid={`dayplanner-item-${item.type.toLowerCase()}`}
      data-activity-key={activityKey}
    >
      <div className="w-12 shrink-0 pt-0.5 text-right sm:w-16 @max-[15rem]:flex @max-[15rem]:w-full @max-[15rem]:items-baseline @max-[15rem]:gap-2">
        <p className="text-sm font-semibold tabular-nums text-[var(--foreground)]">{clock.format(item.startAt)}</p>
        <p className="text-[11px] tabular-nums text-[var(--text-2)]">{clock.format(item.endAt)}</p>
      </div>

      <div className={cn("relative flex-1 min-w-0 border-l-2 pl-3 sm:pl-4", hasConflict ? "border-rose-300" : "border-[var(--border)]")}>
        <span
          className={cn(
            "absolute -left-[7px] top-1 h-3 w-3 rounded-full border-2 border-[var(--surface)]",
            hasConflict ? "bg-rose-500" : "bg-[var(--sce-primary)]",
          )}
        />

        <div className="flex flex-wrap items-center gap-2">
          <span className={cn("inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold", meta.badgeClass)}>
            <Icon className="h-3.5 w-3.5" />
            {meta.label}
          </span>
        </div>

        {item.type === "TRAINING" && (
          <div className="mt-2">
            <p className="text-sm font-semibold text-[var(--foreground)]">{item.teamNames[0] ?? item.title}</p>
            <p className="mt-0.5 text-xs text-[var(--text-2)]">{item.title}</p>
          </div>
        )}
        {item.type === "MATCH" && (
          <p className="mt-2 text-sm font-semibold text-[var(--foreground)]">
            {item.teamNames[0] ?? item.title} <span className="text-[var(--text-2)]">vs.</span> {item.opponentName ?? "TBD"}
          </p>
        )}
        {item.type === "TOURNAMENT" && (
          <div className="mt-2">
            <p className="text-sm font-semibold text-[var(--foreground)]">{item.title}</p>
            {item.teamNames.length > 0 && <p className="mt-0.5 text-xs text-[var(--text-2)]">{item.teamNames.join(", ")}</p>}
          </div>
        )}
        {item.type === "VERANSTALTUNG" && (
          <div className="mt-2">
            <p className="text-sm font-semibold text-[var(--foreground)]">{item.title}</p>
            {item.teamNames.length > 0 && <p className="mt-0.5 text-xs text-[var(--text-2)]">{item.teamNames.join(", ")}</p>}
            {item.location && <p className="mt-0.5 text-xs text-[var(--text-2)]">{item.location}</p>}
          </div>
        )}

        <div className="mt-2 space-y-1">
          <ResourceChips icon={PitchGlyph} refs={item.pitchAllocations} emptyLabel="Kein Platz zugewiesen" overridden={item.pitchOverridden} />
          {item.type !== "TOURNAMENT" && (
            <ResourceChips
              icon={DoorOpen}
              refs={item.dressingRoomAllocations}
              emptyLabel={item.type === "MATCH" ? "Heimkabine offen" : undefined}
              overridden={item.dressingRoomOverridden}
            />
          )}
          {item.type === "MATCH" && item.awayDressingRoomAllocations.length > 0 && (
            <ResourceChips icon={DoorOpen} refs={item.awayDressingRoomAllocations} emptyLabel="Gastkabine offen" />
          )}
          {item.type === "TOURNAMENT" &&
            item.participantAllocations.map((participant) =>
              participant.dressingRoomAllocations.length > 0 ? (
                <div key={participant.participantId} className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-[var(--text-2)]">{participant.participantLabel}:</span>
                  <ResourceChips icon={DoorOpen} refs={participant.dressingRoomAllocations} overridden={participant.dressingRoomOverridden} />
                </div>
              ) : null,
            )}
        </div>

        {planName && <OverrideIndicator item={item} planName={planName} clock={clock} />}
        <ConflictBadge item={item} locale={locale} timezone={timezone} />

        {overrideEditing && planActivityType && (
          <WeekplannerActivityOverridePanel activityKey={activityKey}>
            {timeEditor}
            <WeekplannerAllocationOverrideEditor
              planId={overrideEditing.planId}
              planName={overrideEditing.planName}
              activityType={planActivityType}
              activityId={activityId}
              allocationGroup="PITCH_HALL"
              label="Spielfeld/Halle"
              standardplanAllocations={toStandardplanRows(item.pitchAllocations)}
              initialOverrideAllocations={overrideEditing.overridesByKey[planOverrideKey(item.type, activityId, "PITCH_HALL")] ?? []}
              facilityGroups={overrideEditing.facilityGroupsByAllocationGroup.PITCH_HALL}
              startAt={item.startAt.toISOString()}
              endAt={item.endAt.toISOString()}
            />
            {item.type !== "TOURNAMENT" && item.type !== "VERANSTALTUNG" && (
              <WeekplannerAllocationOverrideEditor
                planId={overrideEditing.planId}
                planName={overrideEditing.planName}
                activityType={planActivityType}
                activityId={activityId}
                allocationGroup="DRESSING_ROOM"
                label={item.type === "MATCH" ? "Garderobe (Heim)" : "Garderobe"}
                standardplanAllocations={toStandardplanRows(item.dressingRoomAllocations)}
                initialOverrideAllocations={overrideEditing.overridesByKey[planOverrideKey(item.type, activityId, "DRESSING_ROOM")] ?? []}
                facilityGroups={overrideEditing.facilityGroupsByAllocationGroup.DRESSING_ROOM}
                startAt={item.startAt.toISOString()}
                endAt={item.endAt.toISOString()}
              />
            )}
            {item.type === "TOURNAMENT" &&
              item.participantAllocations.map((participant) => (
                <WeekplannerAllocationOverrideEditor
                  key={participant.participantId}
                  planId={overrideEditing.planId}
                  planName={overrideEditing.planName}
                  activityType="TOURNAMENT"
                  activityId={activityId}
                  allocationGroup="DRESSING_ROOM"
                  participantId={participant.participantId}
                  label={`Garderobe · ${participant.participantLabel}`}
                  standardplanAllocations={toStandardplanRows(participant.dressingRoomAllocations)}
                  initialOverrideAllocations={
                    overrideEditing.overridesByKey[planOverrideKey("TOURNAMENT", activityId, "DRESSING_ROOM", participant.participantId)] ?? []
                  }
                  facilityGroups={overrideEditing.facilityGroupsByAllocationGroup.DRESSING_ROOM}
                  startAt={item.startAt.toISOString()}
                  endAt={item.endAt.toISOString()}
                />
              ))}
          </WeekplannerActivityOverridePanel>
        )}
      </div>
    </div>
  );
}

export default function DayPlannerPage({
  day,
  dayParam,
  previousParam,
  nextParam,
  todayParam,
  weekParam,
  weekDays = [],
  planUnavailable = false,
  locale = "de-CH",
  timezone = "Europe/Zurich",
  plans = [],
  activePlanId = null,
  canManagePlans = false,
  overrideEditing }: DayPlannerPageProps) {
  const conflictCount = day.items.filter((item) => item.conflicts.length > 0).length;
  const planName = activePlanId ? plans.find((p) => p.id === activePlanId)?.name ?? null : null;
  const today = isToday(day.dayKey, todayParam);
  const clock = new Intl.DateTimeFormat(locale, {
    hourCycle: "h23", hour: "2-digit", minute: "2-digit", timeZone: timezone,
  });
  const hrefForDay = (target: string) => dayHref(target, planName && weekDays.includes(target) ? activePlanId : null);
  const editing = canManagePlans && activePlanId && overrideEditing?.planId === activePlanId
    ? overrideEditing : undefined;

  return (
    <div className="@container min-w-0 space-y-4 [overflow-wrap:anywhere]">
      <SectionCard noPadding>
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3 sm:px-5 [[data-sce-theme=white]_&]:bg-[linear-gradient(115deg,var(--surface)_40%,var(--sce-primary-light))] forced-colors:bg-none!">
          <div className="min-w-0 max-w-full flex-auto">
            <p
              className={cn(
                "text-base font-semibold [overflow-wrap:anywhere]",
                today ? "text-[var(--sce-primary)]" : "text-[var(--foreground)]",
              )}
              data-testid="dayplanner-day-heading"
            >
              {formatDayHeading(day.dayKey, locale)}
            </p>
            <p className="mt-1 text-sm text-[var(--text-2)] [overflow-wrap:anywhere]">
              {day.items.length} {day.items.length === 1 ? "Eintrag" : "Einträge"}{planName ? ` · ${planName}` : ""}
            </p>
            <div className="mt-2">
              <DayPlannerPlanSelect canManagePlans={canManagePlans} dayParam={dayParam} weekParam={weekParam} plans={plans} activePlanId={activePlanId} />
            </div>
          </div>

          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
            <Link
              prefetch={false}
              href={hrefForDay(previousParam)}
              aria-label="Vorheriger Tag"
              data-testid="dayplanner-previous-day"
              className="inline-flex size-11 items-center justify-center rounded-xl border border-[var(--border)] text-[var(--text-2)] motion-safe:transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)] hover:bg-[var(--surface-2)] hover:text-[var(--foreground)]"
            >
              <ChevronLeft className="h-4 w-4" />
            </Link>

            <Link
              prefetch={false}
              href={hrefForDay(todayParam)}
              aria-current={today ? "date" : undefined}
              data-testid="dayplanner-today"
              className="inline-flex min-h-11 items-center rounded-xl border border-[var(--border)] px-3.5 text-sm font-semibold text-[var(--text-2)] motion-safe:transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)] hover:bg-[var(--surface-2)] hover:text-[var(--foreground)]"
            >
              Heute
            </Link>

            <Link
              prefetch={false}
              href={hrefForDay(nextParam)}
              aria-label="Nächster Tag"
              data-testid="dayplanner-next-day"
              className="inline-flex size-11 items-center justify-center rounded-xl border border-[var(--border)] text-[var(--text-2)] motion-safe:transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)] hover:bg-[var(--surface-2)] hover:text-[var(--foreground)]"
            >
              <ChevronRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </SectionCard>

      {planUnavailable && (
        <p role="status" className="rounded-xl border border-[var(--border)] px-4 py-3 text-sm text-[var(--foreground)]">
          Die gewählte Variante ist für diese Woche nicht verfügbar. Der Standardplan wird angezeigt.
        </p>
      )}

      {activePlanId === null && canManagePlans && (
        <div
          className="flex flex-wrap items-start gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-4 py-2.5 text-sm text-[var(--text-2)]"
          data-testid="dayplanner-standardplan-safety-note"
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-2)]" />
          <span>
            Standardplan aktiv — Platz- und Garderobenzuteilungen sind hier nur lesbar. Um sie zu ändern, öffnen Sie TrainingCenter,
            Matchcenter oder TournamentCenter — oder wählen Sie oben einen Alternativplan.
          </span>
        </div>
      )}

      {conflictCount > 0 && (
        <div
          className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm font-medium text-amber-800"
          data-testid="dayplanner-conflict-summary"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-800" />
          {conflictCount} {conflictCount === 1 ? "Eintrag" : "Einträge"} mit geteilter Ressourcenbelegung an diesem Tag
        </div>
      )}

      {day.items.length === 0 ? (
        <SectionCard noPadding>
          <EmptyState icon={<TrainingSceIcon className="h-8 w-8" />} heading="Keine Einträge" description="Für diesen Tag sind keine Aktivitäten eingeplant." />
        </SectionCard>
      ) : (
        <SectionCard noPadding>
          <WeekplannerOverridePanelProvider>
            <div className="divide-y divide-[var(--border)]" data-testid="dayplanner-timeline">
              {day.items.map((item) => (
                <TimelineRow key={item.id} clock={clock} item={item} locale={locale} timezone={timezone} planName={planName} overrideEditing={editing} />
              ))}
            </div>
          </WeekplannerOverridePanelProvider>
        </SectionCard>
      )}
    </div>
  );
}
