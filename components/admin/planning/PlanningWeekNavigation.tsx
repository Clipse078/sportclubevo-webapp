import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

type Props = {
  rangeLabel: string;
  previousWeekHref: string;
  nextWeekHref: string;
  todayHref: string;
  rangeLabelTestId?: string;
};

/**
 * Week-oriented temporal navigation aligned with SpieleManagementMonthCalendar controls.
 */
export default function PlanningWeekNavigation({
  rangeLabel,
  previousWeekHref,
  nextWeekHref,
  todayHref,
  rangeLabelTestId = "weekplanner-range-label",
}: Props) {
  return (
    <section
      className="min-w-0"
      aria-label="Wochennavigation"
      data-testid="planning-week-navigation"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p
          className="min-w-0 text-base font-semibold tracking-tight tabular-nums [overflow-wrap:anywhere] text-[var(--foreground)]"
          data-testid={rangeLabelTestId}
        >
          {rangeLabel}
        </p>
        <div className="flex w-full items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface)] sm:w-auto">
          <Link
            scroll={false}
            prefetch={false}
            href={previousWeekHref}
            aria-label="Vorherige Woche"
            data-testid="weekplanner-previous-week"
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-[var(--text-2)] focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)] hover:bg-[var(--surface-2)]"
          >
            <ChevronLeft className="h-4 w-4" />
          </Link>
          <Link
            scroll={false}
            prefetch={false}
            href={todayHref}
            data-testid="weekplanner-today"
            className="inline-flex min-h-11 items-center flex-1 justify-center rounded-xl px-3 text-sm font-semibold text-[var(--sce-primary)] focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)] hover:bg-[var(--surface-2)]"
          >
            Heute
          </Link>
          <Link
            scroll={false}
            prefetch={false}
            href={nextWeekHref}
            aria-label="Nächste Woche"
            data-testid="weekplanner-next-week"
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-[var(--text-2)] focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)] hover:bg-[var(--surface-2)]"
          >
            <ChevronRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </section>
  );
}
