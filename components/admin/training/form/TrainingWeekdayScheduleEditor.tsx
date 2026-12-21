"use client";

import { cn } from "@/lib/cn";
import { SceActivityTimeInput } from "@/components/sce/activity-datetime/SceActivityTimeInput";
import { formatTrainingSlotDuration } from "@/lib/training/training-schedule-presentation";
import type { Weekday } from "@/lib/training/types";
import {
  TRAINING_FORM_COMPACT_TIME_INPUT_CLASS,
  TRAINING_WEEKDAY_SCHEDULE_GRID_CLASS,
} from "@/components/admin/training/form/training-form-layout";

export type TrainingWeekdayScheduleRow = {
  weekday: Weekday;
  label: string;
  enabled: boolean;
  startsAt: string;
  endsAt: string;
};

type Props = {
  rows: TrainingWeekdayScheduleRow[];
  onToggle: (weekday: Weekday) => void;
  onTimeChange: (weekday: Weekday, field: "startsAt" | "endsAt", value: string) => void;
  testIdPrefix?: string;
};

const SHORT_LABELS: Record<Weekday, string> = {
  MONDAY: "Mo",
  TUESDAY: "Di",
  WEDNESDAY: "Mi",
  THURSDAY: "Do",
  FRIDAY: "Fr",
  SATURDAY: "Sa",
  SUNDAY: "So",
};

export default function TrainingWeekdayScheduleEditor({
  rows,
  onToggle,
  onTimeChange,
  testIdPrefix = "training-weekday",
}: Props) {
  const activeRows = rows.filter((row) => row.enabled);

  return (
    <div className="@container/schedule min-w-0 space-y-2" data-testid={`${testIdPrefix}-editor`} role="group" aria-label="Wiederholung und Zeiten">
      <div
        className={cn(
          "hidden gap-3 px-3 text-xs font-semibold text-[var(--text-2)] sm:grid @max-[32rem]/schedule:hidden!",
          TRAINING_WEEKDAY_SCHEDULE_GRID_CLASS,
        )}
        aria-hidden
      >
        <span>Wochentag</span>
        <span>Von</span>
        <span>Bis</span>
        <span>Dauer</span>
      </div>

      <div className="divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)] [&>div:first-child]:rounded-t-2xl [&>div:last-child]:rounded-b-2xl">
        {rows.map((row) => {
          const duration = row.enabled ? formatTrainingSlotDuration(row.startsAt, row.endsAt) : null;
          return (
            <div
              key={row.weekday}
              className={cn(
                "grid min-w-0 grid-cols-2 items-center gap-2 px-3 py-2.5 sm:gap-3 @max-[32rem]/schedule:grid-cols-2! [&_input]:min-h-11 [&_input]:min-w-0 [&_input]:text-base sm:[&_input]:text-sm",
                TRAINING_WEEKDAY_SCHEDULE_GRID_CLASS,
                row.enabled ? "bg-[var(--surface)]" : "bg-[var(--surface-2)]/60",
              )}
              data-testid={`${testIdPrefix}-${row.weekday.toLowerCase()}`}
              data-active={row.enabled ? "true" : "false"}
            >
              <div className="col-span-2 flex min-w-0 items-center gap-2 sm:col-span-1 @max-[32rem]/schedule:col-span-2!">
                <button
                  type="button"
                  onClick={() => onToggle(row.weekday)}
                  aria-pressed={row.enabled}
                  aria-label={`${row.label} ${row.enabled ? "deaktivieren" : "aktivieren"}`}
                  className={cn(
                    "flex size-11 shrink-0 items-center justify-center rounded-xl text-sm font-bold motion-safe:transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)]",
                    row.enabled
                      ? "bg-[var(--sce-primary)] text-white"
                      : "border border-[var(--border)] bg-[var(--surface)] text-[var(--text-2)] hover:text-[var(--sce-primary)]",
                  )}
                >
                  {SHORT_LABELS[row.weekday]}
                </button>
                <span className="min-w-0 text-sm font-semibold text-[var(--foreground)] [overflow-wrap:anywhere]">{row.label}</span>
              </div>

              {row.enabled ? (
                <>
                  <span aria-hidden className="text-xs font-medium text-[var(--text-2)] sm:hidden @max-[32rem]/schedule:block!">Von</span>
                  <span aria-hidden className="text-xs font-medium text-[var(--text-2)] sm:hidden @max-[32rem]/schedule:block!">Bis</span>
                  <SceActivityTimeInput
                    label={`${row.label} Beginn`}
                    value={row.startsAt}
                    onChange={(value) => onTimeChange(row.weekday, "startsAt", value)}
                    required
                    compact
                    helperText=""
                    testId={`${testIdPrefix}-${row.weekday.toLowerCase()}-start`}
                    inputClassName={TRAINING_FORM_COMPACT_TIME_INPUT_CLASS}
                  />
                  <SceActivityTimeInput
                    label={`${row.label} Ende`}
                    value={row.endsAt}
                    onChange={(value) => onTimeChange(row.weekday, "endsAt", value)}
                    required
                    compact
                    helperText=""
                    testId={`${testIdPrefix}-${row.weekday.toLowerCase()}-end`}
                    inputClassName={TRAINING_FORM_COMPACT_TIME_INPUT_CLASS}
                  />
                  <p className="col-span-2 text-sm font-medium tabular-nums text-[var(--text-2)] sm:col-span-1 sm:text-right @max-[32rem]/schedule:col-span-2!" aria-live="polite">
                    {duration ?? "—"}
                  </p>
                </>
              ) : (
                <p className="col-span-2 text-xs text-[var(--text-2)] sm:col-span-3 @max-[32rem]/schedule:col-span-2!">Inaktiv · Mit dem Tageskürzel aktivieren</p>
              )}
            </div>
          );
        })}
      </div>

      {activeRows.length === 0 ? (
        <p className="text-xs text-[var(--muted)]">Mindestens ein Trainingstag ist erforderlich.</p>
      ) : (
        <p className="text-xs text-[var(--text-2)]">
          {activeRows.length} {activeRows.length === 1 ? "Trainingstag" : "Trainingstage"} pro Woche
        </p>
      )}
    </div>
  );
}
