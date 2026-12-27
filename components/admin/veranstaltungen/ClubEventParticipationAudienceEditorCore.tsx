"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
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

function entryLabel(entry: AudienceEntry) {
  return entry.referenceId.trim() ? formatClubEventParticipationAudienceEntryLabel(entry) : "Nicht mehr verfügbar";
}

const ClubEventParticipationAudienceEditorSession = forwardRef<
  ClubEventParticipationAudienceEditorCoreHandle,
  ClubEventParticipationAudienceEditorCoreProps
>(function ClubEventParticipationAudienceEditorSession(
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
    ? entries.filter(entry => entryLabel(entry).toLocaleLowerCase().includes(query))
    : entries;
  const offset = Math.min(page, Math.max(0, Math.ceil(results.length / size) - 1)) * size;
  const [teams, setTeams] = useState<TeamOption[]>([]);
  const [teamId, setTeamId] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [loadState, setLoadState] = useState<"loading" | "ready" | "denied" | "error">("loading");
  const [serverCanManage, setServerCanManage] = useState(false);
  const canManage = loadState === "ready" && serverCanManage && !disabled;
  const readRequest = useRef<AbortController | null>(null);
  const mounted = useRef(false);
  const writing = useRef(false);

  const clearPrivateState = useCallback((state: "loading" | "denied" | "error") => {
    setEntries([]);
    setTeams([]);
    setTeamId("");
    setFilter("");
    setPage(0);
    setServerCanManage(false);
    setLoadState(state);
  }, []);

  const reload = useCallback(async () => {
    readRequest.current?.abort();
    const request = new AbortController();
    readRequest.current = request;
    clearPrivateState("loading");
    setError(null);
    try {
      const res = await fetch(`/api/events/${eventId}/participation-audience`, {
        cache: "no-store", signal: request.signal,
      });
      const data = (await res.json().catch(() => null)) as { entries?: AudienceEntry[]; canManage?: boolean } | null;
      if (request.signal.aborted) return;
      if (res.status === 401 || res.status === 403) {
        clearPrivateState("denied");
      } else if (!res.ok || !Array.isArray(data?.entries)) {
        clearPrivateState("error");
      } else {
        setEntries(data.entries);
        setServerCanManage(data.canManage === true);
        setLoadState("ready");
      }
    } catch {
      if (!request.signal.aborted) clearPrivateState("error");
    }
  }, [eventId, clearPrivateState]);

  useEffect(() => {
    mounted.current = true;
    void reload();
    return () => { mounted.current = false; readRequest.current?.abort(); };
  }, [reload]);

  useEffect(() => {
    if (!canManage) {
      setTeams([]);
      setTeamId("");
      return;
    }
    const request = new AbortController();
    void fetch("/api/teams", { cache: "no-store", signal: request.signal })
      .then(async (r) => {
        const data = await r.json().catch(() => null);
        if (request.signal.aborted) return;
        if (!r.ok) {
          setTeams([]);
          if (r.status === 401) clearPrivateState("denied");
          else setError("Teams konnten nicht geladen werden.");
          return;
        }
        setTeams(parseTeamsListApiResponse(data));
      })
      .catch(() => {
        if (!request.signal.aborted) setError("Teams konnten nicht geladen werden.");
      });
    return () => request.abort();
  }, [canManage, clearPrivateState]);

  async function addTeamAudience(): Promise<boolean> {
    if (!teamId || !canManage || writing.current) return false;
    writing.current = true;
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
        canManage?: boolean;
      } | null;
      if (!mounted.current) return false;
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) clearPrivateState("denied");
        else if (res.status === 409) clearPrivateState("error");
        setError(data?.error ?? "Teilnehmerkreis konnte nicht gespeichert werden.");
        return false;
      }
      if (Array.isArray(data?.entries)) {
        setEntries(data.entries);
        setServerCanManage(data.canManage === true);
      } else await reload();
      if (!mounted.current) return false;
      applyMutationCollaboration(data, cycleRequested);
      setTeamId("");
      onAudienceMutated?.();
      return true;
    } catch {
      if (mounted.current) { clearPrivateState("error"); setError("Speichern nicht bestätigt. Bitte neu laden und prüfen."); }
      return false;
    } finally {
      writing.current = false;
      if (mounted.current) setPending(false);
    }
  }

  async function removeEntry(entryId: string) {
    if (!canManage || writing.current) return;
    writing.current = true;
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
        canManage?: boolean;
      } | null;
      if (!mounted.current) return;
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) clearPrivateState("denied");
        else if (res.status === 409) clearPrivateState("error");
        setError(data?.error ?? "Eintrag konnte nicht entfernt werden.");
        return;
      }
      if (Array.isArray(data?.entries)) {
        setEntries(data.entries);
        setServerCanManage(data.canManage === true);
      } else await reload();
      if (!mounted.current) return;
      applyMutationCollaboration(data, cycleRequested);
      onAudienceMutated?.();
    } catch {
      if (mounted.current) { clearPrivateState("error"); setError("Entfernen nicht bestätigt. Bitte neu laden und prüfen."); }
    } finally {
      writing.current = false;
      if (mounted.current) setPending(false);
    }
  }

  useImperativeHandle(ref, () => ({
    savePendingSelection: () => addTeamAudience(),
    hasPendingSelection: () => canManage && teamId.length > 0,
  }));

  const showInlineAdd = interaction === "inline";

  return (
    <div className="space-y-3" data-testid="club-event-participation-audience-editor-core">
      {loadState === "loading" && <p role="status" className="text-sm text-[var(--text-2)]">Zielgruppe wird geladen …</p>}
      {loadState === "denied" && <p role="status" className="text-sm text-[var(--text-2)]">Kein Zugriff auf die Zielgruppe.</p>}
      {loadState === "error" && <p role="alert" className="text-sm text-[var(--text-2)]">Zielgruppe konnte nicht geladen werden.</p>}
      {loadState === "ready" && !canManage && <p className="text-xs text-[var(--text-2)]">Nur lesen</p>}
      {loadState !== "loading" && (
        <button type="button" className="fca-button-secondary min-h-10" disabled={pending} onClick={() => void reload()}>Neu laden</button>
      )}
      {canManage && <div className="flex flex-wrap items-center gap-2">
        <label className="block min-w-[12rem] flex-1 space-y-1">
          <span className="fca-label text-xs">Team hinzufügen</span>
          <select
            className="fca-select min-h-[2.375rem] py-2 text-sm leading-normal"
            value={teamId}
            disabled={pending || teams.length === 0}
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
            disabled={pending || !teamId}
            onClick={() => void addTeamAudience()}
            data-testid="club-event-audience-team-add"
          >
            Hinzufügen
          </button>
        ) : null}
      </div>}
      {loadState === "ready" && !entries.length && <p className="text-sm text-[var(--text-2)]">Keine Zielgruppe festgelegt.</p>}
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
              <span className="min-w-0 break-words">{entryLabel(entry)}</span>
              {canManage ? (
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


// Remount the private editor state when the event changes. A late response from
// the previous event must not populate labels or invoke the new event callbacks.
export const ClubEventParticipationAudienceEditorCore = forwardRef<
  ClubEventParticipationAudienceEditorCoreHandle,
  ClubEventParticipationAudienceEditorCoreProps
>(function ClubEventParticipationAudienceEditorCore(props, ref) {
  return <ClubEventParticipationAudienceEditorSession key={props.eventId} {...props} ref={ref} />;
});
