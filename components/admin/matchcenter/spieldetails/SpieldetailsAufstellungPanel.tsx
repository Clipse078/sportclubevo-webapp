"use client";

import { useId, useState } from "react";
import { cn } from "@/lib/cn";
import type {
  SfvSpieldetailsPayload,
  SfvSpieldetailsPersonRow,
  SfvSpieldetailsRosterGroup,
} from "@/lib/matchcenter/sfv-spieldetails-presentation";
import type { SfvSpieldetailsMatchBrief } from "@/lib/matchcenter/sfv-spieldetails-match-brief";
import {
  groupStarterRowsByMatchPosition,
  pitchViewSupported,
} from "@/lib/matchcenter/sfv-spieldetails-roster-positions";
import SpieldetailsPitchLineup from "./SpieldetailsPitchLineup";

function PersonRow({ row }: { row: SfvSpieldetailsPersonRow }) {
  return (
    <li className="flex min-w-0 gap-2 text-sm text-[var(--foreground)]">
      <span className="w-7 shrink-0 tabular-nums text-[var(--muted)]">
        {row.jerseyNumber != null ? row.jerseyNumber : "–"}
      </span>
      <span className="min-w-0 flex-1 break-words">
        {row.displayName}
        {row.roleLabel && row.roleLabel.trim() !== "-" ? (
          <span className="text-[var(--muted)]"> · {row.roleLabel.trim()}</span>
        ) : null}
      </span>
    </li>
  );
}

function RosterGroupBlock({
  group,
  testId,
}: {
  group: SfvSpieldetailsRosterGroup;
  testId?: string;
}) {
  const positionGroups =
    group.bucket === "starters" ? groupStarterRowsByMatchPosition(group.rows) : null;

  return (
    <section className="space-y-1.5" data-testid={testId ? `${testId}-${group.bucket}` : undefined}>
      <h5 className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
        {group.title}
      </h5>
      {positionGroups ? (
        <div className="space-y-2">
          {pitchViewSupported(positionGroups) ? (
            <SpieldetailsPitchLineup
              groups={positionGroups}
              testId={testId ? `${testId}-pitch` : undefined}
            />
          ) : null}
          {positionGroups.map((positionGroup) => (
            <div key={positionGroup.line} className="space-y-1">
              <h6 className="text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                {positionGroup.title}
              </h6>
              <ul className="space-y-1">
                {positionGroup.rows.map((row, index) => (
                  <PersonRow key={`${positionGroup.line}-${index}`} row={row} />
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : (
        <ul className="space-y-1">
          {group.rows.map((row: SfvSpieldetailsPersonRow, index: number) => (
            <PersonRow key={`${group.bucket}-${index}-${row.displayName}`} row={row} />
          ))}
        </ul>
      )}
    </section>
  );
}

function SideColumn({
  title,
  groups,
  prioritized,
  testId,
}: {
  title: string;
  groups: SfvSpieldetailsRosterGroup[];
  prioritized: boolean;
  testId?: string;
}) {
  if (groups.length === 0) {
    return (
      <div className={cn("min-w-0 space-y-2", prioritized && "order-first")} data-testid={testId}>
        <h4 className="text-xs font-semibold text-[var(--foreground)]">{title}</h4>
        <p className="text-sm text-[var(--muted)]">Keine Aufstellungsdaten.</p>
      </div>
    );
  }

  return (
    <div className={cn("min-w-0 space-y-3", prioritized && "order-first")} data-testid={testId}>
      <h4 className="text-xs font-semibold text-[var(--foreground)]">{title}</h4>
      {groups.map((group) => (
        <RosterGroupBlock key={group.bucket} group={group} testId={testId} />
      ))}
    </div>
  );
}

type Props = {
  payload: SfvSpieldetailsPayload;
  brief: SfvSpieldetailsMatchBrief;
  ownSide: "HOME" | "AWAY" | null;
  testId?: string;
};

export default function SpieldetailsAufstellungPanel({ payload, brief, ownSide, testId }: Props) {
  const switcherId = useId();
  const lineupUnavailable =
    payload.sectionStatus.starters === "unavailable" && payload.sectionStatus.bench === "unavailable";
  const [mobileSide, setMobileSide] = useState<"HOME" | "AWAY">(
    ownSide ?? brief.clubSide ?? "HOME",
  );

  if (lineupUnavailable) {
    return (
      <p className="text-sm text-[var(--muted)]" data-testid={testId}>
        Aufstellung ist bei SFV derzeit nicht verfügbar.
      </p>
    );
  }

  const clubSide = ownSide ?? brief.clubSide ?? "HOME";
  const homeGroups = ownSide === "AWAY" ? [] : payload.rosterHome;
  const awayGroups = ownSide === "HOME" ? [] : payload.rosterAway;
  const showBothSides = ownSide == null;

  return (
    <div className="space-y-3" data-testid={testId}>
      <div className="flex gap-2 md:hidden" role="tablist" aria-label="Mannschaft Aufstellung">
        {(["HOME", "AWAY"] as const).map((side) => {
          const selected = mobileSide === side;
          const label = side === "HOME" ? brief.homeName : brief.awayName;
          if (!showBothSides && side !== clubSide) return null;
          return (
            <button
              key={side}
              type="button"
              role="tab"
              id={`${switcherId}-${side}`}
              aria-selected={selected}
              className={cn(
                "min-w-0 flex-1 rounded-lg border px-2 py-1.5 text-xs font-medium",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]",
                selected
                  ? "border-[var(--sce-primary)] bg-[var(--sce-primary)]/10 text-[var(--foreground)]"
                  : "border-[var(--border)] text-[var(--muted)]",
              )}
              onClick={() => setMobileSide(side)}
            >
              <span className="block truncate">{label}</span>
            </button>
          );
        })}
      </div>

      <div className="hidden gap-6 md:grid md:grid-cols-2">
        {showBothSides ? (
          <>
            <SideColumn
              title={brief.homeName}
              groups={payload.rosterHome}
              prioritized={clubSide === "HOME"}
              testId={testId ? `${testId}-home-desktop` : undefined}
            />
            <SideColumn
              title={brief.awayName}
              groups={payload.rosterAway}
              prioritized={clubSide === "AWAY"}
              testId={testId ? `${testId}-away-desktop` : undefined}
            />
          </>
        ) : clubSide === "HOME" ? (
          <SideColumn
            title={brief.homeName}
            groups={homeGroups.length > 0 ? homeGroups : payload.rosterHome}
            prioritized
            testId={testId ? `${testId}-own-desktop` : undefined}
          />
        ) : (
          <SideColumn
            title={brief.awayName}
            groups={awayGroups.length > 0 ? awayGroups : payload.rosterAway}
            prioritized
            testId={testId ? `${testId}-own-desktop` : undefined}
          />
        )}
      </div>

      <div className="md:hidden">
        {mobileSide === "HOME" ? (
          <SideColumn
            title={brief.homeName}
            groups={showBothSides ? payload.rosterHome : homeGroups.length > 0 ? homeGroups : payload.rosterHome}
            prioritized={clubSide === "HOME"}
            testId={testId ? `${testId}-home-mobile` : undefined}
          />
        ) : (
          <SideColumn
            title={brief.awayName}
            groups={showBothSides ? payload.rosterAway : awayGroups.length > 0 ? awayGroups : payload.rosterAway}
            prioritized={clubSide === "AWAY"}
            testId={testId ? `${testId}-away-mobile` : undefined}
          />
        )}
      </div>
    </div>
  );
}