"use client";

import type { SpieldetailsPositionGroup } from "@/lib/matchcenter/sfv-spieldetails-roster-positions";

const LINE_Y: Record<SpieldetailsPositionGroup["line"], string> = {
  tor: "88%",
  abwehr: "70%",
  mittelfeld: "48%",
  angriff: "24%",
  unknown: "10%",
};

type Props = {
  groups: SpieldetailsPositionGroup[];
  testId?: string;
};

export default function SpieldetailsPitchLineup({ groups, testId }: Props) {
  return (
    <div
      className="relative aspect-[3/4] w-full max-w-xs rounded-lg border border-[var(--border)] bg-gradient-to-b from-emerald-600/15 to-emerald-700/10"
      data-testid={testId}
      aria-hidden
    >
      <div className="absolute inset-x-6 top-1/2 h-px bg-[var(--border)]/60" />
      <div className="absolute left-1/2 top-1/2 h-16 w-16 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[var(--border)]/60" />
      {groups
        .filter((group) => group.line !== "unknown")
        .map((group) => (
          <RowLine key={group.line} group={group} />
        ))}
    </div>
  );
}

function RowLine({ group }: { group: SpieldetailsPositionGroup }) {
  const top = LINE_Y[group.line];
  return (
    <ul className="absolute inset-x-2 flex justify-around" style={{ top }}>
      {group.rows.map((row, index) => (
        <li
          key={`${group.line}-${row.displayName}-${index}`}
          className="flex max-w-[4.5rem] flex-col items-center gap-0.5 text-center"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--surface-1)] text-[10px] font-semibold tabular-nums shadow-sm ring-1 ring-[var(--border)]">
            {row.jerseyNumber ?? "–"}
          </span>
          <span className="line-clamp-2 text-[9px] leading-tight text-[var(--foreground)]">
            {row.displayName.split(" ").slice(-1)[0]}
          </span>
        </li>
      ))}
    </ul>
  );
}