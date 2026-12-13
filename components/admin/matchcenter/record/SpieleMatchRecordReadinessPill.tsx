import { cn } from "@/lib/cn";
import type { MatchcenterOperationalAssessment } from "@/lib/matchcenter/operational-state";

type Props = {
  assessment: MatchcenterOperationalAssessment;
  homeAway: string | null;
  className?: string;
};

export default function SpieleMatchRecordReadinessPill({
  assessment,
  homeAway,
  className,
}: Props) {
  const normalized = homeAway?.trim().toUpperCase() ?? null;

  if (assessment.status === "NOT_APPLICABLE") {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-0.5 text-[0.6875rem] font-semibold uppercase tracking-wide text-[var(--muted)]",
          className,
        )}
        data-testid="spiele-record-readiness-pill"
      >
        —
      </span>
    );
  }

  if (assessment.status === "AWAY" || normalized === "AWAY") {
    // HOME/AWAY identity is shown once via matchcenter-detail-homeaway — not here.
    return null;
  }

  if (assessment.status === "READY") {
    return (
      <span
        className={cn(
          "inline-flex min-h-7 items-center gap-1.5 whitespace-nowrap rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-900",
          className,
        )}
        data-testid="spiele-record-readiness-pill"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-700" aria-hidden />
        Bereit
      </span>
    );
  }

  return (
    <span
      className={cn(
        "inline-flex min-h-7 items-center gap-1.5 whitespace-nowrap rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900",
        className,
      )}
      data-testid="spiele-record-readiness-pill"
    >
      <span className="h-1.5 w-1.5 rounded-full bg-amber-700" aria-hidden />
      {assessment.actionCount} offen
    </span>
  );
}
