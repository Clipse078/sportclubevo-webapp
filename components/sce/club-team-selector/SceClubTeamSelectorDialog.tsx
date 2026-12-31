"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
import { Button } from "@/components/ui/Button";
import { ClubLogo } from "@/components/admin/club-directory/ClubLogo";
import {
  fetchAllSelectableClubs,
  fetchSelectableTeamsForClub,
} from "@/lib/sce/club-team-selector/club-team-selector-client";
import {
  filterSelectableClubsBySearch,
  filterSelectableTeamsBySearch,
  sortSelectableClubsDeterministic,
} from "@/lib/sce/club-team-selector/club-search";
import { applyClubSelectorFilters, applyTeamSelectorFilters } from "@/lib/sce/club-team-selector/apply-selector-filters";
import { cn } from "@/lib/cn";
import type {
  SceClubTeamSelectionResult,
  SceClubTeamSelectorFilters,
  SceClubTeamSelectorMode,
  SceSelectableClub,
  SceSelectableTeam,
  SceTenantClubContext,
} from "@/lib/sce/club-team-selector/types";
import { SCE_SCROLL_REGION_DARK_CLASS } from "@/lib/sce/activity-composer/composer-layout";
import { SceClubGrid } from "./SceClubGrid";
import { SceClubTeamSearch } from "./SceClubTeamSearch";
import { SceTeamList } from "./SceTeamList";

const SELECTOR_SCROLL_CLASS = cn("min-h-0 flex-1 overflow-y-auto", SCE_SCROLL_REGION_DARK_CLASS);

export type SceClubTeamSelectorDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: SceClubTeamSelectorMode;
  filters?: SceClubTeamSelectorFilters;
  tenantClub?: SceTenantClubContext | null;
  /** Preloaded tenant teams for TEAM_ONLY mode (Match own team). */
  tenantTeams?: readonly SceSelectableTeam[];
  title?: string;
  onConfirm: (result: SceClubTeamSelectionResult) => void;
  testIdPrefix?: string;
  returnFocusRef?: React.RefObject<HTMLElement | null>;
};

type ViewPhase = "clubs" | "teams" | "manual-team";

export function SceClubTeamSelectorDialog(props: SceClubTeamSelectorDialogProps) {
  if (!props.open) return null;
  return <ClubTeamSelectorSession key={`${props.mode}:${props.tenantClub?.clubId ?? ""}`} {...props} />;
}

function ClubTeamSelectorSession({
  open,
  onOpenChange,
  mode,
  filters,
  tenantClub,
  tenantTeams = [],
  title,
  onConfirm,
  testIdPrefix = "sce-club-team-selector",
  returnFocusRef,
}: SceClubTeamSelectorDialogProps) {
  const searchInputId = useId();
  const [search, setSearch] = useState("");
  const [clubs, setClubs] = useState<SceSelectableClub[]>([]);
  const [clubsLoading, setClubsLoading] = useState(mode !== "TEAM_ONLY");
  const [clubsError, setClubsError] = useState<string | null>(null);
  const [selectedClub, setSelectedClub] = useState<SceSelectableClub | null>(null);
  const [teams, setTeams] = useState<SceSelectableTeam[]>([]);
  const [teamsLoading, setTeamsLoading] = useState(false);
  const [teamsError, setTeamsError] = useState<string | null>(null);
  const [manualTeamLabel, setManualTeamLabel] = useState("");
  const [phase, setPhase] = useState<ViewPhase>(mode === "TEAM_ONLY" ? "teams" : "clubs");

  const teamRequestRef = useRef<AbortController | null>(null);

  const resolvedTitle =
    title ??
    (mode === "TEAM_ONLY"
      ? "Team auswählen"
      : phase === "teams"
        ? "Team auswählen"
        : "Verein auswählen");

  useEffect(() => {
    if (mode === "TEAM_ONLY") return;
    const controller = new AbortController();
    fetchAllSelectableClubs({ signal: controller.signal })
      .then((loaded) => {
        if (!controller.signal.aborted) setClubs(loaded);
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setClubsError(err instanceof Error ? err.message : "Vereine konnten nicht geladen werden.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setClubsLoading(false);
      });
    return () => controller.abort();
  }, [mode]);

  useEffect(() => () => teamRequestRef.current?.abort(), []);

  const visibleClubs = useMemo(() => {
    const filtered = filterSelectableClubsBySearch(applyClubSelectorFilters(clubs, filters), search);
    return sortSelectableClubsDeterministic(filtered);
  }, [clubs, filters, search]);

  const visibleTenantTeams = useMemo(() => {
    const filtered = applyTeamSelectorFilters(tenantTeams, filters);
    return filterSelectableTeamsBySearch(filtered, search);
  }, [tenantTeams, filters, search]);

  const visibleExternalTeams = useMemo(() => {
    return filterSelectableTeamsBySearch(applyTeamSelectorFilters(teams, filters), search);
  }, [teams, filters, search]);

  function closeAndRestoreFocus() {
    onOpenChange(false);
    if (returnFocusRef?.current) {
      returnFocusRef.current.focus({ preventScroll: true });
    }
  }

  function handleClose() {
    closeAndRestoreFocus();
  }

  function completeSelection(result: SceClubTeamSelectionResult) {
    onConfirm(result);
    closeAndRestoreFocus();
  }

  function loadTeamsForClub(club: SceSelectableClub) {
    teamRequestRef.current?.abort();
    const controller = new AbortController();
    teamRequestRef.current = controller;
    setSelectedClub(club);
    setPhase("teams");
    setSearch("");
    setManualTeamLabel("");
    setTeams([]);
    setTeamsLoading(true);
    setTeamsError(null);

    fetchSelectableTeamsForClub({ clubId: club.id, signal: controller.signal })
      .then((loaded) => {
        if (controller.signal.aborted) return;
        // Never let an obsolete/mis-scoped result become a pick for another club.
        setTeams(loaded.filter((team) => team.clubId === club.id));
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setTeamsError(err instanceof Error ? err.message : "Teams konnten nicht geladen werden.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setTeamsLoading(false);
      });
  }

  function handleClubPick(club: SceSelectableClub) {
    if (mode === "CLUB_ONLY") {
      completeSelection({ club, team: null });
      return;
    }
    loadTeamsForClub(club);
  }

  function handleTeamPick(team: SceSelectableTeam) {
    if (mode === "TEAM_ONLY") {
      completeSelection({
        club: tenantClub
          ? {
              id: tenantClub.clubId ?? "tenant",
              name: tenantClub.clubName,
              shortName: null,
              alternativeName: null,
              logoUrl: tenantClub.logoUrl,
              status: "active",
              teamCount: tenantTeams.length,
            }
          : null,
        team,
      });
      return;
    }
    if (!selectedClub || team.clubId !== selectedClub.id) return;
    completeSelection({ club: selectedClub, team });
  }

  function handleManualTeamConfirm() {
    const label = manualTeamLabel.trim();
    if (!selectedClub || !label) return;
    completeSelection({ club: selectedClub, team: null, manualTeamLabel: label });
  }

  const searchPlaceholder =
    phase === "teams" || mode === "TEAM_ONLY" ? "Team suchen…" : "Verein oder Team suchen…";

  const body = (() => {
    if (mode === "TEAM_ONLY") {
      if (tenantClub) {
        return (
          <div className="flex min-h-0 flex-1 flex-col gap-4">
            <div
              className="flex shrink-0 items-center gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/30 px-4 py-3"
              data-testid={`${testIdPrefix}-tenant-club-identity`}
            >
              <ClubLogo
                logoUrl={tenantClub.logoUrl}
                name={tenantClub.clubName}
                size="lg"
                bare
                decorative
              />
              <p className="min-w-0 text-base font-semibold leading-snug text-[var(--foreground)]">
                {tenantClub.clubName}
              </p>
            </div>
            <SceClubTeamSearch
              value={search}
              onChange={setSearch}
              placeholder={searchPlaceholder}
              testId={`${testIdPrefix}-search`}
            />
            {visibleTenantTeams.length === 0 ? (
              <p className="text-sm text-[var(--text-2)]" data-testid={`${testIdPrefix}-empty-teams`}>
                {search.trim()
                  ? `Keine Teams für «${search.trim()}» gefunden.`
                  : "Keine Teams verfügbar."}
              </p>
            ) : (
              <div className={SELECTOR_SCROLL_CLASS} data-testid={`${testIdPrefix}-team-scroll`}>
                <SceTeamList
                  teams={visibleTenantTeams}
                  onSelectTeam={handleTeamPick}
                  testId={`${testIdPrefix}-tenant-teams`}
                />
              </div>
            )}
          </div>
        );
      }
    }

    if (phase === "clubs") {
      return (
        <div className="flex min-h-0 flex-1 flex-col gap-4">
          <SceClubTeamSearch
            value={search}
            onChange={setSearch}
            placeholder={searchPlaceholder}
            testId={`${testIdPrefix}-search`}
          />
          <p className="shrink-0 text-xs font-medium text-[var(--text-2)]" aria-live="polite">
            {clubsLoading
              ? "Vereine werden geladen…"
              : `${visibleClubs.length} Verein${visibleClubs.length === 1 ? "" : "e"}`}
          </p>
          {clubsLoading ? (
            <SceClubGrid.Skeleton />
          ) : clubsError ? (
            <div className="space-y-3 rounded-lg border border-[var(--border)] p-4" data-testid={`${testIdPrefix}-error`}>
              <p className="text-sm text-[var(--sce-danger)]">{clubsError}</p>
              <Button type="button" variant="secondary" size="sm" onClick={() => onOpenChange(false)}>
                Schliessen
              </Button>
            </div>
          ) : visibleClubs.length === 0 ? (
            <div className="space-y-2 text-sm text-[var(--text-2)]" data-testid={`${testIdPrefix}-empty`}>
              {clubs.length === 0 ? (
                <p>Keine Vereine verfügbar.</p>
              ) : (
                <>
                  <p>{`Keine Vereine für «${search.trim()}» gefunden.`}</p>
                  <button
                    type="button"
                    className="text-[var(--sce-primary)] underline-offset-2 hover:underline"
                    onClick={() => setSearch("")}
                  >
                    Suche zurücksetzen
                  </button>
                </>
              )}
            </div>
          ) : (
            <div className={SELECTOR_SCROLL_CLASS} data-testid={`${testIdPrefix}-club-scroll`}>
              <SceClubGrid clubs={visibleClubs} onSelectClub={handleClubPick} testId={`${testIdPrefix}-grid`} />
            </div>
          )}
        </div>
      );
    }

    if (phase === "teams" || phase === "manual-team") {
      return (
        <div className="flex min-h-0 flex-1 flex-col gap-4">
          <button
            type="button"
            className="inline-flex items-center gap-1 text-sm font-medium text-[var(--sce-primary)]"
            onClick={() => {
              teamRequestRef.current?.abort();
              setPhase("clubs");
              setSelectedClub(null);
              setTeams([]);
              setTeamsLoading(false);
              setTeamsError(null);
              setManualTeamLabel("");
              setSearch("");
            }}
            data-testid={`${testIdPrefix}-back-to-clubs`}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Vereine
          </button>
          {selectedClub ? (
            <div className="flex shrink-0 items-center gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/30 px-4 py-3">
              <ClubLogo logoUrl={selectedClub.logoUrl} name={selectedClub.name} size="lg" bare decorative />
              <p className="min-w-0 text-base font-semibold leading-snug text-[var(--foreground)]">
                {selectedClub.name}
              </p>
            </div>
          ) : null}
          {phase === "manual-team" || (selectedClub && !teamsLoading && !teamsError && applyTeamSelectorFilters(teams, filters).length === 0) ? (
            <div className="space-y-3">
              <label className="block space-y-2" htmlFor={searchInputId}>
                <span className="fca-label">Anzeigename / Team (optional)</span>
                <input
                  id={searchInputId}
                  type="text"
                  value={manualTeamLabel}
                  onChange={(e) => setManualTeamLabel(e.target.value)}
                  className="fca-input w-full"
                  data-testid={`${testIdPrefix}-manual-team-input`}
                  placeholder="z. B. B1"
                />
              </label>
              <Button
                type="button"
                onClick={handleManualTeamConfirm}
                disabled={!manualTeamLabel.trim()}
                data-testid={`${testIdPrefix}-manual-team-confirm`}
              >
                Übernehmen
              </Button>
            </div>
          ) : (
            <>
              <SceClubTeamSearch
                value={search}
                onChange={setSearch}
                placeholder={searchPlaceholder}
                testId={`${testIdPrefix}-team-search`}
              />
              {teamsLoading ? (
                <p className="text-sm text-[var(--text-2)]">Teams werden geladen…</p>
              ) : teamsError ? (
                <p className="text-sm text-[var(--sce-danger)]">{teamsError}</p>
              ) : visibleExternalTeams.length === 0 ? (
                <div className="space-y-3">
                  <p className="text-sm text-[var(--text-2)]">
                    {search.trim()
                      ? `Keine Teams für «${search.trim()}» gefunden.`
                      : "Kein strukturiertes Team im Verzeichnis — optionaler Anzeigename:"}
                  </p>
                  {!search.trim() ? (
                    <>
                      <input
                        type="text"
                        value={manualTeamLabel}
                        onChange={(e) => setManualTeamLabel(e.target.value)}
                        className="fca-input w-full"
                        data-testid={`${testIdPrefix}-manual-team-input`}
                        placeholder="z. B. B1"
                      />
                      <Button
                        type="button"
                        onClick={handleManualTeamConfirm}
                        disabled={!manualTeamLabel.trim()}
                        data-testid={`${testIdPrefix}-manual-team-confirm`}
                      >
                        Übernehmen
                      </Button>
                    </>
                  ) : null}
                </div>
              ) : (
                <div className={SELECTOR_SCROLL_CLASS} data-testid={`${testIdPrefix}-team-scroll`}>
                  <SceTeamList
                    teams={visibleExternalTeams}
                    onSelectTeam={handleTeamPick}
                    testId={`${testIdPrefix}-teams`}
                  />
                </div>
              )}
            </>
          )}
        </div>
      );
    }

    return null;
  })();

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      title={resolvedTitle}
      size="xl"
      bodyLayout="flex"
      stackLayer="elevated"
      footer={
        <Button type="button" variant="secondary" onClick={handleClose} data-testid={`${testIdPrefix}-cancel`}>
          Abbrechen
        </Button>
      }
    >
      <div
        className="flex min-h-[min(58vh,520px)] flex-1 flex-col"
        data-testid={testIdPrefix}
      >
        {body}
      </div>
    </Dialog>
  );
}
