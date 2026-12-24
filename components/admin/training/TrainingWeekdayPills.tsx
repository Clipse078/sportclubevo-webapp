import type { Weekday } from "@/lib/training/types";
import { MANAGEMENT_WEEKDAY_SHORT } from "@/lib/training/management-series-view";
import { COCKPIT_WEEKDAY_LABELS } from "@/lib/training/series-cockpit";
import { cn } from "@/lib/cn";

type Props = {
  weekdays: readonly Weekday[];
  className?: string;
};

export default function TrainingWeekdayPills({ weekdays, className }: Props) {
  if (weekdays.length === 0) {
    return <span className={cn("text-sm text-[var(--text-2)]", className)}>—</span>;
  }

  return (
    <div className={cn("flex flex-wrap gap-1", className)} data-testid="training-weekday-pills">
      {weekdays.map((weekday) => (
        <span
          key={weekday}
          className="inline-flex h-[1.625rem] min-w-[1.875rem] items-center justify-center rounded-md bg-[var(--surface-2)] px-1.5 text-[0.6875rem] font-semibold tabular-nums text-[var(--foreground)]/85 ring-1 ring-[var(--border)]/90"
          aria-label={COCKPIT_WEEKDAY_LABELS[weekday]}
        >
          {MANAGEMENT_WEEKDAY_SHORT[weekday]}
        </span>
      ))}
    </div>
  );
}
