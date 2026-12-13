"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui";
import type { UpcomingParticipationEvent } from "@/lib/participation/types";

type Props = {
  teamId: string;
  teamSeasonId: string;
  selectedEvent: UpcomingParticipationEvent | null;
  canSend: boolean;
};

const PRESETS = [
  { id: "ALL_INVITEES", label: "Alle Eingeladenen" },
  { id: "ACCEPTED_ONLY", label: "Nur Zusagen" },
  { id: "DECLINED_ONLY", label: "Nur Absagen" },
  { id: "NOT_RESPONDED", label: "Ohne Rückmeldung" },
] as const;

function eventPayload(selectedEvent: UpcomingParticipationEvent) {
  if (selectedEvent.eventKind === "TRAINING") {
    return {
      eventKind: selectedEvent.eventKind,
      trainingSessionId: selectedEvent.trainingSessionId,
    };
  }
  return {
    eventKind: selectedEvent.eventKind,
    eventId: selectedEvent.eventId,
  };
}

export function EventCommunicationPanel({ teamId, teamSeasonId, selectedEvent, canSend }: Props) {
  const [preset, setPreset] = useState<string>("ALL_INVITEES");
  const [preview, setPreview] = useState<{ previewLabel: string; effectiveCount: number } | null>(null);
  const [bodyText, setBodyText] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const refreshPreview = useCallback(async (signal: AbortSignal) => {
    if (!selectedEvent || !canSend) return;
    const response = await fetch(`/api/teams/${teamId}/events/communication/preview`, {
      signal,
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        teamSeasonId,
        audiencePreset: preset,
        ...eventPayload(selectedEvent),
      }),
    });
    if (!response.ok) throw new Error("Preview unavailable");
    const data = (await response.json()) as { previewLabel: string; effectiveCount: number };
    return data;
  }, [canSend, preset, selectedEvent, teamId, teamSeasonId]);

  useEffect(() => {
    const controller = new AbortController();
    void refreshPreview(controller.signal).then(data => {
      if (!controller.signal.aborted) setPreview(data ?? null);
    }).catch(() => {
      if (!controller.signal.aborted) setPreview({ previewLabel: "Empfängerzahl nicht verfügbar", effectiveCount: 0 });
    });
    return () => controller.abort();
  }, [refreshPreview]);

  if (!canSend || !selectedEvent) return null;

  const previewLabel = preview?.previewLabel;
  const disableSend = pending || !bodyText.trim() || !(preview && preview.effectiveCount > 0);
  const sendCommunication = (kind: string) => {
    startTransition(async () => {
      setMessage(null);
      const response = await fetch(`/api/teams/${teamId}/events/communication/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          teamSeasonId,
          kind,
          audiencePreset: preset,
          bodyText: bodyText.trim(),
          subject: kind === "MESSAGE" ? null : selectedEvent.title,
          ...eventPayload(selectedEvent),
        }),
      });
      if (!response.ok) {
        const err = (await response.json().catch(() => ({}))) as { error?: string };
        setMessage(err.error ?? "Senden fehlgeschlagen.");
        return;
      }
      setMessage("Nachricht wurde gesendet.");
      setBodyText("");
    });
  };

  const remindNoResponse = () => {
    startTransition(async () => {
      setMessage(null);
      const response = await fetch(
        `/api/teams/${teamId}/events/communication/remind-no-response`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            teamSeasonId,
            bodyText: bodyText.trim() || undefined,
            ...eventPayload(selectedEvent),
          }),
        },
      );
      if (!response.ok) {
        const err = (await response.json().catch(() => ({}))) as { error?: string };
        setMessage(err.error ?? "Erinnerung fehlgeschlagen.");
        return;
      }
      setMessage("Erinnerung wurde gesendet.");
    });
  };

  return (
    <div
      className="mt-4 rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/40 p-4"
      data-testid="event-communication-panel"
    >
      <h4 className="text-sm font-semibold text-[var(--foreground)]">Event-Kommunikation</h4>
      <p aria-live="polite" className="mt-1 text-xs text-[var(--muted)]">
        Empfänger für {selectedEvent.title}
        {previewLabel ? ` · ${previewLabel}` : null}
      </p>

      <div role="group" aria-label="Empfänger" className="mt-3 grid grid-cols-1 gap-2 min-[380px]:grid-cols-2 sm:flex sm:flex-wrap">
        {PRESETS.map((item) => (
          <button
            key={item.id}
            aria-pressed={preset === item.id}
            disabled={pending}
            type="button"
            data-testid={`event-comm-preset-${item.id}`}
            className={`min-h-11 rounded-xl border px-2 py-1 text-xs font-medium ${
              preset === item.id
                ? "border-[var(--sce-primary)] bg-[var(--sce-primary)] text-white"
                : "border-[var(--border)]"
            }`}
            onClick={() => {
              if (preset !== item.id) {
                setPreview(null);
                setPreset(item.id);
              }
            }}
          >
            {item.label}
          </button>
        ))}
      </div>

      <textarea
        aria-label="Nachricht"
        className="mt-3 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-base sm:text-sm"
        rows={3}
        placeholder="Nachricht schreiben …"
        value={bodyText}
        onChange={(e) => setBodyText(e.target.value)}
        data-testid="event-comm-body"
      />

      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          className="h-auto min-h-11 max-w-full whitespace-normal rounded-xl py-2 max-sm:w-full"
          disabled={disableSend}
          data-testid="event-comm-send-message"
          onClick={() => sendCommunication("MESSAGE")}
        >
          Nachricht senden
        </Button>
        <Button
          type="button"
          size="sm"
          className="h-auto min-h-11 max-w-full whitespace-normal rounded-xl py-2 max-sm:w-full"
          variant="secondary"
          disabled={disableSend}
          data-testid="event-comm-send-announcement"
          onClick={() => sendCommunication("ANNOUNCEMENT")}
        >
          Mitteilung senden
        </Button>
        <Button
          type="button"
          size="sm"
          className="h-auto min-h-11 max-w-full whitespace-normal rounded-xl py-2 max-sm:w-full"
          variant="secondary"
          disabled={disableSend}
          data-testid="event-comm-send-alert"
          onClick={() => sendCommunication("ALERT")}
        >
          Alarm senden
        </Button>
        <Button
          type="button"
          size="sm"
          className="h-auto min-h-11 max-w-full whitespace-normal rounded-xl py-2 max-sm:w-full"
          variant="secondary"
          disabled={pending}
          data-testid="event-comm-remind-no-response"
          onClick={remindNoResponse}
        >
          Ausstehende Antworten erinnern
        </Button>
      </div>

      <p className="mt-2 text-xs text-[var(--muted)]">Erinnerungen gehen nur an Personen ohne Rückmeldung. Ohne Text wird die Standardnachricht verwendet.</p>

      {message ? (
        <p className="mt-2 text-xs text-[var(--text-2)]" data-testid="event-comm-feedback">
          {message}
        </p>
      ) : null}
    </div>
  );
}
