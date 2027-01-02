"use client";
import { SelectionActions } from "@/components/sce/list-selector/SelectionActions";
import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";
import { SwitchToggle, SwitchThumb } from "@/components/ui/SwitchToggle";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

type CandidateTeam = {
  id: string;
  name: string;
  slug: string;
  hasOrgUnitHistory: boolean;
  sourceSeasonName?: string | null;
  hasImmediateActiveSource?: boolean;
  sourceRevision?: string;
  sourceUnits?: {name:string;isPrimary:boolean}[];
  needsPrimaryReview?: boolean;
  sportOffer?: { tournamentOnly: boolean; standingsEnabled: boolean } | null;
};

// A stable Team can still exist after an inactive or missing seasonal placement.
// Only a confirmed active source is eligible for automatic/bulk preselection.
function hasActiveSource(team: CandidateTeam) {
  return team.hasImmediateActiveSource ?? Boolean(team.sourceSeasonName);
}

function sportOfferHint(offer: CandidateTeam["sportOffer"]) {
  if (!offer) return null;
  if (offer.tournamentOnly) return "Turniere statt Einzelspiele";
  return offer.standingsEnabled ? null : "Rangliste ausgeblendet";
}

type BulkRolloverOutcome = {
  teamId: string;
  teamName: string;
  status:
    | "CREATED"
    | "ALREADY_PRESENT"
    | "REJECTED_NOT_FOUND"
    | "REJECTED_TENANT_MISMATCH"
    | "REJECTED_INACTIVE"
    | "REJECTED_ERROR";
  hasOrgUnit?: boolean;
  needsPrimaryReview?: boolean;
  message: string;
};

type BulkRolloverResult = {
  outcomes: BulkRolloverOutcome[];
  createdCount: number;
  alreadyPresentCount: number;
  rejectedCount: number;
  sportOfferCarriedCount?: number;
};

type TeamRolloverPanelProps = {
  seasonId: string;
  seasonName: string;
};

const outcomeLabel: Record<BulkRolloverOutcome["status"], string> = {
  CREATED: "übernommen",
  ALREADY_PRESENT: "bereits registriert",
  REJECTED_NOT_FOUND: "abgelehnt",
  REJECTED_TENANT_MISMATCH: "abgelehnt",
  REJECTED_INACTIVE: "abgelehnt",
  REJECTED_ERROR: "abgelehnt",
};

const outcomeTone: Record<BulkRolloverOutcome["status"], string> = {
  CREATED: "text-emerald-600",
  ALREADY_PRESENT: "text-[var(--muted)]",
  REJECTED_NOT_FOUND: "text-rose-600",
  REJECTED_TENANT_MISMATCH: "text-rose-600",
  REJECTED_INACTIVE: "text-rose-600",
  REJECTED_ERROR: "text-rose-600",
};

/**
 * ADMIN-MASTERDATA-UX-01-C2 — "Teams übernehmen".
 *
 * Bulk entry point for establishing the TeamSeason relationship between the
 * given Season and any number of existing active tenant Teams in one
 * operation. Never creates new Team records — reuses the same canonical
 * TeamSeason materialization used by the single-Team registration wizard
 * (see app/api/seasons/[seasonId]/team-rollover/route.ts →
 * lib/teams/team-registration-service.ts#bulkRegisterExistingTeamsForSeason).
 *
 * Works for any target Season regardless of Season.isActive — establishing
 * the TeamSeason rows here never requires the Season to be "AKTUELL" first.
 */
export default function TeamRolloverPanel(props: TeamRolloverPanelProps) {
  return <SeasonTeamPicker key={props.seasonId} {...props} />;
}

function SeasonTeamPicker({ seasonId, seasonName }: TeamRolloverPanelProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<CandidateTeam[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [result, setResult] = useState<BulkRolloverResult | null>(null);
  const [carrySportOffer, setCarrySportOffer] = useState(false);

  const [query, setQuery] = useState("");
  const [view, setView] = useState("all");
  const [page, setPage] = useState(0);
  const read = useRef<AbortController | null>(null);
  const saving = useRef(false);
  useEffect(() => () => read.current?.abort(), []);

  const term = query.trim().toLowerCase();
  const matches = candidates.filter(team =>
    (!term || team.name.toLowerCase().includes(term) || team.slug.toLowerCase().includes(term)) &&
    (view === "all" || (view === "selected" ? selectedIds.has(team.id) : !team.hasOrgUnitHistory)),
  );
  const pageSize = 25;
  const lastPage = Math.max(0, Math.ceil(matches.length / pageSize) - 1);
  const start = Math.min(lastPage, page) * pageSize;
  const displayed = matches.slice(start, start + pageSize);
  const selectedMatches = matches.filter(team => selectedIds.has(team.id)).length;
  const hiddenCount = selectedIds.size - selectedMatches;
  const bulkMatches = matches.filter(hasActiveSource);
  const selectedBulkMatches = bulkMatches.filter(team => selectedIds.has(team.id)).length;
  const manualMatches = matches.length - bulkMatches.length;
  const selectedWithSportOffer = candidates.filter(team => selectedIds.has(team.id) && sportOfferHint(team.sportOffer)).length;
  const applySportOffer = carrySportOffer && selectedWithSportOffer > 0;

  function changeMatches(add: boolean) {
    setSelectedIds(previous => {
      const next = new Set(previous);
      for (const team of bulkMatches) {
        if (add) next.add(team.id);
        else next.delete(team.id);
      }
      return next;
    });
  }

  async function openPanel() {
    read.current?.abort();
    const controller = new AbortController();
    read.current = controller;
    setCandidates([]);
    setSelectedIds(new Set());
    setCarrySportOffer(false);
    setPage(0);
    setQuery("");
    setView("all");
    setIsOpen(true);
    setResult(null);
    setLoadError(null);
    setLoading(true);

    try {
      const response = await fetch(`/api/seasons/${seasonId}/team-rollover`, {
        signal: controller.signal,
        cache: "no-store",
      });
      const data = await response.json().catch(() => null);

      if (controller.signal.aborted) return;
      if (!response.ok || !Array.isArray(data?.candidates)) {
        throw new Error(data?.error ?? "Teams konnten nicht geladen werden.");
      }

      const items: CandidateTeam[] = data.candidates;
      const loaded = [...new Map(items.map(team => [team.id, team] as const)).values()];
      setCandidates(loaded);
      // Stable active teams with no eligible seasonal source remain available,
      // but require an explicit per-team choice. Missing OrgUnit history
      // alone does not exclude a team with an active seasonal source.
      setSelectedIds(new Set(loaded.filter(hasActiveSource).map(t => t.id)));
    } catch (error) {
      if (controller.signal.aborted) return;
      setLoadError(error instanceof Error ? error.message : "Ein Fehler ist aufgetreten.");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  function closePanel() {
    read.current?.abort();
    setIsOpen(false);
    setResult(null);
  }

  function toggleTeam(teamId: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(teamId)) {
        next.delete(teamId);
      } else {
        next.add(teamId);
      }
      return next;
    });
  }

  async function handleConfirm() {
    if (saving.current || loading || result || !selectedIds.size || hiddenCount) return;
    saving.current = true;

    setSubmitting(true);
    setLoadError(null);

    try {
      const response = await fetch(`/api/seasons/${seasonId}/team-rollover`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ teamIds: [...selectedIds], ...(applySportOffer && { carrySportOffer: true }),
          ...(candidates.filter(team=>selectedIds.has(team.id)).every(team=>team.sourceRevision) && {
            sourceRevisions:Object.fromEntries(candidates.filter(team=>selectedIds.has(team.id)).map(team=>[team.id,team.sourceRevision])),
          }) }),
      });

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(data?.error ?? "Teams konnten nicht übernommen werden.");
      }

      setResult(data as BulkRolloverResult);
      router.refresh();
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Ein Fehler ist aufgetreten.");
    } finally {
      saving.current = false;
      setSubmitting(false);
    }
  }

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={openPanel}
        className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-white px-3 text-xs font-medium text-[var(--text-2)] transition hover:bg-[var(--surface-2)]"
      >
        <ProductDomainSceIcon name="people" size={12} />
        Teams übernehmen
      </button>
    );
  }

  return (
    <div className="mt-4 min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3.5">
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 text-xs font-semibold [overflow-wrap:anywhere] text-[var(--foreground)]">
          Teams für „{seasonName}“ übernehmen
        </p>
        <button
          type="button"
          onClick={closePanel}
          disabled={submitting}
          className="min-h-11 text-xs font-medium text-[var(--muted)] hover:text-[var(--foreground)]"
        >
          Schliessen
        </button>
      </div>

      {loading ? (
        <p role="status" className="mt-3 flex items-center gap-2 text-xs text-[var(--muted)]">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Teams werden geladen…
        </p>
      ) : null}

      {loadError && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <p role="alert" className="text-xs text-rose-600">{loadError}</p>
          {!candidates.length && (
            <button type="button" className="min-h-11 text-sm underline" onClick={openPanel}>
              Erneut laden
            </button>
          )}
        </div>
      )}

      {!loading && !result && candidates.length === 0 && !loadError ? (
        <p className="mt-3 text-xs text-[var(--muted)]">
          Keine aktiven Teams verfügbar, die noch nicht für diese Saison registriert sind.
        </p>
      ) : null}

      {!loading && !result && candidates.length > 0 ? (
        <>
          <p className="mt-2 text-xs text-[var(--muted)]">
            Teams mit aktiver Zuordnung in der unmittelbar vorherigen Saison sind vorausgewählt. Andere Teams
            können einzeln ausgewählt werden. Passende Organisationseinheiten aus der letzten aktiven
            früheren Team-Saison werden übernommen.
          </p>
          {candidates.length >= 5 && (
            <div className="mt-3 grid min-w-0 gap-2 sm:grid-cols-2">
              <input type="search" aria-label="Teams suchen" placeholder="Team suchen"
                disabled={submitting} value={query} onChange={event => { setPage(0); setQuery(event.target.value); }}
                className="min-h-11 min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3" />
              <select aria-label="Teamansicht" value={view} disabled={submitting}
                onChange={event => { setPage(0); setView(event.target.value); }}
                className="min-h-11 min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3">
                <option value="all">Alle Teams ({candidates.length})</option>
                <option value="selected">Ausgewählt ({selectedIds.size})</option>
                <option value="missing">Ohne bisherige Organisationseinheit</option>
              </select>
            </div>
          )}
          <SelectionActions total={bulkMatches.length} selected={selectedBulkMatches} disabled={submitting}
            scope={manualMatches ? "Treffer mit aktiver Ausgangssaison" : lastPage > 0 ? "alle Treffer auf allen Seiten" : term || view !== "all" ? "gefilterte Teams" : "verfügbare Teams"}
            add={() => changeMatches(true)} remove={() => changeMatches(false)} />
          {!matches.length && <p role="status" className="py-2 text-sm">Keine passenden Teams.</p>}
          {(query || view !== "all") && (
            <button type="button" disabled={submitting} className="min-h-11 text-sm underline"
              onClick={() => { setPage(0); setQuery(""); setView("all"); }}>
              Filter zurücksetzen
            </button>
          )}
          {lastPage > 0 && (
            <nav aria-label="Teamseiten" className="flex flex-wrap items-center gap-3 text-sm">
              <span role="status" className="mr-auto">{start + 1}–{start + displayed.length} von {matches.length}</span>
              <button type="button" disabled={submitting || start === 0}
                className="min-h-11 underline disabled:opacity-50"
                onClick={() => setPage(Math.min(lastPage, page) - 1)}>Vorherige</button>
              <button type="button" disabled={submitting || page >= lastPage}
                className="min-h-11 underline disabled:opacity-50"
                onClick={() => setPage(page + 1)}>Nächste</button>
            </nav>
          )}
          <ul aria-label="Teams für die Übernahme" key={JSON.stringify([query, view, start])} className="mt-3 max-h-64 space-y-1 overflow-y-auto">
            {displayed.map((team) => (
              <li key={team.id}>
                <label htmlFor={`rollover-team-${seasonId}-${team.id}`} className="flex min-h-11 cursor-pointer flex-wrap items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-[var(--surface)]">
                  <SwitchThumb touchTarget="comfortable"
                    id={`rollover-team-${seasonId}-${team.id}`}
                    aria-label={`${team.name} übernehmen`}
                    disabled={submitting}
                    checked={selectedIds.has(team.id)}
                    onChange={() => toggleTeam(team.id)}
                  />
                  <span className="min-w-0 flex-[1_1_150px] [overflow-wrap:anywhere]">{team.name}</span>
                  <span className="min-w-0 text-xs [overflow-wrap:anywhere] text-[var(--muted)]">
                    {team.sourceSeasonName && <span className="block">{team.sourceSeasonName}</span>}
                    {!hasActiveSource(team) && <span className="block font-medium text-[var(--foreground)]">Keine aktive Zuordnung in der unmittelbar vorherigen Saison · nur einzeln auswählen</span>}
                    {!team.hasOrgUnitHistory && <span className="block">Keine Organisationseinheit wird übernommen</span>}
                    {team.sourceUnits?.map((unit,index)=><span key={index} className="block">
                      {unit.name}{unit.isPrimary ? " · Hauptzuordnung" : " · Zusatzzuordnung"}
                    </span>)}
                    {team.needsPrimaryReview && (
                      <span className="block text-[var(--foreground)]">Hauptzuordnung prüfen</span>
                    )}
                    {applySportOffer && selectedIds.has(team.id) && (
                      <span className="block">{sportOfferHint(team.sportOffer)}</span>
                    )}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          {selectedWithSportOffer > 0 && (
            <div className="mt-3">
              <SwitchToggle touchTarget="comfortable"
                id={`rollover-sport-offer-${seasonId}`}
                label="Sportangebot übernehmen"
                description="Turniermodus und Ranglisten-Einstellung aus der vorherigen Team-Saison."
                checked={applySportOffer}
                disabled={submitting}
                onChange={setCarrySportOffer}
              />
            </div>
          )}
          <p id={`rollover-visibility-${seasonId}`} className="mt-3 text-sm text-[var(--text-2)]">
            Website und Infoboard sind für neue Team-Saisons ausgeschaltet. Die Sichtbarkeit lässt sich
            anschliessend in den Team-Einstellungen ändern.
          </p>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <p role="status" className="text-sm">
              {selectedIds.size} insgesamt ausgewählt
              {hiddenCount > 0 && ` · ${hiddenCount} ausserhalb des Filters`}
            </p>
            {hiddenCount > 0 ? (
              <button type="button" disabled={submitting} className="min-h-11 text-sm font-medium underline"
                onClick={() => { setPage(0); setQuery(""); setView("selected"); }}>
                Auswahl prüfen
              </button>
            ) : (
            <button
              type="button"
              onClick={handleConfirm}
              aria-describedby={`rollover-visibility-${seasonId}`}
              disabled={submitting || selectedIds.size === 0}
              className="fca-button-primary min-h-11 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? "Übernehme…" : `${selectedIds.size} ${selectedIds.size === 1 ? "Team" : "Teams"} übernehmen`}
            </button>
            )}
          </div>
        </>
      ) : null}

      {result ? (
        <div className="mt-3 space-y-2">
          <p role="status" className="text-xs font-medium text-[var(--foreground)]">
            {result.createdCount} übernommen · {result.alreadyPresentCount} bereits registriert ·{" "}
            {result.rejectedCount} abgelehnt
            {!!result.sportOfferCarriedCount && (
              <> · {result.sportOfferCarriedCount} {result.sportOfferCarriedCount === 1 ? "Team" : "Teams"} mit übernommenem Sportangebot</>
            )}
          </p>
          <ul className="max-h-56 space-y-1 overflow-y-auto text-xs">
            {result.outcomes.map((outcome) => (
              <li key={outcome.teamId} className="flex items-center justify-between gap-2">
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  {outcome.teamName}
                  {outcome.status === "CREATED" && outcome.hasOrgUnit === false ? (
                    <span className="ml-1.5 text-[0.65rem] text-[var(--muted)]">
                      (ohne Organisationseinheit)
                    </span>
                  ) : null}
                  {outcome.status.startsWith("REJECTED") && <span className="block text-[var(--text-2)]">{outcome.message}</span>}
                  {outcome.needsPrimaryReview && (
                    <span className="ml-1.5 text-xs text-[var(--muted)]">(Hauptzuordnung prüfen)</span>
                  )}
                </span>
                <span className={`shrink-0 font-medium ${outcomeTone[outcome.status]}`}>
                  {outcomeLabel[outcome.status]}
                </span>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={closePanel}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-white px-3 text-xs font-medium text-[var(--text-2)] transition hover:bg-[var(--surface-2)]"
          >
            Schliessen
          </button>
        </div>
      ) : null}
    </div>
  );
}
