"use client";

import { sceStatusTone } from "@/lib/design-system/status-tone";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PersonAvatar } from "@/components/shared/PersonAvatar";
import { CalendarClock, ChevronDown } from "lucide-react";
import { SectionCard } from "@/components/ui/page";
import { formatParticipationSummaryLine } from "@/lib/participation/labels";
import type {
  EventParticipationData,
  TeamUpcomingParticipation,
  UpcomingParticipationEvent,
} from "@/lib/participation/types";
import { EventCommunicationPanel } from "@/components/admin/teams/EventCommunicationPanel";
import ActivityPlayerReleaseButton from "@/components/admin/teams/ActivityPlayerReleaseButton";

type Props = {
  teamId: string;
  teamSeasonId: string;
  initialUpcoming: TeamUpcomingParticipation;
  canSendEventCommunication?: boolean;
  canManagePlayerRelease?: boolean;
};

function eventDate(date: string) {
  return date.split("-").reverse().join(".");
}

function eventKey(event: UpcomingParticipationEvent): string {
  return event.eventKind === "TRAINING"
    ? `TRAINING:${event.trainingSessionId}`
    : `${event.eventKind}:${event.eventId}`;
}

function buildEventQuery(event: UpcomingParticipationEvent): string {
  const params = new URLSearchParams({ eventKind: event.eventKind });
  if (event.eventKind === "TRAINING" && event.trainingSessionId) {
    params.set("trainingSessionId", event.trainingSessionId);
  } else if (event.eventId) {
    params.set("eventId", event.eventId);
  }
  return params.toString();
}

export default function TeamParticipationSection({
  teamId,
  teamSeasonId,
  initialUpcoming,
  canSendEventCommunication = false,
  canManagePlayerRelease = false,
}: Props) {
  const upcoming = initialUpcoming;
  const [selectedEventKey, setSelectedEventKey] = useState<string | null>(
    initialUpcoming.events[0] ? eventKey(initialUpcoming.events[0]) : null,
  );
  const [eventData, setEventData] = useState<EventParticipationData | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);

  const selectedEvent = useMemo(
    () => upcoming.events.find((event) => eventKey(event) === selectedEventKey) ?? null,
    [upcoming.events, selectedEventKey],
  );

  const loadEventData = useCallback(
    async (event: UpcomingParticipationEvent, signal: AbortSignal) => {
      setEventData(null);
      setFailed(false);
      setLoading(true);
      try {
        const response = await fetch(
          `/api/teams/${teamId}/team-seasons/${teamSeasonId}/participation/events?${buildEventQuery(event)}`,
          { cache: "no-store", signal },
        );
        if (!response.ok) throw new Error("Participation unavailable");
        const data = (await response.json()) as EventParticipationData;
        if (!signal.aborted) setEventData(data);
      } catch {
        if (!signal.aborted) setFailed(true);
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    },
    [teamId, teamSeasonId],
  );

  useEffect(() => {
    if (selectedEvent) {
      const controller = new AbortController();
      void loadEventData(selectedEvent, controller.signal);
      return () => controller.abort();
    } else {
      setEventData(null);
    }
  }, [selectedEvent, loadEventData, retry]);

  const summaryLine = eventData
    ? formatParticipationSummaryLine(eventData.summary)
    : null;

  return (
    <SectionCard
      title="Teilnahmen"
      description="Rückmeldungen der Spieler und Eltern zu anstehenden Events."
      noPadding
    >
      <div data-testid="team-participation-section">
        {upcoming.events.length === 0 ? (
          <div className="px-4 py-6 text-sm text-[var(--muted)]">
            Keine anstehenden Events für Teilnahme-Rückmeldungen.
          </div>
        ) : (
          <div className="space-y-4">
            {upcoming.events.length > 3 ? (
              <label className="block max-w-xl px-4 pt-4 text-xs font-medium text-[var(--muted)]">
                Termin auswählen
                <span className="relative mt-1 flex min-h-12 items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-[var(--foreground)] focus-within:ring-2 focus-within:ring-[var(--sce-primary)]">
                  <CalendarClock aria-hidden className="size-4 shrink-0 text-[var(--sce-primary)]" />
                  <span aria-hidden className="flex-1 text-sm [overflow-wrap:anywhere]">
                    {selectedEvent && <><span className="block text-xs text-[var(--muted)] sm:inline">{eventDate(selectedEvent.date)} </span>{selectedEvent.title || selectedEvent.eventKindLabel}</>}
                  </span>
                  <ChevronDown aria-hidden className="size-4 shrink-0" />
                  <select aria-label="Termin auswählen" className="absolute inset-0 h-full w-full cursor-pointer text-base opacity-0 forced-colors:opacity-100"
                    value={selectedEventKey ?? ""}
                    onChange={e => setSelectedEventKey(e.target.value)}
                  >
                    {upcoming.events.map(event => (
                      <option key={eventKey(event)} value={eventKey(event)}>
                        {eventDate(event.date)} · {event.title || event.eventKindLabel}
                      </option>
                    ))}
                  </select>
                </span>
              </label>
            ) : (
              <div className="flex flex-wrap gap-2 border-b border-[var(--border)] px-4 py-3">
                {upcoming.events.map((event) => {
                  const key = eventKey(event);
                  const isSelected = key === selectedEventKey;
                  return (
                    <button
                      key={key}
                      aria-pressed={isSelected}
                      type="button"
                      onClick={() => setSelectedEventKey(key)}
                      className={`inline-flex min-h-11 items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition ${
                        isSelected
                          ? "border-[var(--sce-primary)] bg-[var(--sce-primary)]/10 text-[var(--sce-primary)]"
                          : "border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] hover:bg-[var(--surface-2)]"
                      }`}
                      data-testid={`team-participation-event-${key}`}
                    >
                      <CalendarClock className="h-3.5 w-3.5" />
                      <span>
                        {event.eventKindLabel} · {eventDate(event.date)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
            {selectedEvent ? (
              <div key={selectedEventKey} className="px-4 pb-4 [overflow-wrap:anywhere]">
                <div className="mb-3">
                  {upcoming.events.length <= 3 && (
                    <h3 className="text-sm font-semibold text-[var(--foreground)]">
                      {selectedEvent.title}
                    </h3>
                  )}
                  {summaryLine ? (
                    <p
                      aria-live="polite"
                      className="mt-1 text-sm font-semibold text-[var(--foreground)]"
                      data-testid="team-participation-summary"
                    >
                      {summaryLine}
                    </p>
                  ) : null}
                </div>

                {loading ? (
                  <p className="text-sm text-[var(--muted)]">Lade Teilnahmen…</p>
                ) : failed ? (
                  <div role="alert" className="text-sm">
                    Rückmeldungen konnten nicht geladen werden.
                    <button type="button" className="min-h-11 px-3 font-semibold text-[var(--sce-primary)]" onClick={() => setRetry(n => n + 1)}>Erneut versuchen</button>
                  </div>
                ) : eventData && eventData.players.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm max-lg:block max-lg:[&_tbody]:block" data-testid="team-participation-table">
                      <thead className="max-lg:sr-only">
                        <tr className="border-b border-[var(--border)] bg-[var(--surface-2)]/60 text-left text-[11px] uppercase tracking-[0.04em] text-[var(--muted)]">
                          <th className="px-3 py-2.5 font-medium">Spieler</th>
                          <th className="px-3 py-2.5 font-medium">Status</th>
                          <th className="px-3 py-2.5 font-medium">Rückmeldung</th>
                          <th className="px-3 py-2.5 font-medium">Hinweis</th>
                          {canManagePlayerRelease ? (
                            <th className="px-3 py-2.5 font-medium">Freigabe</th>
                          ) : null}
                        </tr>
                      </thead>
                      <tbody>
                        {eventData.players.map((player) => (
                          <tr
                            key={player.personId}
                            className="border-b border-[var(--border)]/70 max-lg:flex max-lg:flex-col max-lg:py-2 max-lg:[&_td]:py-1.5 max-lg:[&_td]:px-0"
                            data-testid={`team-participation-player-${player.personId}`}
                          >
                            <td className="px-3 py-2.5 font-medium">
                              <span className="mr-2 inline-flex align-middle"><PersonAvatar name={player.displayName} size={28} /></span>
                              {player.shirtNumber != null ? `#${player.shirtNumber} ` : ""}
                              {player.displayName}
                            </td>
                            <td className="px-3 py-2.5"><span data-sce-status-tone={sceStatusTone(player.statusLabel)} className="rounded-full bg-[var(--surface-2)] px-2.5 py-1 text-xs font-semibold">{player.statusLabel}</span></td>
                            <td className={player.responseSourceLabel ? "px-3 py-2.5 text-[var(--muted)]" : "hidden px-3 py-2.5 text-[var(--muted)] lg:table-cell"}>
                              <span aria-hidden className="lg:hidden">Rückmeldung · </span>{player.responseSourceLabel ?? "—"}
                            </td>
                            <td className={player.note ? "px-3 py-2.5 text-[var(--muted)]" : "hidden px-3 py-2.5 text-[var(--muted)] lg:table-cell"}>
                              <span aria-hidden className="lg:hidden">Hinweis · </span>{player.note ?? "—"}
                            </td>
                            {canManagePlayerRelease && selectedEvent ? (
                              <td className="px-3 py-2.5">
                                <ActivityPlayerReleaseButton
                                  teamId={teamId}
                                  teamSeasonId={teamSeasonId}
                                  personId={player.personId}
                                  personDisplayName={player.displayName}
                                  canManage={canManagePlayerRelease}
                                  activityContext={{
                                    mode: "ACTIVITY",
                                    eventId:
                                      selectedEvent.eventKind !== "TRAINING"
                                        ? selectedEvent.eventId
                                        : undefined,
                                    trainingSessionId:
                                      selectedEvent.eventKind === "TRAINING"
                                        ? selectedEvent.trainingSessionId
                                        : undefined,
                                    scopeLabel: `${selectedEvent.eventKindLabel} · ${selectedEvent.title}`,
                                  }}
                                  testId={`team-participation-release-${player.personId}`}
                                />
                              </td>
                            ) : null}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-sm text-[var(--muted)]">
                    Kein Spielerkader für die aktuelle Saison vorhanden.
                  </p>
                )}

                <EventCommunicationPanel
                  teamId={teamId}
                  teamSeasonId={teamSeasonId}
                  selectedEvent={selectedEvent}
                  canSend={canSendEventCommunication}
                />
              </div>
            ) : null}
          </div>
        )}
      </div>
    </SectionCard>
  );
}
