"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PersonAvatar } from "@/components/shared/PersonAvatar";
import { MatchSquadBatch } from "./MatchSquadBatch";
import { SquadPages, squadButton } from "./SquadPages";
import { batchEligible, squadMatches, type SquadAction } from "./squad-list";
import PlanningEditorParticipantsSection from "@/components/admin/shared/planning-editor/PlanningEditorParticipantsSection";
import { Loader2 } from "lucide-react";
import MatchSquadCountsSummary, {
  type MatchSquadAvailabilityFilter,
} from "@/components/admin/matchcenter/MatchSquadCountsSummary";
import MatchAvailabilityCollectionPanel from "@/components/admin/matchcenter/MatchAvailabilityCollectionPanel";
import MatchSquadPlayerList from "@/components/admin/matchcenter/MatchSquadPlayerList";
import ReleasedPlayersDiscoveryPanel from "@/components/admin/matchcenter/ReleasedPlayersDiscoveryPanel";
import ApprovedReleaseAssignmentPanel from "@/components/admin/matchcenter/ApprovedReleaseAssignmentPanel";
import type { ApprovedReleaseAssignmentCandidate } from "@/lib/match-squad/player-release-assignment-candidates";
import PlayerReleasePlanningSheet from "@/components/admin/teams/PlayerReleasePlanningSheet";
import { sortMatchSquadPlayersForPresentation } from "@/lib/match-squad/match-squad-presentation-order";
import { matchSquadRemainingEmptyMessage } from "@/lib/match-squad/remaining-empty-copy";
import {
  mergeActivitySquadClientPayload,
  type ActivitySquadClientPayload,
} from "@/lib/match-squad/activity-squad-client-payload";
import type { MatchSquadPlayerPresentation } from "@/lib/match-squad/types";

type SquadPayload = ActivitySquadClientPayload & {
  approvedReleaseCandidates?: ApprovedReleaseAssignmentCandidate[];
};

export type MatchSquadSectionVariant = "match" | "tournament";

type Props = {
  matchId: string;
  timeZone?: string;
  /** Defaults to match API; tournament uses tournamentcenter activity-squad. */
  variant?: MatchSquadSectionVariant;
  squadApiPath?: string;
};

function resolveSquadApiPath(
  eventId: string,
  variant: MatchSquadSectionVariant,
  override?: string,
): string {
  if (override?.trim()) return override.trim();
  if (variant === "tournament") {
    return `/api/tournamentcenter/${eventId}/activity-squad`;
  }
  return `/api/matchcenter/${eventId}/match-squad`;
}

type SquadApiBody = SquadPayload & { error?: string; code?: string; squad?: SquadPayload };

async function readSquadApiBody(response: Response): Promise<SquadApiBody> {
  const raw = await response.text();
  if (!raw.trim()) {
    throw new Error("Aufgebot konnte nicht geladen werden.");
  }
  try {
    return JSON.parse(raw) as SquadApiBody;
  } catch {
    throw new Error("Aufgebot konnte nicht geladen werden.");
  }
}

function resolveLoadErrorMessage(body: { error?: string }, response: Response): string {
  if (body.error?.trim()) {
    return body.error;
  }
  if (response.status === 401) {
    return "Bitte melden Sie sich erneut an.";
  }
  if (response.status === 403) {
    return "Keine Berechtigung für dieses Aufgebot.";
  }
  if (response.status === 404) {
    return "Spiel nicht gefunden.";
  }
  return "Aufgebot konnte nicht geladen werden.";
}

/** Only structural target-TeamSeason roster rows belong in «Weitere Kaderspieler». */
function isStructuralRemainingRow(player: MatchSquadPlayerPresentation): boolean {
  return player.rosterEligible && !player.externalRelease;
}

export default function MatchSquadSection(props: Props) {
  return <ActivitySquad key={JSON.stringify([props.matchId, props.variant, props.squadApiPath])} {...props} />;
}

function ActivitySquad({
  matchId,
  timeZone = "Europe/Zurich",
  variant = "match",
  squadApiPath,
}: Props) {
  const apiPath = resolveSquadApiPath(matchId, variant, squadApiPath);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<SquadPayload | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [version, setVersion] = useState<string>("");
  const [availabilityFilter, setAvailabilityFilter] =
    useState<MatchSquadAvailabilityFilter>("ALL");
  const [releasePlanningPersonIds, setReleasePlanningPersonIds] = useState<string[] | null>(
    null,
  );
  const [query, setQuery] = useState("");
  const [batch, setBatch] = useState<SquadAction | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const request = useRef<AbortController | null>(null);
  const writing = useRef(false);

  function closeBatch() {
    setBatch(null);
    setReviewing(false);
  }

  const load = useCallback(async () => {
    if (writing.current) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBatch(null);
    setReviewing(false);
    setReleasePlanningPersonIds(null);
    setData(null);
    setSelectedIds([]);
    setVersion("");
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(apiPath, {
        signal: controller.signal,
        cache: "no-store",
      });
      const json = await readSquadApiBody(response);
      if (controller.signal.aborted) return;
      if (!response.ok) {
        throw new Error(resolveLoadErrorMessage(json, response));
      }
      if (json.eventId && json.eventId !== matchId) throw new Error("Aufgebot gehört zu einem anderen Anlass.");
      setSelectedIds(json.selected.map(row => row.personId));
      setVersion(json.version);
      setData(json);
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Aufgebot konnte nicht geladen werden.");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [apiPath, matchId]);

  useEffect(() => {
    void load();
    return () => request.current?.abort();
  }, [load]);

  const editable = Boolean(data?.editable && data.canEdit !== false && version) && !loading;
  const canMutate = editable && !saving;

  async function persist(nextSelectedIds: string[]) {
    if (!canMutate || writing.current) return;
    writing.current = true;
    const previousSelectedIds = selectedIds;
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(apiPath, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          selectedPersonIds: nextSelectedIds,
          expectedVersion: version,
        }),
      });
      if (response.status === 401 || response.status === 403 || response.status === 404) {
        closeBatch();
        setData(null);
        setSelectedIds([]);
        setVersion("");
        setError(resolveLoadErrorMessage({}, response));
        return;
      }
      const json = await readSquadApiBody(response);
      const result = response.status === 409 ? json.squad : json;
      if (result?.eventId && result.eventId !== matchId) throw new Error("Falsches Aufgebot. Bitte neu laden.");
      if (response.status === 409 && json.squad) {
        closeBatch();
        setAvailabilityFilter("ALL");
        setQuery("");
        setData((prev) => mergeActivitySquadClientPayload(prev, json.squad as SquadPayload));
        setSelectedIds(json.squad.selected.map((row) => row.personId));
        setVersion(json.squad.version);
        setError(json.error ?? "Das Aufgebot wurde geändert. Bitte die aktuelle Auswahl prüfen.");
        return;
      }
      if (!response.ok) {
        throw new Error(json.error ?? "Speichern fehlgeschlagen.");
      }
      closeBatch();
      setData((prev) => mergeActivitySquadClientPayload(prev, json));
      setSelectedIds(json.selected.map((row) => row.personId));
      setVersion(json.version);
    } catch (err) {
      setSelectedIds(previousSelectedIds);
      setError(err instanceof Error ? err.message : "Speichern fehlgeschlagen.");
    } finally {
      writing.current = false;
      setSaving(false);
    }
  }

  function togglePerson(personId: string, select: boolean) {
    if (!canMutate || batch || writing.current) return;
    const row = (select ? data?.remaining : data?.selected)?.find(player => player.personId === personId);
    if (!row || !(select ? row.canSelect : row.canRemove)) return;
    const next = select
      ? [...selectedIds, personId]
      : selectedIds.filter((id) => id !== personId);
    setSelectedIds(next);
    void persist(next);
  }

  const { optimisticSelected, optimisticRemaining } = useMemo(() => {
    const rows = new Map<string, MatchSquadPlayerPresentation>();
    for (const row of [...(data?.remaining ?? []), ...(data?.selected ?? [])]) rows.set(row.personId, row);
    const chosen = new Set(selectedIds);
    const all = sortMatchSquadPlayersForPresentation([...rows.values()]);
    return {
      optimisticSelected: all.filter(row => chosen.has(row.personId)),
      optimisticRemaining: all.filter(row => !chosen.has(row.personId) && isStructuralRemainingRow(row)),
    };
  }, [data, selectedIds]);
  const filtered = Boolean(query.trim() || availabilityFilter !== "ALL");
  const filterKey = JSON.stringify([query, availabilityFilter]);
  const matches = squadMatches(query, availabilityFilter);
  const filteredSelected = optimisticSelected.filter(matches);
  const filteredRemaining = optimisticRemaining.filter(matches);
  const planning = filteredSelected.filter(row => row.planningNote);
  const canBatch = canMutate && !optimisticSelected.some(row => row.staleRosterSelection);
  const batchRows = batch === "add" ? filteredRemaining : filteredSelected;
  const canManageAvailability = Boolean(data?.canManageAvailability);

  const releaseContext =
    data?.teamId && data?.teamSeasonId
      ? {
          teamId: data.teamId,
          teamSeasonId: data.teamSeasonId,
          matchId,
          matchLabel:
            variant === "tournament"
              ? data.teamDisplayName
                ? `Turnier · ${data.teamDisplayName}`
                : "Aktuelles Turnier"
              : data.teamDisplayName
                ? `Spiel · ${data.teamDisplayName}`
                : "Aktuelles Spiel",
          canManageRelease: Boolean(data.canManageRelease),
          releaseReadOnly: Boolean(data.releaseReadOnly) || saving,
        }
      : undefined;

  const releasePersonLabels = useMemo(() => {
    const map: Record<string, string> = {};
    for (const row of [...(data?.selected ?? []), ...(data?.remaining ?? [])]) {
      map[row.personId] = row.displayName;
    }
    return map;
  }, [data?.remaining, data?.selected]);

  function openReleasePlanner(personId: string) {
    setReleasePlanningPersonIds([personId]);
  }

  const sectionTestId =
    variant === "tournament" ? "turniere-edit-tournament-squad-section" : "spiele-edit-match-squad-section";
  const squadDescription =
    variant === "tournament"
      ? data?.teamDisplayName
        ? `Saison-Kader ${data.teamDisplayName} — Turnier-spezifische Spielerauswahl`
        : "Turnier-spezifische Spielerauswahl aus dem aktiven Saison-Kader (Hauptteam)"
      : data?.teamDisplayName
        ? `Saison-Kader ${data.teamDisplayName} — Match-spezifische Spielerauswahl`
        : "Match-spezifische Spielerauswahl aus dem aktiven Saison-Kader";

  return (
    <PlanningEditorParticipantsSection
      headingId="spiele-edit-match-squad-heading"
      testId={sectionTestId}
      persisted
      title="Aufgebot"
      description={squadDescription}
    >
      {loading ? (
        <div role="status" className="flex items-center gap-2 py-6 text-sm text-[var(--muted)]" data-testid="match-squad-loading">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          Aufgebot wird geladen…
        </div>
      ) : error ? (
        <div role="alert" className="space-y-2" data-testid="match-squad-error">
          <p className="text-sm text-[var(--destructive)]">{error}</p>
          <button
            type="button"
            onClick={() => void load()}
            className={squadButton}
            data-testid="match-squad-retry"
          >
            Erneut versuchen
          </button>
        </div>
      ) : null}

      {!loading && data?.readOnlyReason ? (
        <p className="mb-3 text-xs text-[var(--muted)]" data-testid="match-squad-readonly-reason">
          {data.readOnlyReason}
        </p>
      ) : null}

      {!loading && variant === "match" && data?.availabilityCollection ? (
        <MatchAvailabilityCollectionPanel
          matchId={matchId}
          timeZone={timeZone}
          meta={data.availabilityCollection}
          canManage={canManageAvailability && !batch && !saving}
          onChanged={() => void load()}
        />
      ) : null}

      {!loading && data?.counts && !reviewing ? (
        <MatchSquadCountsSummary
          counts={data.counts}
          activeFilter={availabilityFilter}
          onFilterChange={setAvailabilityFilter}
        />
      ) : null}

      {!loading && data && !reviewing && (
        <div className="mb-4 flex min-w-0 flex-wrap items-center gap-2">
          <input type="search" ref={search} aria-label="Aufgebot und Kader durchsuchen"
            className="min-h-11 min-w-0 flex-1 basis-52 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-base sm:text-sm"
            placeholder="Name oder #Nummer" value={query}
            onChange={event => setQuery(event.target.value)}
            onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }} />
          {filtered && (
            <button type="button" className={squadButton} onClick={() => {
              setAvailabilityFilter("ALL"); setQuery(""); search.current?.focus();
            }}>Alle anzeigen</button>
          )}
          {filtered && !batch && (
            <span role="status" className="basis-full text-xs text-[var(--muted)]" data-testid="match-squad-availability-filter-active">
              {filteredSelected.length + filteredRemaining.length} Treffer · {optimisticSelected.length - filteredSelected.length} Aufgebotene ausserhalb des Filters
            </span>
          )}
          {canBatch && !batch && (
            <>
              {filteredRemaining.filter(row => batchEligible(row, "add")).length > 1 && (
                <button type="button" className={squadButton} onClick={() => setBatch("add")}>Mehrere aufbieten</button>
              )}
              {filteredSelected.filter(row => batchEligible(row, "remove")).length > 1 && (
                <button type="button" className={squadButton} onClick={() => setBatch("remove")}>Mehrere entfernen</button>
              )}
            </>
          )}
        </div>
      )}

      {!loading && data && batch && editable ? (
        <MatchSquadBatch action={batch} selected={optimisticSelected} remaining={optimisticRemaining}
          matches={batchRows} filterKey={filterKey} saving={saving} reviewing={reviewing}
          onReview={setReviewing} onCancel={() => { closeBatch(); search.current?.focus(); }}
          onSave={ids => { if (canBatch && reviewing) void persist(ids); }} />
      ) : !loading && data ? (
        <div className="space-y-8">
          {planning.length > 0 && (
            <aside aria-label="Einsatz- und Wechselplanung" className="rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] p-4">
              <h3 className="text-sm font-semibold">Einsatz- und Wechselplanung</h3>
              <SquadPages key={filterKey} rows={planning} label="Einsatzhinweise">
                {page => <ul className="mt-2 divide-y divide-[var(--border)]">
                {page.map(player => (
                  <li key={player.personId} className="grid min-w-0 gap-1 py-2 text-sm [overflow-wrap:anywhere] sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] sm:gap-4">
                    <span className="flex min-w-0 items-center gap-2 font-medium">
                      <PersonAvatar name={player.displayName} imageUrl={player.imageUrl} size={24} />
                      <span>
                      {player.shirtNumber != null && <span className="mr-2 text-[var(--sce-color-accent-primary)]">#{player.shirtNumber}</span>}
                      {player.displayName}
                      </span>
                    </span>
                    <span className="whitespace-pre-wrap">{player.planningNote}</span>
                  </li>
                ))}
                </ul>}
              </SquadPages>
              <p className="mt-1 text-xs text-[var(--muted)]">Interne Hinweise{filtered ? " für die gefilterte Auswahl" : " für das gesamte Aufgebot"}. Wechsel werden nicht automatisch ausgelöst.</p>
            </aside>
          )}
          <section aria-labelledby="match-squad-selected-heading">
            <h3
              id="match-squad-selected-heading"
              className="mb-3 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]"
            >
              Aufgeboten · {filteredSelected.length} Spieler
              {filtered ? " (gefiltert)" : ""}
            </h3>
            {filteredSelected.length === 0 ? (
              <p className="text-sm text-[var(--muted)]" data-testid="match-squad-empty-selected">
                {filtered && optimisticSelected.length ? "Keine Aufgebotenen für diesen Filter." : "Noch keine Spieler aufgeboten."}
              </p>
            ) : (
              <MatchSquadPlayerList
                key={filterKey}
                listTestId="match-squad-selected-list"
                players={filteredSelected}
                action="remove"
                canMutate={canMutate}
                onToggle={togglePerson}
                releaseContext={releaseContext}
                onOpenReleasePlanner={releaseContext?.canManageRelease ? openReleasePlanner : undefined}
              />
            )}
          </section>

          <ApprovedReleaseAssignmentPanel
            eventId={matchId}
            variant={variant}
            canMutateSquad={canMutate}
            candidates={data.approvedReleaseCandidates ?? []}
            onAssigned={() => void load()}
          />

          <section aria-labelledby="match-squad-remaining-heading">
            <h3
              id="match-squad-remaining-heading"
              className="mb-3 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]"
            >
              Weitere Kaderspieler · {filteredRemaining.length} Spieler
              {filtered ? " (gefiltert)" : ""}
            </h3>
            {filteredRemaining.length === 0 ? (
              <p
                className="text-sm text-[var(--muted)]"
                data-testid="match-squad-empty-remaining"
                data-roster-total={data.counts?.rosterTotal ?? 0}
              >
                {filtered && optimisticRemaining.length ? "Keine weiteren Kaderspieler für diesen Filter."
                  : matchSquadRemainingEmptyMessage(data.counts?.rosterTotal ?? 0)}
              </p>
            ) : (
              <MatchSquadPlayerList
                key={filterKey}
                listTestId="match-squad-remaining-list"
                players={filteredRemaining}
                action="add"
                canMutate={canMutate}
                onToggle={togglePerson}
                releaseContext={releaseContext}
                onOpenReleasePlanner={releaseContext?.canManageRelease ? openReleasePlanner : undefined}
              />
            )}
          </section>

          {saving ? (
            <p role="status" className="text-xs text-[var(--muted)]" data-testid="match-squad-saving">
              Speichert…
            </p>
          ) : null}

          <ReleasedPlayersDiscoveryPanel
            eventId={matchId}
            variant={variant}
            canMutateSquad={canMutate}
          />
        </div>
      ) : null}

      {releaseContext?.canManageRelease && !releaseContext.releaseReadOnly && releasePlanningPersonIds ? (
        <PlayerReleasePlanningSheet
          open={releasePlanningPersonIds.length > 0}
          onClose={() => setReleasePlanningPersonIds(null)}
          teamId={releaseContext.teamId}
          teamSeasonId={releaseContext.teamSeasonId}
          personIds={releasePlanningPersonIds}
          personLabels={releasePersonLabels}
          personImages={Object.fromEntries(optimisticSelected.concat(optimisticRemaining).map(row => [row.personId, row.imageUrl]))}
          entryPoint="MATCH_AUFGEBOT"
          sourceEventId={matchId}
          timeZone={timeZone}
          onCompleted={() => {
            setReleasePlanningPersonIds(null);
            void load();
          }}
        />
      ) : null}
    </PlanningEditorParticipantsSection>
  );
}
