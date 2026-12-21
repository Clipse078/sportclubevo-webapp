"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { useSfvSpieldetails } from "./use-sfv-spieldetails";
import type { SfvSpieldetailsPayload } from "@/lib/matchcenter/sfv-spieldetails-presentation";
import type { SfvSpieldetailsMatchBrief } from "@/lib/matchcenter/sfv-spieldetails-match-brief";
import {
  isRetryableSpieldetailsFailureCode,
  primaryFailureCodeFromSectionErrors,
  userFacingSfvFailureSummary,
} from "@/lib/matchcenter/sfv-spieldetails-fetch-diagnostics";
import SpieldetailsSummaryHeader from "./spieldetails/SpieldetailsSummaryHeader";
import SpieldetailsVerlaufPanel from "./spieldetails/SpieldetailsVerlaufPanel";
import SpieldetailsAufstellungPanel from "./spieldetails/SpieldetailsAufstellungPanel";

type SpieldetailsPanelTab = "verlauf" | "aufstellung";

type Props = {
  matchId: string;
  enabled: boolean;
  matchBrief: SfvSpieldetailsMatchBrief;
  ownSide?: "HOME" | "AWAY" | null;
  autoLoad?: boolean;
  showSummaryHeader?: boolean;
  className?: string;
  testId?: string;
  fetchTimeoutMs?: number;
};

function eventsFeedAvailable(payload: SfvSpieldetailsPayload): boolean {
  return (
    payload.sectionStatus.timeline !== "unavailable" ||
    payload.sectionStatus.goals !== "unavailable"
  );
}

function lineupFeedLoaded(payload: SfvSpieldetailsPayload): boolean {
  return (
    payload.sectionStatus.starters !== "unavailable" ||
    payload.sectionStatus.bench !== "unavailable"
  );
}

function defaultSpieldetailsTab(payload: SfvSpieldetailsPayload): SpieldetailsPanelTab {
  if (eventsFeedAvailable(payload)) return "verlauf";
  if (lineupFeedLoaded(payload)) return "aufstellung";
  return "verlauf";
}

export default function SfvSpieldetailsSurface({
  matchId,
  enabled,
  matchBrief,
  ownSide = null,
  autoLoad = false,
  showSummaryHeader = true,
  className,
  testId = "sfv-spieldetails-surface",
  fetchTimeoutMs,
}: Props) {
  const panelId = useId();
  const tabListId = useId();
  const [activeTab, setActiveTab] = useState<SpieldetailsPanelTab>("verlauf");
  const initialTabForMatchRef = useRef<string | null>(null);
  const {
    loadState,
    payload,
    errorMessage,
    errorKind,
    diagnostics,
    eventsRetryState,
    eventsRetryError,
    lastEventsRetryTimingMs,
    load,
    retryEvents,
  } = useSfvSpieldetails(matchId, enabled, {
    autoLoad,
    fetchTimeoutMs,
  });

  useEffect(() => {
    if (!payload) return;
    if (initialTabForMatchRef.current === matchId) return;
    setActiveTab(defaultSpieldetailsTab(payload));
    initialTabForMatchRef.current = matchId;
  }, [matchId, payload]);

  useEffect(() => {
    if (initialTabForMatchRef.current !== matchId) {
      initialTabForMatchRef.current = null;
      setActiveTab("verlauf");
    }
  }, [matchId]);

  const tabIds = useMemo(
    () => ({
      verlauf: `${tabListId}-verlauf`,
      aufstellung: `${tabListId}-aufstellung`,
    }),
    [tabListId],
  );

  if (!enabled) return null;

  const everySectionFailed =
    payload &&
    loadState === "loaded" &&
    (payload.loadState === "unavailable" ||
      (payload.loadState === "empty" &&
        Object.values(payload.sectionStatus).every((status) => status === "unavailable")));

  const resolvedPrimaryFailure =
    diagnostics?.primaryFailureCode ??
    (payload ? primaryFailureCodeFromSectionErrors(payload) : null) ??
    "unknown";

  const showInitialLoading = (loadState === "loading" || loadState === "idle") && !payload;

  return (
    <div
      className={cn("min-w-0 max-w-full space-y-3 overflow-x-hidden", className)}
      data-testid={testId}
    >
      {showSummaryHeader ? (
        <SpieldetailsSummaryHeader
          brief={matchBrief}
          goals={payload?.goals ?? []}
          testId={`${testId}-header`}
        />
      ) : null}

      {showInitialLoading ? (
        <p role="status" className="text-sm text-[var(--text-2)]" data-testid={`${testId}-loading`}>
          Spieldetails werden geladen…
        </p>
      ) : null}

      {loadState === "error" ? (
        <div role="alert" className="space-y-2 rounded-xl border border-rose-200 bg-rose-50 p-4" data-testid={`${testId}-error`} data-sfv-spieldetails-error-kind={errorKind ?? "unknown"}>
          <p className="text-sm text-[var(--foreground)]">{errorMessage}</p>
          <button
            type="button"
            className="inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-semibold text-[var(--sce-primary)] underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]"
            onClick={() => void load("all")}
          >
            Erneut versuchen
          </button>
        </div>
      ) : null}

      {loadState === "loaded" && payload ? (
        <>
          {payload.loadState === "partial" ? (
            <p className="text-xs text-[var(--muted)]" data-testid={`${testId}-partial`}>
              Einige SFV-Daten sind nicht verfügbar. Angezeigt wird, was vorliegt.
            </p>
          ) : null}

          {everySectionFailed ? (
            <div
              className="space-y-2"
              data-testid={`${testId}-all-unavailable`}
              data-sfv-primary-failure={resolvedPrimaryFailure}
            >
              <p className="text-sm text-[var(--foreground)]">
                {payload
                  ? userFacingSfvFailureSummary(payload, diagnostics)
                  : "SFV-Spieldetails sind für dieses Spiel derzeit nicht abrufbar."}
              </p>
              {isRetryableSpieldetailsFailureCode(resolvedPrimaryFailure) ? (
                <button
                  type="button"
                  className="inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-semibold text-[var(--sce-primary)] underline-offset-2 hover:underline"
                  onClick={() => void load("all")}
                >
                  Erneut versuchen
                </button>
              ) : null}
            </div>
          ) : (
            <>
              <div
                role="tablist"
                aria-label="Spieldetails Abschnitte"
                className="flex gap-1 rounded-lg bg-[var(--surface-2)] p-1"
              >
                {(
                  [
                    { id: "verlauf" as const, label: "Verlauf" },
                    { id: "aufstellung" as const, label: "Aufstellung" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    id={tabIds[tab.id]}
                    aria-selected={activeTab === tab.id}
                    aria-controls={`${panelId}-${tab.id}`}
                    className={cn(
                      "min-h-11 min-w-0 flex-1 rounded-lg px-2 py-2 text-sm font-semibold [overflow-wrap:anywhere]",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]",
                      activeTab === tab.id
                        ? "bg-[var(--surface)] text-[var(--sce-primary)] shadow-sm"
                        : "text-[var(--muted)]",
                    )}
                    onClick={() => setActiveTab(tab.id)}
                    onKeyDown={(event) => {
                      if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
                        event.preventDefault();
                        setActiveTab(activeTab === "verlauf" ? "aufstellung" : "verlauf");
                      }
                    }}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div
                role="tabpanel"
                id={`${panelId}-verlauf`}
                aria-labelledby={tabIds.verlauf}
                hidden={activeTab !== "verlauf"}
                className={activeTab === "verlauf" ? "block" : "hidden"}
              >
                <SpieldetailsVerlaufPanel
                  payload={payload}
                  brief={matchBrief}
                  eventsRetryState={eventsRetryState}
                  eventsRetryError={eventsRetryError}
                  lastEventsRetryTimingMs={lastEventsRetryTimingMs}
                  onRetry={() => void retryEvents()}
                  testId={`${testId}-verlauf`}
                />
              </div>

              <div
                role="tabpanel"
                id={`${panelId}-aufstellung`}
                aria-labelledby={tabIds.aufstellung}
                hidden={activeTab !== "aufstellung"}
                className={activeTab === "aufstellung" ? "block" : "hidden"}
              >
                <SpieldetailsAufstellungPanel
                  payload={payload}
                  brief={matchBrief}
                  ownSide={ownSide}
                  testId={`${testId}-aufstellung`}
                />
              </div>
            </>
          )}
        </>
      ) : null}
    </div>
  );
}