"use client";

import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useRef } from "react";
import { cn } from "@/lib/cn";
import type { MonthActivityGridDay, MonthActivityGridNavigation } from "./month-activity-grid-types";
import { PersonalProgrammeActivityIndicator } from "./PersonalProgrammeActivityIndicator";
import { CalendarMonthLegend } from "./CalendarMonthLegend";
import { ProgrammeCalendarMicroEntry } from "@/components/programme/ProgrammeCalendarMicroEntry";
import type { SceCalendarLegendEntry } from "@/lib/calendar/sce-calendar-engine";
import type { ReactNode } from "react";

export type MonthActivityGridProps = {
  personalMonth?: boolean;
  clubLabel?: ReactNode;
  monthLabel: string;
  weekdayLabels: readonly string[];
  days: readonly MonthActivityGridDay[];
  navigation: MonthActivityGridNavigation;
  ariaLabel: string;
  previousMonthLabel: string;
  nextMonthLabel: string;
  todayLabel?: string;
  headingLevel?: "h2" | "h3";
  dataTestId?: string;
  /** When true, days are focusable buttons that call onSelectDay. */
  selectable?: boolean;
  onSelectDay?: (dayKey: string) => void;
  getDayHref?: (dayKey: string) => string | undefined;
  /** Matchcenter uses non-interactive cells; dashboard uses compact dot cells; programme uses micro activity tiles. */
  cellVariant?: "matchcenter" | "personal" | "programme";
  showLegend?: boolean;
  legendEntries?: readonly SceCalendarLegendEntry[];
  /** Scope-specific controls (e.g. Personal Kalender Alle/Termine/Aufgaben). */
  toolbar?: ReactNode;
};

function NavControl({
  href,
  onClick,
  label,
  testId,
  children,
}: {
  href?: string;
  onClick?: () => void;
  label: string;
  testId?: string;
  children: React.ReactNode;
}) {
  const className =
    "inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-2)] hover:bg-[var(--surface-2)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]";

  if (href) {
    return (
      <Link href={href} aria-label={label} className={className} data-testid={testId}>
        {children}
      </Link>
    );
  }

  return (
    <button type="button" onClick={onClick} aria-label={label} className={className} data-testid={testId}>
      {children}
    </button>
  );
}

function ActivityDots({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="absolute bottom-0.5 h-1 w-1 rounded-full bg-sky-400" aria-hidden="true" />
  );
}

function DayCell({
  day,
  variant,
  selectable,
  onSelectDay,
  href,
}: {
  day: MonthActivityGridDay;
  variant: "matchcenter" | "personal" | "programme";
  selectable: boolean;
  onSelectDay?: (dayKey: string) => void;
  href?: string;
}) {
  const ariaLabel = day.accessibleLabel;
  const personalMonth = day.dayContent != null;

  const matchcenterClass = cn(
    "relative flex h-8 items-center justify-center rounded-full text-xs tabular-nums",
    !day.inMonth && "text-[var(--muted)]/50",
    day.inMonth && "text-[var(--text-2)]",
    day.isToday && "bg-[var(--sce-primary)] font-semibold text-white",
  );

  const programmeClass = personalMonth ? cn(
    "relative isolate min-h-28 min-w-0 bg-[var(--surface)] p-1 text-left tabular-nums",
    !day.inMonth && "bg-[var(--surface-2)]",
    day.isSelected && "bg-[var(--sce-sand)] ring-2 ring-inset ring-[var(--sce-primary)]",
  ) : cn(
    "relative flex min-h-[5.25rem] min-w-0 flex-col items-stretch justify-start gap-0.5 rounded-lg border border-transparent px-0.5 pb-1 pt-0.5 text-left text-xs tabular-nums sm:min-h-[5.5rem]",
    !day.inMonth && "opacity-55",
    day.inMonth && day.activityCount > 0 && "border-[color-mix(in_srgb,var(--border)_65%,transparent)] bg-[color-mix(in_srgb,var(--surface-2)_35%,var(--surface))]",
    day.isToday &&
      !day.isSelected &&
      "ring-1 ring-inset ring-[var(--primary)]/50 bg-[color-mix(in_srgb,var(--primary)_6%,var(--surface))]",
    day.isSelected &&
      !day.isToday &&
      "ring-2 ring-inset ring-[var(--primary)]/70 bg-[color-mix(in_srgb,var(--primary)_10%,var(--surface))]",
    day.isSelected &&
      day.isToday &&
      "ring-2 ring-inset ring-[var(--primary)] bg-[color-mix(in_srgb,var(--primary)_12%,var(--surface))]",
  );

  const personalClass = cn(
    "relative flex min-h-[2.75rem] min-w-0 flex-col items-center justify-start gap-1 rounded-xl px-0.5 py-1.5 text-sm tabular-nums sm:min-h-[2.65rem]",
    !day.inMonth && "text-[var(--muted)]/45",
    day.inMonth && "text-[var(--text-2)]",
    day.isToday &&
      !day.isSelected &&
      "bg-[color-mix(in_srgb,var(--primary)_8%,var(--surface))] font-medium text-[var(--foreground)] ring-1 ring-inset ring-[var(--primary)]/45",
    day.isSelected &&
      !day.isToday &&
      "bg-[color-mix(in_srgb,var(--primary)_14%,var(--surface))] font-semibold text-[var(--foreground)] shadow-sm ring-2 ring-inset ring-[var(--primary)]",
    day.isSelected &&
      day.isToday &&
      "bg-[color-mix(in_srgb,var(--primary)_16%,var(--surface))] font-semibold text-[var(--foreground)] shadow-sm ring-2 ring-inset ring-[var(--primary)] ring-offset-0",
  );

  const cellClassName =
    variant === "matchcenter"
      ? matchcenterClass
      : variant === "programme"
        ? programmeClass
        : personalClass;
  const showMatchcenterDot =
    variant === "matchcenter" ? day.activityCount > 0 && !day.isToday : false;

  const programmeEntries = day.sceCalendarEntries ?? day.programmeCalendarEntries ?? [];
  const programmeOverflow = day.sceCalendarOverflow ?? day.programmeCalendarOverflow ?? 0;

  const programmeDate = (
    <time
      dateTime={day.dayKey}
      className={cn(
        "self-center text-xs leading-none tabular-nums",
        personalMonth && "grid size-7 place-items-center rounded-full text-sm",
        personalMonth && day.isToday && "bg-[var(--sce-primary)] text-white",
        day.isToday && !personalMonth && "font-bold text-[var(--primary)]",
        !day.isToday && day.inMonth && "font-medium text-[var(--foreground)]",
        !day.inMonth && "text-[var(--muted)]",
      )}
      aria-current={day.isToday ? "date" : undefined}
    >
      {day.dayNumber}
    </time>
  );

  const inner =
    variant === "programme" ? (
      <>
        {selectable ? (
          <button
            type="button"
            data-testid={`programme-calendar-day-${day.dayKey}`}
            data-day-key={day.dayKey}
            aria-label={ariaLabel}
            aria-pressed={day.isSelected}
            onClick={() => onSelectDay?.(day.dayKey)}
            className="flex min-h-7 w-full justify-center rounded-md after:absolute after:inset-0 after:rounded-lg hover:bg-[var(--sce-sand)] focus-visible:after:ring-2 focus-visible:after:ring-[var(--primary)]"
          >
            {programmeDate}
          </button>
        ) : (
          programmeDate
        )}
        {day.dayContent ?? (
          <div className="flex min-h-0 w-full flex-1 flex-col gap-1">
            {programmeEntries.map((entry) => (
              <ProgrammeCalendarMicroEntry key={entry.id} entry={entry} />
            ))}
            {programmeOverflow > 0 ? (
              <span
                className="truncate text-center text-[0.5rem] font-semibold text-[var(--muted)]"
                aria-label={`${programmeOverflow} weitere Aktivitäten`}
                data-testid={`programme-calendar-overflow-${day.dayKey}`}
              >
                +{programmeOverflow} weitere
              </span>
            ) : null}
          </div>
        )}
      </>
    ) : variant === "personal" ? (
      <>
        <time
          dateTime={day.dayKey}
          className={cn("leading-4", day.isToday && "font-semibold text-[var(--primary)]")}
          aria-current={day.isToday ? "date" : undefined}
        >
          {day.dayNumber}
        </time>
        <PersonalProgrammeActivityIndicator
          count={day.activityCount}
          primarySourceType={day.primarySourceType}
          markerSourceTypes={day.activityMarkerSourceTypes}
          overflowCount={day.activityMarkerOverflow}
          tooltipSummary={day.activityMarkerTooltip}
        />
      </>
    ) : (
      <>
        <time dateTime={day.dayKey}>{day.dayNumber}</time>
        {showMatchcenterDot ? <ActivityDots count={day.activityCount} /> : null}
      </>
    );

  // Event links and overflow controls must be siblings of the day button.
  if (variant === "programme" && selectable) {
    return <div className={cellClassName}>{inner}</div>;
  }

  if (selectable) {
    return (
      <button
        type="button"
        data-testid={`personal-calendar-day-${day.dayKey}`}
        data-day-key={day.dayKey}
        aria-label={ariaLabel}
        aria-pressed={day.isSelected}
        onClick={() => onSelectDay?.(day.dayKey)}
        className={cn(cellClassName, "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--primary)]")}
      >
        {inner}
      </button>
    );
  }

  if (href) {
    return (
      <Link href={href} aria-label={ariaLabel} className={cellClassName} data-testid={`spiele-calendar-day-${day.dayKey}`}>
        {inner}
      </Link>
    );
  }

  return (
    <span
      data-testid={`spiele-calendar-day-${day.dayKey}`}
      className={cellClassName}
      aria-label={ariaLabel}
    >
      {inner}
    </span>
  );
}

export default function MonthActivityGrid({
  personalMonth,
  clubLabel,
  monthLabel,
  weekdayLabels,
  days,
  navigation,
  ariaLabel,
  previousMonthLabel,
  nextMonthLabel,
  todayLabel,
  headingLevel = "h3",
  dataTestId = "month-activity-grid",
  selectable = false,
  onSelectDay,
  getDayHref,
  cellVariant = "personal",
  showLegend = false,
  legendEntries,
  toolbar,
}: MonthActivityGridProps) {
  const Heading = headingLevel;
  const gridRef = useRef<HTMLDivElement>(null);

  const handleGridKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (!selectable || !onSelectDay) return;
      const key = event.key;
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(key)) {
        return;
      }
      const active = document.activeElement;
      if (!(active instanceof HTMLButtonElement) || !gridRef.current?.contains(active)) {
        return;
      }
      const dayKey = active.getAttribute("data-day-key");
      if (!dayKey) return;
      const index = days.findIndex((d) => d.dayKey === dayKey);
      if (index < 0) return;

      let nextIndex = index;
      if (key === "ArrowLeft") nextIndex = index - 1;
      if (key === "ArrowRight") nextIndex = index + 1;
      if (key === "ArrowUp") nextIndex = index - 7;
      if (key === "ArrowDown") nextIndex = index + 7;
      if (key === "Home") nextIndex = 0;
      if (key === "End") nextIndex = days.length - 1;

      const nextDay = days[nextIndex];
      if (!nextDay) return;
      event.preventDefault();
      onSelectDay(nextDay.dayKey);
      const nextButton = gridRef.current.querySelector<HTMLButtonElement>(
        `[data-day-key="${nextDay.dayKey}"]`,
      );
      nextButton?.focus();
    },
    [days, onSelectDay, selectable],
  );

  return (
    <section
      className="rounded-xl border border-[var(--border)] bg-[var(--surface)]/80 p-3"
      aria-label={ariaLabel}
      data-testid={dataTestId}
    >
      <div
        className="mb-2 space-y-2"
        data-testid="month-activity-grid-header"
        data-sce-calendar-region="header"
      >
        {clubLabel && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
            {clubLabel}
            {showLegend && cellVariant === "programme" && (
              <CalendarMonthLegend className="text-xs" entries={legendEntries} data-testid="month-activity-grid-legend" />
            )}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-x-1 gap-y-2 sm:gap-x-3">
          <Heading
            className={cn("shrink-0 font-semibold capitalize text-[var(--foreground)]", personalMonth ? "text-sm sm:text-lg" : "text-sm")}
            data-testid="month-activity-grid-label"
          >
            {monthLabel}
          </Heading>
          {toolbar ? (
            <div
              className="order-2 flex min-w-0 basis-full flex-wrap items-center gap-1 sm:order-none sm:basis-auto"
              data-sce-calendar-region="toolbar"
            >
              {toolbar}
            </div>
          ) : null}
          {(cellVariant === "personal" || (cellVariant === "programme" && !clubLabel)) && showLegend ? (
            <CalendarMonthLegend
              className="order-3 min-w-0 flex-1 basis-full justify-center sm:order-none sm:basis-auto lg:justify-center"
              compact
              entries={legendEntries}
              data-testid="month-activity-grid-legend"
            />
          ) : null}
          <div className={cn("flex shrink-0 items-center gap-0.5", !clubLabel && "ml-auto")}>
            <NavControl
              href={navigation.previousMonthHref}
              onClick={navigation.onPreviousMonth}
              label={previousMonthLabel}
              testId="month-activity-grid-previous"
            >
              <ChevronLeft className="h-4 w-4" />
            </NavControl>
            {todayLabel && (navigation.todayHref || navigation.onToday) ? (
              navigation.todayHref ? (
                <Link
                  href={navigation.todayHref}
                  className="rounded-md px-2 py-1 text-sm font-semibold text-[var(--text-2)] hover:bg-[var(--surface-2)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
                  data-testid="month-activity-grid-today"
                >
                  {todayLabel}
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={navigation.onToday}
                  className="rounded-md px-2 py-1 text-sm font-semibold text-[var(--text-2)] hover:bg-[var(--surface-2)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
                  data-testid="month-activity-grid-today"
                >
                  {todayLabel}
                </button>
              )
            ) : null}
            <NavControl
              href={navigation.nextMonthHref}
              onClick={navigation.onNextMonth}
              label={nextMonthLabel}
              testId="month-activity-grid-next"
            >
              <ChevronRight className="h-4 w-4" />
            </NavControl>
          </div>
        </div>
      </div>

      <div
        className="grid grid-cols-7 gap-0.5 text-center text-xs font-semibold uppercase tracking-wide text-[var(--muted)]"
        data-testid="month-activity-grid-weekdays"
        data-sce-calendar-region="weekdays"
      >
        {weekdayLabels.map((label) => (
          <span key={label} className="py-1" data-testid={`month-activity-grid-weekday-${label}`}>
            {label}
          </span>
        ))}
      </div>

      <div
        ref={gridRef}
        className={cn("mt-0.5 grid grid-cols-7", personalMonth && cellVariant === "programme" ? "auto-rows-auto gap-px overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--border)]" : "gap-0.5")}
        role={selectable ? "grid" : undefined}
        onKeyDown={selectable ? handleGridKeyDown : undefined}
        data-testid="month-activity-grid-days"
        data-sce-calendar-region="date-grid"
      >
        {days.map((day) => (
          <DayCell
            key={day.dayKey}
            day={day}
            variant={cellVariant}
            selectable={selectable}
            onSelectDay={onSelectDay}
            href={getDayHref?.(day.dayKey)}
          />
        ))}
      </div>
    </section>
  );
}
