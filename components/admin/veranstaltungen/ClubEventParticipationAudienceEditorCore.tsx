"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useState,
} from "react";
import { useTranslations } from "next-intl";
import { useCollaborationMutation } from "@/lib/collaboration/client/use-collaboration-mutation";
import { formatClubEventParticipationAudienceEntryLabel } from "@/lib/collaboration/club-event/club-event-audience-presentation";
import { parseTeamsListApiResponse } from "@/lib/teams/parse-teams-list-api-response";

type AudienceEntry = {
  id: string;
  kind: string;
  label: string;
  referenceId: string;
};

type TeamOption = { id: string; name: string };

export type ClubEventParticipationAudienceEditorInteraction = "inline" | "contextual";

export type ClubEventParticipationAudienceEditorCoreProps = {
  eventId: string;
  disabled?: boolean;
  interaction?: ClubEventParticipationAudienceEditorInteraction;
  onAudienceMutated?: () => void;
};

export type ClubEventParticipationAudienceEditorCoreHandle = {
  savePendingSelection: () => Promise<boolean>;
  hasPendingSelection: () => boolean;
};

export const ClubEventParticipationAudienceEditorCore = forwardRef<
  ClubEventParticipationAudienceEditorCoreHandle,
  ClubEventParticipationAudienceEditorCoreProps
>(function ClubEventParticipationAudienceEditorCore(
  { eventId, disabled, interaction = "inline", onAudienceMutated },
  ref,
) {
  const tf = useTranslations("Veranstaltungen.editor.fields");
  const { attachCycleBaseline, applyMutationCollaboration } = useCollaborationMutation(
    "CLUB_EVENT",
    eventId,
  );
  const [entries, setEntries] = useState<AudienceEntry[]>([]);
  const [filter, setFilter] = useState("");
  const [page, setPage] = useState(0);
  const size = 20;
  const query = entries.length > size ? filter.trim().toLocaleLowerCase() : "";
  const results = query
    ? entries.filter(entry => formatClubEventParticipationAudienceEntryLabel(entry).toLocaleLowerCase().includes(query))
    : entries;
  const offset = Math.min(page, Math.max(0, Math.ceil(results.length / size) - 1)) * size;
  const [teams, setTeams] = useState<TeamOption[]>([]);
  const [teamId, setTeamId] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const res = await fetch(`/api/events/${eventId}/participation-audience`, { cache: "no-store" });
    const data = (await res.json().catch(() => null)) as { entries?: AudienceEntry[] } | null;
    if (res.ok && data?.entries) setEntries(data.entries);
  }, [eventId]);

  useEffect(() => {
    void reload();
    void fetch("/api/teams", { cache: "no-store" })
      .then(async (r) => {
        const data = await r.json().catch(() => null);
        if (!r.ok) {
          setTeams([]);
          return;
        }
        setTeams(parseTeamsListApiResponse(data));
      })
      .catch(() => setTeams([]));
  }, [reload]);

  async function addTeamAudience(): Promise<boolean> {
    if (!teamId) return false;
    setPending(true);
    setError(null);
    try {
      const { payload, cycleRequested } = attachCycleBaseline({ kind: "TEAM", teamId });
      const res = await fetch(`/api/events/${eventId}/participation-audience`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
        entries?: AudienceEntry[];
        collaboration?: unknown;
      } | null;
      if (!res.ok) {
        setError(data?.error ?? "Teilnehmerkreis konnte nicht gespeichert werden.");
        return false;
      }
      if (data?.entries) setEntries(data.entries);
      applyMutationCollaboration(data, cycleRequested);
      setTeamId("");
      onAudienceMutated?.();
      return true;
    } finally {
      setPending(false);
    }
  }

  async function removeEntry(entryId: string) {
    setPending(true);
    setError(null);
    try {
      const { payload, cycleRequested } = attachCycleBaseline({});
      const res = await fetch(`/api/events/${eventId}/participation-audience/${entryId}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
        entries?: AudienceEntry[];
        collaboration?: unknown;
      } | null;
      if (!res.ok) {
        setError(data?.error ?? "Eintrag konnte nicht entfernt werden.");
        return;
      }
      if (data?.entries) setEntries(data.entries);
      else await reload();
      applyMutationCollaboration(data, cycleRequested);
      onAudienceMutated?.();
    } finally {
      setPending(false);
    }
  }

  useImperativeHandle(ref, () => ({
    savePendingSelection: () => addTeamAudience(),
    hasPendingSelection: () => teamId.length > 0,
  }));

  const showInlineAdd = interaction === "inline";

  return (
    <div className="space-y-3" data-testid="club-event-participation-audience-editor-core">
      <p className="text-xs text-[var(--text-2)]">
        Zielgruppe für Teilnahme/RSVP — Team, Org-Einheit, Rolle oder einzelne Person (kanonisches
        Event-Modell).
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <label className="block min-w-[12rem] flex-1 space-y-1">
          <span className="fca-label text-xs">Team hinzufügen</span>
          <select
            className="fca-select min-h-[2.375rem] py-2 text-sm leading-normal"
            value={teamId}
            disabled={disabled || pending || teams.length === 0}
            onChange={(e) => setTeamId(e.target.value)}
            data-testid="club-event-audience-team-select"
          >
            <option value="">
              {teams.length === 0 ? tf("teamSelectEmpty") : tf("teamSelectPlaceholder")}
            </option>
            {teams.map((team) => (
              <option key={team.id} value={team.id}>
                {team.name}
              </option>
            ))}
          </select>
        </label>
        {showInlineAdd ? (
          <button
            type="button"
            className="fca-button-secondary min-h-[2.375rem] self-end sm:self-auto"
            disabled={disabled || pending || !teamId}
            onClick={() => void addTeamAudience()}
            data-testid="club-event-audience-team-add"
          >
            Hinzufügen
          </button>
        ) : null}
      </div>
      {entries.length > size && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <input type="search" className="min-w-0 w-full sm:w-auto grow rounded-lg border px-3 py-2"
            aria-label="Zielgruppe durchsuchen" placeholder="Zielgruppe durchsuchen"
            value={filter} onChange={e => { setFilter(e.target.value); setPage(0); }}
            onKeyDown={e => { if (e.key === "Enter") e.preventDefault(); }} />
          <span role="status" className="tabular-nums">
            {results.length ? (offset + 1) + "–" + Math.min(offset + size, results.length) + " von " + results.length : "Keine Treffer"}
          </span>
          <button type="button" className="fca-button-secondary min-h-10" disabled={!offset}
            onClick={() => setPage(offset / size - 1)}>Zurück</button>
          <button type="button" className="fca-button-secondary min-h-10" disabled={offset + size >= results.length}
            onClick={() => setPage(offset / size + 1)}>Weiter</button>
        </div>
      )}
      {entries.length > 0 ? (
        <ul className="space-y-1 text-sm" data-testid="club-event-audience-list">
          {results.slice(offset, offset + size).map((entry) => (
            <li
              key={entry.id}
              className="flex items-center justify-between gap-2 rounded-md border border-[var(--border)]/60 px-2 py-1.5"
              data-testid="club-event-audience-entry"
              data-audience-kind={entry.kind}
            >
              <span className="min-w-0 break-words">{formatClubEventParticipationAudienceEntryLabel(entry)}</span>
              {!disabled ? (
                <button
                  type="button"
                  className="text-xs text-[var(--destructive)] hover:underline"
                  disabled={pending}
                  onClick={() => void removeEntry(entry.id)}
                  data-testid="club-event-audience-entry-remove"
                >
                  Entfernen
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {error ? (
        <p className="text-xs text-rose-600" role="alert" data-testid="club-event-audience-error">
          {error}
        </p>
      ) : null}
    </div>
  );
});
