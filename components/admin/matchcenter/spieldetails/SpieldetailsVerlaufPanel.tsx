"use client";

import { cn } from "@/lib/cn";
import type {
  SfvSpieldetailsPayload,
  SfvSpieldetailsTimelineRow,
} from "@/lib/matchcenter/sfv-spieldetails-presentation";

function sideAbbrev(side: SfvSpieldetailsTimelineRow["side"]): string {
  return side === "HOME" ? "H" : "G";
}

type Props = {
  payload: SfvSpieldetailsPayload;
  onRetry: () => void;
  testId?: string;
};

export default function SpieldetailsVerlaufPanel({ payload, onRetry, testId }: Props) {
  const unavailable = payload.sectionStatus.timeline === "unavailable";
  const empty =
    !unavailable && payload.timeline.length === 0 && payload.sectionStatus.goals === "empty";

  if (unavailable) {
    return (
      <div className="space-y-2" data-testid={testId}>
        <p className="text-sm text-[var(--muted)]">Spielverlauf ist bei SFV derzeit nicht verfügbar.</p>
        <button
          type="button"
          className="text-sm font-medium text-[var(--sce-primary)] underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]"
          onClick={onRetry}
        >
          Erneut versuchen
        </button>
      </div>
    );
  }

  if (empty) {
    return (
      <p className="text-sm text-[var(--muted)]" data-testid={testId}>
        Keine Spielereignisse erfasst.
      </p>
    );
  }

  return (
    <ol className="space-y-0" data-testid={testId}>
      {payload.timeline.map((row, index) => (
        <li
          key={`tl-${row.sortKey}-${index}`}
          className={cn(
            "grid grid-cols-[3.25rem_minmax(0,1fr)] gap-x-3 gap-y-0.5 border-l-2 border-[var(--border)] py-2 pl-3",
            row.side === "HOME" ? "border-l-[var(--sce-primary)]/50" : "border-l-[var(--border)]",
          )}
        >
          <span className="text-right text-xs font-semibold tabular-nums text-[var(--muted)]">
            {row.minuteLabel}
          </span>
          <div className="min-w-0 space-y-0.5">
            <p className="break-words text-sm text-[var(--foreground)]">
              <span className="mr-1.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                {sideAbbrev(row.side)}
              </span>
              {row.primaryText}
              {row.scoreAfterLabel ? (
                <span className="ml-2 font-mono text-xs tabular-nums text-[var(--muted)]">
                  {row.scoreAfterLabel}
                </span>
              ) : null}
            </p>
            {row.secondaryText ? (
              <p className="break-words text-xs text-[var(--muted)]">{row.secondaryText}</p>
            ) : null}
          </div>
        </li>
      ))}
    </ol>
  );
}