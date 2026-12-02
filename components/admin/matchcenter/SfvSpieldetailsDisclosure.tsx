"use client";

import { useCallback, useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";
import type { SfvSpieldetailsMatchBrief } from "@/lib/matchcenter/sfv-spieldetails-match-brief";
import SfvSpieldetailsSurface from "./SfvSpieldetailsSurface";

type Props = {
  matchId: string;
  enabled: boolean;
  matchBrief: SfvSpieldetailsMatchBrief;
  ownSide?: "HOME" | "AWAY" | null;
  className?: string;
  testId?: string;
};

/** Legacy collapsible shell — Resultate rows use `SpieldetailsOpenLink` + dedicated page. */
export default function SfvSpieldetailsDisclosure({
  matchId,
  enabled,
  matchBrief,
  ownSide = null,
  className,
  testId = "sfv-spieldetails-disclosure",
}: Props) {
  const [expanded, setExpanded] = useState(false);

  const toggle = useCallback(() => {
    setExpanded((current) => !current);
  }, []);

  if (!enabled) return null;

  return (
    <div
      className={cn("min-w-0 border-t border-[var(--border)]/80 pt-2", className)}
      data-testid={testId}
      data-sfv-spieldetails-expanded={expanded ? "true" : "false"}
    >
      <button
        type="button"
        className={cn(
          "flex w-full items-center justify-between gap-2 rounded-lg px-1 py-1.5 text-left",
          "text-sm font-medium text-[var(--foreground)]",
          "hover:bg-[var(--surface-2)]",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]",
        )}
        aria-expanded={expanded}
        data-testid={`${testId}-toggle`}
        onClick={toggle}
      >
        <span>Spieldetails</span>
        <ChevronRightPlaceholder expanded={expanded} />
      </button>

      {expanded ? (
        <div
          className="mt-2 min-w-0 max-w-full rounded-xl border border-[var(--border)]/70 bg-[var(--surface-1)] px-3 py-3 sm:px-4"
          data-testid={`${testId}-panel`}
        >
          <SfvSpieldetailsSurface
            matchId={matchId}
            enabled
            matchBrief={matchBrief}
            ownSide={ownSide}
            autoLoad
            testId={testId}
          />
        </div>
      ) : null}
    </div>
  );
}

function ChevronRightPlaceholder({ expanded }: { expanded: boolean }) {
  return (
    <ChevronDown
      className={cn(
        "h-4 w-4 shrink-0 text-[var(--muted)] motion-safe:transition-transform",
        expanded && "rotate-180",
      )}
      aria-hidden
    />
  );
}