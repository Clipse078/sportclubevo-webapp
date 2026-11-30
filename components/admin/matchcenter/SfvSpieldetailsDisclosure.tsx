"use client";

import { useId, useState, useCallback } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";
import { useSfvSpieldetails } from "./use-sfv-spieldetails";
import type { SfvSpieldetailsPersonRow } from "@/lib/matchcenter/sfv-spieldetails-presentation";

type Props = {
  matchId: string;
  enabled: boolean;
  ownSide?: "HOME" | "AWAY" | null;
  className?: string;
  testId?: string;
};

function PersonList({
  title,
  rows,
  ownSide,
  emptyLabel,
}: {
  title: string;
  rows: SfvSpieldetailsPersonRow[];
  ownSide: "HOME" | "AWAY" | null;
  emptyLabel: string;
}) {
  const filtered =
    ownSide != null ? rows.filter((row) => row.side === ownSide) : rows;

  return (
    <section className="space-y-1.5" data-testid={`sfv-spieldetails-section-${title.toLowerCase()}`}>
      <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">{title}</h4>
      {filtered.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">{emptyLabel}</p>
      ) : (
        <ul className="space-y-1">
          {filtered.map((row, index) => (
            <li
              key={`${title}-${index}-${row.displayName}`}
              className="flex gap-2 text-sm text-[var(--foreground)]"
            >
              <span className="w-7 shrink-0 tabular-nums text-[var(--muted)]">
                {row.jerseyNumber != null ? row.jerseyNumber : "–"}
              </span>
              <span className="min-w-0 flex-1">
                {row.displayName}
                {row.roleLabel ? (
                  <span className="text-[var(--muted)]"> · {row.roleLabel}</span>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function SfvSpieldetailsDisclosure({
  matchId,
  enabled,
  ownSide = null,
  className,
  testId = "sfv-spieldetails-disclosure",
}: Props) {
  const panelId = useId();
  const [expanded, setExpanded] = useState(false);
  const { loadState, payload, errorMessage, ensureLoaded, load } = useSfvSpieldetails(
    matchId,
    enabled,
  );

  const toggle = useCallback(() => {
    setExpanded((current) => {
      const next = !current;
      if (next) {
        ensureLoaded();
      }
      return next;
    });
  }, [ensureLoaded]);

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
        aria-controls={panelId}
        data-testid={`${testId}-toggle`}
        onClick={toggle}
      >
        <span>Spieldetails</span>
        <ChevronDown
          className={cn("h-4 w-4 shrink-0 text-[var(--muted)] motion-safe:transition-transform", expanded && "rotate-180")}
          aria-hidden
        />
      </button>

      {expanded ? (
        <div
          id={panelId}
          role="region"
          aria-label="SFV Spieldetails"
          className="mt-2 space-y-4 rounded-lg bg-[var(--surface-2)]/60 px-3 py-3"
          data-testid={`${testId}-panel`}
        >
          {loadState === "loading" || loadState === "idle" ? (
            <p className="text-sm text-[var(--muted)]" data-testid={`${testId}-loading`}>
              Spieldetails werden geladen…
            </p>
          ) : null}

          {loadState === "error" ? (
            <div className="space-y-2" data-testid={`${testId}-error`}>
              <p className="text-sm text-[var(--foreground)]">{errorMessage}</p>
              <button
                type="button"
                className="text-sm font-medium text-[var(--sce-primary)] underline-offset-2 hover:underline"
                onClick={() => void load()}
              >
                Erneut versuchen
              </button>
            </div>
          ) : null}

          {loadState === "loaded" && payload ? (
            <div className="space-y-4">
              {payload.loadState === "partial" ? (
                <p className="text-xs text-[var(--muted)]" data-testid={`${testId}-partial`}>
                  Einige SFV-Daten sind nicht verfügbar. Angezeigt wird, was vorliegt.
                </p>
              ) : null}
              {payload.loadState === "empty" ? (
                <p className="text-sm text-[var(--muted)]" data-testid={`${testId}-empty`}>
                  Für dieses Spiel liegen bei SFV keine Aufstellungs- oder Wechseldaten vor.
                </p>
              ) : (
                <>
                  <PersonList
                    title="Startelf"
                    rows={payload.starters}
                    ownSide={ownSide}
                    emptyLabel="Keine Startelf-Daten."
                  />
                  <PersonList
                    title="Bank"
                    rows={payload.bench}
                    ownSide={ownSide}
                    emptyLabel="Keine Bank-Daten."
                  />
                  {payload.substitutions.length > 0 ? (
                    <section className="space-y-1.5">
                      <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                        Wechsel
                      </h4>
                      <ul className="space-y-1">
                        {(ownSide != null
                          ? payload.substitutions.filter((row) => row.side === ownSide)
                          : payload.substitutions
                        ).map((row, index) => (
                          <li key={`sub-${index}`} className="text-sm text-[var(--foreground)]">
                            <span className="tabular-nums text-[var(--muted)]">{row.minuteLabel}</span>{" "}
                            {row.playerOff}
                            <span className="text-[var(--muted)]"> → </span>
                            {row.playerOn}
                          </li>
                        ))}
                      </ul>
                    </section>
                  ) : (
                    <p className="text-sm text-[var(--muted)]">Keine Wechsel erfasst.</p>
                  )}
                </>
              )}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}