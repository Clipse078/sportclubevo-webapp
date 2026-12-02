"use client";

import Image from "next/image";
import { cn } from "@/lib/cn";
import type { SfvSpieldetailsGoalRow } from "@/lib/matchcenter/sfv-spieldetails-presentation";
import type { SfvSpieldetailsMatchBrief } from "@/lib/matchcenter/sfv-spieldetails-match-brief";

function Crest({ logoUrl, name, compact }: { logoUrl: string | null; name: string; compact?: boolean }) {
  const size = compact ? "h-8 w-8 text-[10px]" : "h-10 w-10 text-xs";
  if (logoUrl) {
    return (
      <Image
        src={logoUrl}
        alt=""
        width={compact ? 32 : 40}
        height={compact ? 32 : 40}
        className={cn("shrink-0 rounded-full object-contain", size)}
        unoptimized
      />
    );
  }
  return (
    <span
      aria-hidden
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full bg-[var(--surface-1)] font-semibold text-[var(--muted)]",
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
        "-mx-0.5 rounded-2xl border border-[var(--border)]/80 bg-gradient-to-b from-[var(--surface-2)]/90 to-[var(--surface-1)] px-3 py-4 shadow-sm sm:px-4 sm:py-5",
        className,
      )}
      data-testid={testId}
    >
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-x-2 gap-y-1 sm:gap-x-4">
        <div className="flex min-w-0 flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-2">
          <Crest logoUrl={brief.homeLogoUrl} name={brief.homeName} compact />
          <span className="min-w-0 break-words text-left text-xs font-medium leading-snug text-[var(--foreground)] sm:text-sm">
            {brief.homeName}
          </span>
        </div>

        <div className="text-center px-1" data-testid={testId ? `${testId}-score` : undefined}>
          {scoreLabel ? (
            <p
              className="font-mono text-4xl font-bold tabular-nums leading-none tracking-tight text-[var(--foreground)] sm:text-5xl"
              aria-label={`Resultat ${scoreLabel}`}
            >
              {scoreLabel}
            </p>
          ) : (
            <p className="font-mono text-2xl text-[var(--muted)]">– : –</p>
          )}
        </div>

        <div className="flex min-w-0 flex-col items-end gap-1 sm:flex-row-reverse sm:items-center sm:gap-2">
          <Crest logoUrl={brief.awayLogoUrl} name={brief.awayName} compact />
          <span className="min-w-0 break-words text-right text-xs font-medium leading-snug text-[var(--foreground)] sm:text-sm">
            {brief.awayName}
          </span>
        </div>
      </div>

      {metadata ? (
        <p
          className="mt-3 text-center text-[11px] leading-relaxed text-[var(--muted)] sm:text-xs"
          data-testid={testId ? `${testId}-meta` : undefined}
        >
          {metadata}
        </p>
      ) : null}

      {ownGoals.length > 0 ? (
        <ul className="mt-2 flex flex-wrap justify-center gap-x-3 gap-y-0.5 text-[11px] text-[var(--muted)]">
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