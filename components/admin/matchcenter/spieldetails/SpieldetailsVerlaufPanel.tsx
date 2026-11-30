"use client";

import { useMemo } from "react";
import { cn } from "@/lib/cn";
import { withVerifiedRunningScores } from "@/lib/matchcenter/sfv-spieldetails-events";
import type {
  SfvSpieldetailsPayload,
  SfvSpieldetailsTimelineRow,
} from "@/lib/matchcenter/sfv-spieldetails-presentation";
import type { SfvSpieldetailsMatchBrief } from "@/lib/matchcenter/sfv-spieldetails-match-brief";

function teamAttributionLabel(
  side: SfvSpieldetailsTimelineRow["side"],
  brief: SfvSpieldetailsMatchBrief,
): string {
  return side === "HOME" ? brief.homeName : brief.awayName;
}

type Props = {
  payload: SfvSpieldetailsPayload;
  brief: SfvSpieldetailsMatchBrief;
  onRetry: () => void;
  testId?: string;
};

export default function SpieldetailsVerlaufPanel({ payload, brief, onRetry, testId }: Props) {
  const unavailable = payload.sectionStatus.timeline === "unavailable";
  const empty =
    !unavailable && payload.timeline.length === 0 && payload.sectionStatus.goals === "empty";

  const timeline = useMemo(
    () =>
      withVerifiedRunningScores(
        payload.timeline,
        payload.goals,
        brief.scoreHome,
        brief.scoreAway,
      ),
    [payload.timeline, payload.goals, brief.scoreHome, brief.scoreAway],
  );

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
    <ol className="min-w-0 space-y-0" data-testid={testId}>
      {timeline.map((row, index) => {
        const teamLabel = teamAttributionLabel(row.side, brief);
        return (
          <li
            key={`tl-${row.sortKey}-${index}`}
            className={cn(
              "grid grid-cols-[3.75rem_minmax(0,1fr)] items-start gap-x-3 border-l-2 py-2.5 pl-3",
              row.side === "HOME"
                ? "border-l-[var(--sce-primary)]"
                : "border-l-[var(--border)]",
            )}
          >
            <span className="pt-0.5 text-right text-sm font-semibold tabular-nums leading-none text-[var(--foreground)]">
              {row.minuteLabel}
            </span>
            <div className="min-w-0 space-y-1">
              <p className="break-words text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                {teamLabel}
              </p>
              <p className="break-words text-base font-medium leading-snug text-[var(--foreground)]">
                {row.primaryText}
                {row.scoreAfterLabel ? (
                  <span className="ml-2 font-mono text-sm font-semibold tabular-nums text-[var(--sce-primary)]">
                    {row.scoreAfterLabel}
                  </span>
                ) : null}
              </p>
              {row.secondaryText ? (
                <p className="break-words text-sm text-[var(--muted)]">{row.secondaryText}</p>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}