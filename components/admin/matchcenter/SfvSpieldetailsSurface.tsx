"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { cn } from "@/lib/cn";
import { useSfvSpieldetails } from "./use-sfv-spieldetails";
import type { SfvSpieldetailsPayload } from "@/lib/matchcenter/sfv-spieldetails-presentation";
import type { SfvSpieldetailsMatchBrief } from "@/lib/matchcenter/sfv-spieldetails-match-brief";
import {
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
  const { loadState, payload, errorMessage, errorKind, diagnostics, load } = useSfvSpieldetails(
    matchId,
    enabled,
    {
      autoLoad,
      fetchTimeoutMs,
    },
  );

  useEffect(() => {
    if (payload) {
      setActiveTab(defaultSpieldetailsTab(payload));
    }
  }, [payload]);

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

      {loadState === "loading" || loadState === "idle" ? (
        <p className="text-sm text-[var(--muted)]" data-testid={`${testId}-loading`}>
          Spieldetails werden geladen…
        </p>
      ) : null}

      {loadState === "error" ? (
        <div className="space-y-2" data-testid={`${testId}-error`} data-sfv-spieldetails-error-kind={errorKind ?? "unknown"}>
          <p className="text-sm text-[var(--foreground)]">{errorMessage}</p>
          <button
            type="button"
            className="text-sm font-medium text-[var(--sce-primary)] underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]"
            onClick={() => void load()}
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
              {diagnostics?.primaryFailureCode ? (
                <p className="text-xs text-[var(--muted)]" data-testid={`${testId}-sfv-phase`}>
                  SFV-Phase: {diagnostics.primaryFailureCode}
                  {diagnostics.operatorHint ? ` — ${diagnostics.operatorHint}` : null}
                </p>
              ) : null}
              <button
                type="button"
                className="text-sm font-medium text-[var(--sce-primary)] underline-offset-2 hover:underline"
                onClick={() => void load()}
              >
                Erneut versuchen
              </button>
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
                      "min-w-0 flex-1 rounded-md px-3 py-1.5 text-sm font-medium",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]",
                      activeTab === tab.id
                        ? "bg-[var(--surface-1)] text-[var(--foreground)] shadow-sm"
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
                  onRetry={() => void load()}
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