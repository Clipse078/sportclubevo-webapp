"use client";

import Image from "next/image";
import { cn } from "@/lib/cn";
import type { SfvSpieldetailsGoalRow } from "@/lib/matchcenter/sfv-spieldetails-presentation";
import type { SfvSpieldetailsMatchBrief } from "@/lib/matchcenter/sfv-spieldetails-match-brief";

function Crest({ logoUrl, name }: { logoUrl: string | null; name: string }) {
  if (logoUrl) {
    return (
      <Image
        src={logoUrl}
        alt=""
        width={40}
        height={40}
        className="h-10 w-10 shrink-0 rounded-full object-contain"
        unoptimized
      />
    );
  }
  return (
    <span
      aria-hidden
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--surface-2)] text-xs font-semibold text-[var(--muted)]"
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
    <header className={cn("space-y-3", className)} data-testid={testId}>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-4">
        <div className="flex min-w-0 items-center gap-2">
          <Crest logoUrl={brief.homeLogoUrl} name={brief.homeName} />
          <span className="min-w-0 break-words text-sm font-semibold leading-snug text-[var(--foreground)]">
            {brief.homeName}
          </span>
        </div>

        <div className="text-center" data-testid={testId ? `${testId}-score` : undefined}>
          {scoreLabel ? (
            <p
              className="font-mono text-2xl font-semibold tabular-nums tracking-tight text-[var(--foreground)] sm:text-3xl"
              aria-label={`Resultat ${scoreLabel}`}
            >
              {scoreLabel}
            </p>
          ) : (
            <p className="text-sm text-[var(--muted)]">– : –</p>
          )}
        </div>

        <div className="flex min-w-0 items-center justify-end gap-2 text-right">
          <span className="min-w-0 break-words text-sm font-semibold leading-snug text-[var(--foreground)]">
            {brief.awayName}
          </span>
          <Crest logoUrl={brief.awayLogoUrl} name={brief.awayName} />
        </div>
      </div>

      {metadata ? (
        <p className="text-center text-xs text-[var(--muted)]" data-testid={testId ? `${testId}-meta` : undefined}>
          {metadata}
        </p>
      ) : null}

      {ownGoals.length > 0 ? (
        <ul className="flex flex-wrap justify-center gap-x-3 gap-y-1 text-xs text-[var(--foreground)]">
          {ownGoals.map((goal, index) => (
            <li key={`scorer-${index}`} className="tabular-nums">
              <span className="text-[var(--muted)]">{goal.minuteLabel}</span> {goal.scorer}
              {goal.jerseyNumber != null ? (
                <span className="text-[var(--muted)]"> ({goal.jerseyNumber})</span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </header>
  );
}