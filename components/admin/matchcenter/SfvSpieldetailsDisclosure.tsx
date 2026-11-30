"use client";

import { useId, useState, useCallback, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";
import { useSfvSpieldetails } from "./use-sfv-spieldetails";
import type {
  SfvSpieldetailsCardRow,
  SfvSpieldetailsGoalRow,
  SfvSpieldetailsPayload,
  SfvSpieldetailsPersonRow,
  SfvSpieldetailsSectionKey,
  SfvSpieldetailsSubstitutionRow,
  SfvSpieldetailsTimelineRow,
} from "@/lib/matchcenter/sfv-spieldetails-presentation";

type Props = {
  matchId: string;
  enabled: boolean;
  ownSide?: "HOME" | "AWAY" | null;
  className?: string;
  testId?: string;
};

function sidePrefix(side: "HOME" | "AWAY"): string {
  return side === "HOME" ? "Heim" : "Gast";
}

function sectionUnavailableCopy(section: SfvSpieldetailsSectionKey): string {
  switch (section) {
    case "starters":
      return "Startelf-Daten sind bei SFV derzeit nicht verfügbar.";
    case "bench":
      return "Bank-Daten sind bei SFV derzeit nicht verfügbar.";
    case "goals":
      return "Tordaten sind bei SFV derzeit nicht verfügbar.";
    case "cards":
      return "Kartendaten sind bei SFV derzeit nicht verfügbar.";
    case "substitutions":
      return "Wechseldaten sind bei SFV derzeit nicht verfügbar.";
    case "timeline":
      return "Spielereignisse sind bei SFV derzeit nicht verfügbar.";
    default:
      return "Daten sind bei SFV derzeit nicht verfügbar.";
  }
}

function SpieldetailsSection({
  title,
  sectionKey,
  payload,
  testId,
  children,
}: {
  title: string;
  sectionKey: SfvSpieldetailsSectionKey;
  payload: SfvSpieldetailsPayload;
  testId: string;
  children: ReactNode;
}) {
  const status = payload.sectionStatus[sectionKey];
  return (
    <section className="space-y-1.5" data-testid={`${testId}-section-${sectionKey}`}>
      <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">{title}</h4>
      {status === "unavailable" ? (
        <p className="text-sm text-[var(--muted)]">{sectionUnavailableCopy(sectionKey)}</p>
      ) : (
        children
      )}
    </section>
  );
}

function PersonList({
  title,
  sectionKey,
  rows,
  ownSide,
  emptyLabel,
  payload,
  testId,
}: {
  title: string;
  sectionKey: "starters" | "bench";
  rows: SfvSpieldetailsPersonRow[];
  ownSide: "HOME" | "AWAY" | null;
  emptyLabel: string;
  payload: SfvSpieldetailsPayload;
  testId: string;
}) {
  const status = payload.sectionStatus[sectionKey];
  const filtered =
    ownSide != null ? rows.filter((row) => row.side === ownSide) : rows;

  return (
    <SpieldetailsSection title={title} sectionKey={sectionKey} payload={payload} testId={testId}>
      {status === "unavailable" ? null : filtered.length === 0 ? (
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
    </SpieldetailsSection>
  );
}

function GoalList({
  goals,
  payload,
  testId,
}: {
  goals: SfvSpieldetailsGoalRow[];
  payload: SfvSpieldetailsPayload;
  testId: string;
}) {
  return (
    <SpieldetailsSection title="Tore" sectionKey="goals" payload={payload} testId={testId}>
      {payload.sectionStatus.goals !== "unavailable" && goals.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">Keine Tore erfasst.</p>
      ) : null}
      {goals.length > 0 ? (
        <ul className="space-y-1">
          {goals.map((row, index) => (
            <li key={`goal-${index}`} className="text-sm text-[var(--foreground)]">
              <span className="tabular-nums text-[var(--muted)]">{row.minuteLabel}</span>{" "}
              <span className="text-[var(--muted)]">{sidePrefix(row.side)}</span>{" "}
              {row.scorer}
              {row.jerseyNumber != null ? (
                <span className="text-[var(--muted)]"> ({row.jerseyNumber})</span>
              ) : null}
              {row.detailLabel ? <span className="text-[var(--muted)]"> · {row.detailLabel}</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </SpieldetailsSection>
  );
}

function CardList({
  cards,
  payload,
  testId,
}: {
  cards: SfvSpieldetailsCardRow[];
  payload: SfvSpieldetailsPayload;
  testId: string;
}) {
  return (
    <SpieldetailsSection title="Karten" sectionKey="cards" payload={payload} testId={testId}>
      {payload.sectionStatus.cards !== "unavailable" && cards.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">Keine Karten erfasst.</p>
      ) : null}
      {cards.length > 0 ? (
        <ul className="space-y-1">
          {cards.map((row, index) => (
            <li key={`card-${index}`} className="text-sm text-[var(--foreground)]">
              <span className="tabular-nums text-[var(--muted)]">{row.minuteLabel}</span>{" "}
              <span className="text-[var(--muted)]">{sidePrefix(row.side)}</span>{" "}
              {row.player}
              <span className="text-[var(--muted)]"> · {row.cardLabel}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </SpieldetailsSection>
  );
}

function SubstitutionList({
  substitutions,
  payload,
  testId,
}: {
  substitutions: SfvSpieldetailsSubstitutionRow[];
  payload: SfvSpieldetailsPayload;
  testId: string;
}) {
  return (
    <SpieldetailsSection title="Wechsel" sectionKey="substitutions" payload={payload} testId={testId}>
      {payload.sectionStatus.substitutions !== "unavailable" && substitutions.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">Keine Wechsel erfasst.</p>
      ) : null}
      {substitutions.length > 0 ? (
        <ul className="space-y-1">
          {substitutions.map((row, index) => (
            <li key={`sub-${index}`} className="text-sm text-[var(--foreground)]">
              <span className="tabular-nums text-[var(--muted)]">{row.minuteLabel}</span>{" "}
              <span className="text-[var(--muted)]">{sidePrefix(row.side)}</span> {row.playerOff}
              <span className="text-[var(--muted)]"> → </span>
              {row.playerOn}
            </li>
          ))}
        </ul>
      ) : null}
    </SpieldetailsSection>
  );
}

function TimelineList({
  timeline,
  payload,
  testId,
}: {
  timeline: SfvSpieldetailsTimelineRow[];
  payload: SfvSpieldetailsPayload;
  testId: string;
}) {
  return (
    <SpieldetailsSection title="Spielverlauf" sectionKey="timeline" payload={payload} testId={testId}>
      {payload.sectionStatus.timeline !== "unavailable" && timeline.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">Keine Spielereignisse erfasst.</p>
      ) : null}
      {timeline.length > 0 ? (
        <ul className="space-y-1.5">
          {timeline.map((row, index) => (
            <li key={`tl-${index}`} className="text-sm text-[var(--foreground)]">
              <span className="tabular-nums text-[var(--muted)]">{row.minuteLabel}</span>{" "}
              <span className="text-[var(--muted)]">{sidePrefix(row.side)}</span>{" "}
              {row.primaryText}
              {row.secondaryText ? (
                <span className="text-[var(--muted)]"> · {row.secondaryText}</span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </SpieldetailsSection>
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

  const hasAnyRenderable =
    payload &&
    (payload.loadState !== "empty" ||
      Object.values(payload.sectionStatus).some((status) => status === "unavailable"));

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
              {payload.loadState === "empty" && !hasAnyRenderable ? (
                <p className="text-sm text-[var(--muted)]" data-testid={`${testId}-empty`}>
                  Für dieses Spiel liegen bei SFV keine Spieldetails vor.
                </p>
              ) : (
                <>
                  <PersonList
                    title="Startelf"
                    sectionKey="starters"
                    rows={payload.starters}
                    ownSide={ownSide}
                    emptyLabel="Keine Startelf-Daten."
                    payload={payload}
                    testId={testId}
                  />
                  <PersonList
                    title="Bank"
                    sectionKey="bench"
                    rows={payload.bench}
                    ownSide={ownSide}
                    emptyLabel="Keine Bank-Daten."
                    payload={payload}
                    testId={testId}
                  />
                  <GoalList goals={payload.goals} payload={payload} testId={testId} />
                  <CardList cards={payload.cards} payload={payload} testId={testId} />
                  <SubstitutionList
                    substitutions={payload.substitutions}
                    payload={payload}
                    testId={testId}
                  />
                  <TimelineList timeline={payload.timeline} payload={payload} testId={testId} />
                </>
              )}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}