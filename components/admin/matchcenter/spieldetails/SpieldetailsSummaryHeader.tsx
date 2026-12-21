"use client";

import Image from "next/image";
import { cn } from "@/lib/cn";
import type { SfvSpieldetailsGoalRow } from "@/lib/matchcenter/sfv-spieldetails-presentation";
import type { SfvSpieldetailsMatchBrief } from "@/lib/matchcenter/sfv-spieldetails-match-brief";

function Crest({ logoUrl, name, compact }: { logoUrl: string | null; name: string; compact?: boolean }) {
  const size = compact ? "size-10 text-xs sm:size-12" : "h-10 w-10 text-xs";
  if (logoUrl) {
    return (
      <Image
        src={logoUrl}
        alt=""
        width={compact ? 48 : 40}
        height={compact ? 48 : 40}
        className={cn("shrink-0 object-contain", size)}
        unoptimized
      />
    );
  }
  return (
    <span
      aria-hidden
      className={cn(
        "flex shrink-0 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-2)] font-bold text-[var(--foreground)]",
        size,
      )}
    >
      {name.slice(0, 2).toUpperCase()}
    </span>
  );
}

function formatScore(scoreHome: number | null, scoreAway: number | null): string | null {
  if (scoreHome == null || scoreAway == null) return null;
  return `${scoreHome}:${scoreAway}`;
}

type Props = {
  brief: SfvSpieldetailsMatchBrief;
  goals: SfvSpieldetailsGoalRow[];
  className?: string;
  testId?: string;
};

export default function SpieldetailsSummaryHeader({ brief, goals, className, testId }: Props) {
  const scoreLabel = formatScore(brief.scoreHome, brief.scoreAway);
  const metadata = [brief.competitionLabel, brief.dateLabel, brief.venueLabel, brief.halfTimeLabel]
    .filter((part): part is string => typeof part === "string" && part.trim().length > 0)
    .join(" · ");

  const ownGoals =
    brief.clubSide != null ? goals.filter((goal) => goal.side === brief.clubSide) : goals;

  return (
    <header
      className={cn(
        "min-w-0 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] px-3 py-4 shadow-sm [overflow-wrap:anywhere] sm:px-5 sm:py-5",
        className,
      )}
      data-testid={testId}
    >
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-x-2 gap-y-1 sm:gap-x-4">
        <div className="flex min-w-0 flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-2">
          <Crest logoUrl={brief.homeLogoUrl} name={brief.homeName} compact />
          <span className="min-w-0 max-w-full text-left text-sm font-semibold leading-snug text-[var(--foreground)] sm:text-base">
            {brief.homeName}
          </span>
        </div>

        <div className="text-center px-1" data-testid={testId ? `${testId}-score` : undefined}>
          {scoreLabel ? (
            <p
              className="whitespace-nowrap rounded-xl bg-[var(--surface-2)] px-2 py-2 text-2xl font-bold tabular-nums leading-none tracking-tight text-[var(--foreground)] sm:px-4 sm:text-4xl"
              aria-label={`Resultat ${scoreLabel}`}
            >
              {scoreLabel}
            </p>
          ) : (
            <p className="font-mono text-2xl text-[var(--muted)]">– : –</p>
          )}
        </div>

        <div className="flex min-w-0 flex-col items-end gap-2 sm:flex-row-reverse sm:items-center sm:gap-2">
          <Crest logoUrl={brief.awayLogoUrl} name={brief.awayName} compact />
          <span className="min-w-0 max-w-full text-right text-sm font-semibold leading-snug text-[var(--foreground)] sm:text-base">
            {brief.awayName}
          </span>
        </div>
      </div>

      {metadata ? (
        <p
          className="mt-4 border-t border-[var(--border)] pt-3 text-center text-xs leading-relaxed text-[var(--text-2)] sm:text-sm"
          data-testid={testId ? `${testId}-meta` : undefined}
        >
          {metadata}
        </p>
      ) : null}

      {ownGoals.length > 0 ? (
        <ul className="mt-2 flex flex-wrap justify-center gap-x-3 gap-y-1 text-xs text-[var(--text-2)]">
          {ownGoals.map((goal, index) => (
            <li key={`scorer-${index}`} className="tabular-nums">
              <span>{goal.minuteLabel}</span> {goal.scorer}
              {goal.jerseyNumber != null ? <span> ({goal.jerseyNumber})</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </header>
  );
}