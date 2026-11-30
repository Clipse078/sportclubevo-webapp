"use client";

import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";
import { useSfvSpieldetails } from "./use-sfv-spieldetails";
import type { SfvSpieldetailsPayload } from "@/lib/matchcenter/sfv-spieldetails-presentation";
import type { SfvSpieldetailsMatchBrief } from "@/lib/matchcenter/sfv-spieldetails-match-brief";
import SpieldetailsSummaryHeader from "./spieldetails/SpieldetailsSummaryHeader";
import SpieldetailsVerlaufPanel from "./spieldetails/SpieldetailsVerlaufPanel";
import SpieldetailsAufstellungPanel from "./spieldetails/SpieldetailsAufstellungPanel";

type SpieldetailsPanelTab = "verlauf" | "aufstellung";

type Props = {
  matchId: string;
  enabled: boolean;
  matchBrief: SfvSpieldetailsMatchBrief;
  ownSide?: "HOME" | "AWAY" | null;
  className?: string;
  testId?: string;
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

export default function SfvSpieldetailsDisclosure({
  matchId,
  enabled,
  matchBrief,
  ownSide = null,
  className,
  testId = "sfv-spieldetails-disclosure",
}: Props) {
  const panelId = useId();
  const tabListId = useId();
  const [expanded, setExpanded] = useState(false);
  const [activeTab, setActiveTab] = useState<SpieldetailsPanelTab>("verlauf");
  const { loadState, payload, errorMessage, ensureLoaded, load } = useSfvSpieldetails(matchId, enabled);

  useEffect(() => {
    if (payload) {
      setActiveTab(defaultSpieldetailsTab(payload));
    }
  }, [payload]);

  const toggle = useCallback(() => {
    setExpanded((current) => {
      const next = !current;
      if (next) ensureLoaded();
      return next;
    });
  }, [ensureLoaded]);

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
    payload.loadState === "empty" &&
    Object.values(payload.sectionStatus).every((status) => status === "unavailable");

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
          className={cn(
            "h-4 w-4 shrink-0 text-[var(--muted)] motion-safe:transition-transform",
            expanded && "rotate-180",
          )}
          aria-hidden
        />
      </button>

      {expanded ? (
        <div
          id={panelId}
          role="region"
          aria-label="SFV Spieldetails"
          className="mt-2 min-w-0 max-w-full space-y-3 overflow-x-hidden rounded-xl border border-[var(--border)]/70 bg-[var(--surface-1)] px-3 py-3 sm:px-4"
          data-testid={`${testId}-panel`}
        >
          <SpieldetailsSummaryHeader
            brief={matchBrief}
            goals={payload?.goals ?? []}
            testId={`${testId}-header`}
          />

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
                <div className="space-y-2" data-testid={`${testId}-all-unavailable`}>
                  <p className="text-sm text-[var(--muted)]">
                    SFV-Spieldetails sind für dieses Spiel derzeit nicht abrufbar.
                  </p>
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
                    id={`${panelId}-${activeTab}`}
                    aria-labelledby={tabIds[activeTab]}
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
      ) : null}
    </div>
  );
}