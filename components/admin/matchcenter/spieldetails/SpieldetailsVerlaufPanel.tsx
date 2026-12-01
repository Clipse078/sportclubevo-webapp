"use client";

import { useMemo, useRef } from "react";
import { cn } from "@/lib/cn";
import { withVerifiedRunningScores } from "@/lib/matchcenter/sfv-spieldetails-events";
import type {
  SfvSpieldetailsPayload,
  SfvSpieldetailsTimelineRow,
} from "@/lib/matchcenter/sfv-spieldetails-presentation";
import type { SfvSpieldetailsMatchBrief } from "@/lib/matchcenter/sfv-spieldetails-match-brief";
import {
  eventsSectionFailureCode,
  isEventsSectionRetryable,
} from "@/lib/matchcenter/sfv-spieldetails-payload-merge";
import type { SfvSpieldetailsEventsRetryState } from "../use-sfv-spieldetails";

function teamAttributionLabel(
  side: SfvSpieldetailsTimelineRow["side"],
  brief: SfvSpieldetailsMatchBrief,
): string {
  return side === "HOME" ? brief.homeName : brief.awayName;
}

function eventsUnavailableMessage(code: string | null): string {
  if (code === "SFV_FORBIDDEN") {
    return "Spielverlauf ist für dieses Spiel bei SFV nicht freigegeben (403). Die Aufstellung bleibt verfügbar.";
  }
  if (code === "SFV_UNAUTHORIZED") {
    return "SFV hat die Spielereignisse nicht autorisiert.";
  }
  return "Spielverlauf ist bei SFV derzeit nicht verfügbar.";
}

type Props = {
  payload: SfvSpieldetailsPayload;
  brief: SfvSpieldetailsMatchBrief;
  eventsRetryState: SfvSpieldetailsEventsRetryState;
  eventsRetryError: string | null;
  lastEventsRetryTimingMs: number | null;
  onRetry: () => void;
  testId?: string;
};

export default function SpieldetailsVerlaufPanel({
  payload,
  brief,
  eventsRetryState,
  eventsRetryError,
  lastEventsRetryTimingMs,
  onRetry,
  testId,
}: Props) {
  const retryStartedAtRef = useRef<number | null>(null);
  const unavailable = payload.sectionStatus.timeline === "unavailable";
  const eventsFailureCode = eventsSectionFailureCode(payload);
  const retryable = isEventsSectionRetryable(payload);
  const empty =
    !unavailable && payload.timeline.length === 0 && payload.sectionStatus.goals === "empty";

  if (eventsRetryState === "loading" && retryStartedAtRef.current == null) {
    retryStartedAtRef.current = performance.now();
  }
  if (eventsRetryState !== "loading") {
    retryStartedAtRef.current = null;
  }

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
      <div
        className="space-y-2"
        data-testid={testId}
        data-sfv-events-failure={eventsFailureCode ?? "unknown"}
        data-sfv-events-retry-state={eventsRetryState}
        data-sfv-events-retry-timing-ms={lastEventsRetryTimingMs ?? ""}
      >
        <p className="text-sm text-[var(--muted)]">{eventsUnavailableMessage(eventsFailureCode)}</p>
        {eventsRetryState === "loading" ? (
          <p className="text-sm text-[var(--foreground)]" data-testid={testId ? `${testId}-retry-loading` : undefined}>
            Spielverlauf wird erneut geladen…
          </p>
        ) : null}
        {eventsRetryError ? (
          <p className="text-sm text-[var(--sce-danger)]" role="alert">
            {eventsRetryError}
          </p>
        ) : null}
        {retryable ? (
          <button
            type="button"
            className="text-sm font-medium text-[var(--sce-primary)] underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)] disabled:opacity-50"
            disabled={eventsRetryState === "loading"}
            onClick={onRetry}
          >
            Erneut versuchen
          </button>
        ) : (
          <p className="text-xs text-[var(--muted)]">Ein erneuter Abruf ist für diesen Fehler nicht vorgesehen.</p>
        )}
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