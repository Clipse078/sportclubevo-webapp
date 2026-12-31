"use client";

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { ApprovalSceIcon } from "@/components/icons/domain-sce-icon-components";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/Button";
import { ValidationSummary } from "@/components/ui/ValidationSummary";
import { SwitchToggle } from "@/components/ui/SwitchToggle";
import { SceWorkspaceChrome } from "@/components/sce/workspace/SceWorkspaceChrome";
import { useToast } from "@/hooks/use-toast";

import StepSeasonAndOrgUnit from "./StepSeasonAndOrgUnit";
import StepTeamIdentity from "./StepTeamIdentity";
import StepParticipation from "./StepParticipation";
import StepPublication from "./StepPublication";

import {
  INITIAL_FORM_DATA,
  WIZARD_STEP_DEFS,
  STEP_SEASON_ORG,
  STEP_TEAM,
  STEP_COMPETITION,
  type EligibleOrgUnit,
  type EligibleSeason,
  type EligibleCompetition,
  type ExistingTeam,
  type UnmappedFederationTeam,
  type WizardFormData,
  type ParticipationType } from "./types";
import { normalizeTeamSlug } from "@/lib/teams/team-season-rules";
import { TEAM_REGISTRATION_SCOPE_HEADER, TEAM_REGISTRATION_CONTEXT_CHANGED } from "@/lib/teams/team-registration-scope";

// Neither optional workflow contributes to the initial training-team form.
const StepFederation = lazy(() => import("./StepFederation"));
const StepCompetition = lazy(() => import("./StepCompetition"));

// ---------------------------------------------------------------------------
// Types for server data
// ---------------------------------------------------------------------------

type EligibleData = {
  seasons: EligibleSeason[];
  orgUnits: EligibleOrgUnit[];
  existingTeams: ExistingTeam[];
  unmappedFederationTeams: UnmappedFederationTeam[];
  eligibleCompetitions: EligibleCompetition[];
  sportLabel?: string | null;
  /** Only the server-rendered basic form has intentionally deferred optional data. */
  optionalDataLoaded?: boolean;
};

// ---------------------------------------------------------------------------
// Validation per step
// ---------------------------------------------------------------------------

function validateStep(
  step: number,
  form: WizardFormData,
  competitions: EligibleCompetition[],
): Partial<Record<string, string>> {
  const errors: Partial<Record<string, string>> = {};

  if (step === STEP_SEASON_ORG) {
    if (!form.seasonId) errors.seasonId = "Wähle eine Saison aus.";
    if (form.orgUnitIds.length === 0)
      errors.orgUnitIds = "Wähle mindestens eine Organisationseinheit aus.";
  }

  if (step === STEP_TEAM) {
    if (!form.teamName.trim())
      errors.teamName = "Teamname ist erforderlich.";
    if (!form.teamSlug.trim())
      errors.teamSlug = "URL-Pfad ist erforderlich.";
  }

  if (step === STEP_COMPETITION) {
    // Competition is required for COMPETITION type when competitions exist
    if (
      form.participationType === "COMPETITION" &&
      !form.tournamentOnly &&
      !form.competitionId &&
      competitions.length > 0
    ) {
      errors.competitionId =
        "Bitte wähle einen Wettkampf für das Wettkampfteam aus.";
    }
  }

  return errors;
}

// ---------------------------------------------------------------------------
// Wizard
// ---------------------------------------------------------------------------

function preferredSeasonId(data: EligibleData | null | undefined) {
  return data?.seasons.find(season => season.lifecycleStatus === "ONGOING")?.id ?? data?.seasons[0]?.id ?? "";
}

export default function TeamRegistrationWizard({initialData,eligibilityContext}: {initialData?: EligibleData; eligibilityContext?: string} = {}) {
  const router = useRouter();
  const { toast } = useToast();

  // ── Form state ─────────────────────────────────────────────────────────────
  const [form, setForm] = useState<WizardFormData>(() => ({...INITIAL_FORM_DATA, seasonId: preferredSeasonId(initialData)}));
  const [draft, setDraft] = useState(true);
  const [releaseConfirmed, setReleaseConfirmed] = useState(false);
  // Once opened, keep the federation selection/search mounted across closing.
  // The ref also catches a native disclosure opened before hydration.
  const [federationActivated, setFederationActivated] = useState(false);
  const federationDisclosureRef = useCallback((node: HTMLDetailsElement | null) => {
    if (node?.open) setFederationActivated(true);
  }, []);
  const submissionLock = useRef(false);
  const submitController = useRef<AbortController | null>(null);
  useEffect(() => () => submitController.current?.abort(), []);

  // ── Validation state ───────────────────────────────────────────────────────
  const [stepErrors, setStepErrors] = useState<Partial<Record<string, string>>>({});

  // ── Server data ────────────────────────────────────────────────────────────
  const [eligibleData, setEligibleData] = useState<EligibleData | null>(initialData ?? null);
  const [dataLoading, setDataLoading] = useState(!initialData);
  const [dataError, setDataError] = useState<string | null>(null);
  const [optionalFailure, setOptionalFailure] = useState<"network" | "context" | null>(null);
  const [optionalRetry, setOptionalRetry] = useState(0);

  // ── Submission state ───────────────────────────────────────────────────────
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // ── Unsaved changes warning ────────────────────────────────────────────────
  const [hasEdited, setHasEdited] = useState(false);
  const [showDiscardDialog, setShowDiscardDialog] = useState(false);

  // ── Focus management ──────────────────────────────────────────────────────
  const validationRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    // The measured usable state is the actual hydrated form, not SSR paint alone.
    if(eligibleData && !dataLoading) formRef.current?.setAttribute("data-sce-team-registration-hydrated","true");
  },[eligibleData,dataLoading]);

  const optionalPending = eligibleData?.optionalDataLoaded === false;
  const needsOptional = federationActivated || form.participationType === "COMPETITION";
  const optionalContextChanged = optionalFailure === "context" || (optionalPending && !eligibilityContext);
  // A competition team cannot bypass the competition check by submitting while
  // its eligible choices are unknown. Unmapped training teams remain independent.
  const optionalBlocksSubmit = optionalContextChanged ||
    (optionalPending && (form.participationType === "COMPETITION" || form.federationProvider !== null));

  useEffect(() => {
    if (!optionalPending || !needsOptional || !eligibilityContext || optionalFailure) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch("/api/teams/register-eligible-data", {
          cache:"no-store", credentials:"same-origin", signal:controller.signal,
          headers:{[TEAM_REGISTRATION_SCOPE_HEADER]:eligibilityContext},
        });
        if(controller.signal.aborted) return;
        if(response.redirected || [400,401,403,409].includes(response.status)) {
          setOptionalFailure("context");
          return;
        }
        if(!response.ok) throw new Error("Optionale Daten nicht verfügbar.");
        const data = await response.json() as EligibleData;
        if(!Array.isArray(data.unmappedFederationTeams) || !Array.isArray(data.eligibleCompetitions) || data.optionalDataLoaded===false) {
          throw new Error("Unvollständige optionale Daten.");
        }
        if(controller.signal.aborted) return;
        // Keep the exact SSR seasons, organisation and entered form values;
        // only the two deliberately deferred datasets are replaced.
        setEligibleData(current => current ? {...current, optionalDataLoaded:true,
          unmappedFederationTeams:data.unmappedFederationTeams,
          eligibleCompetitions:data.eligibleCompetitions} : current);
      } catch {
        if(!controller.signal.aborted) setOptionalFailure("network");
      }
    })();
    return () => controller.abort();
  }, [optionalPending,needsOptional,eligibilityContext,optionalFailure,optionalRetry]);

  const eligibleCompetitions = eligibleData?.eligibleCompetitions;
  const tournamentSeries = useMemo(
    () => eligibleCompetitions?.filter((competition) => competition.competitionType === "TOURNAMENT_SERIES") ?? [],
    [eligibleCompetitions],
  );
  const competitions = form.tournamentOnly ? tournamentSeries : eligibleCompetitions ?? [];

  // ── Effective (visible) steps — Competition step is conditional ───────────
  const effectiveSteps = useMemo(
    () =>
      WIZARD_STEP_DEFS.filter((s) => {
        if (s.index === STEP_COMPETITION) {
          return form.participationType === "COMPETITION" &&
            (!form.tournamentOnly || tournamentSeries.length > 0);
        }
        return true;
      }),
    [form.participationType, form.tournamentOnly, tournamentSeries.length],
  );

  // ── Load eligible data on mount ────────────────────────────────────────────
  useEffect(() => {
    // The actual page provides the live server data. Only a legacy standalone
    // consumer without initial data needs the same authorized API fallback.
    if(initialData) return;
    let cancelled = false;

    async function loadData() {
      setDataLoading(true);
      setDataError(null);

      try {
        const res = await fetch("/api/teams/register-eligible-data", {
          cache: "no-store" });
        const json = await res.json().catch(() => null);

        if (!res.ok || !json) {
          throw new Error(
            json?.error ?? "Daten konnten nicht geladen werden.",
          );
        }

        if (cancelled) return;

        const data = json as EligibleData;
        setEligibleData(data);

        const preferred = preferredSeasonId(data);
        if(preferred) setForm(prev => prev.seasonId ? prev : {...prev,seasonId:preferred});
      } catch (err) {
        if (!cancelled) {
          setDataError(
            err instanceof Error
              ? err.message
              : "Unbekannter Fehler beim Laden.",
          );
        }
      } finally {
        if (!cancelled) setDataLoading(false);
      }
    }

    loadData();
    return () => {
      cancelled = true;
    };
  }, [initialData]);

  // ── Unsaved changes browser warning ────────────────────────────────────────
  useEffect(() => {
    if (!hasEdited) return;

    function handleBeforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = "";
    }

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [hasEdited]);

  // ── Field change helper ─────────────────────────────────────────────────────
  const handleFieldChange = useCallback(
    <K extends keyof WizardFormData>(key: K, value: WizardFormData[K]) => {
      setForm((prev) => ({ ...prev, [key]: value }));
      setReleaseConfirmed(false);
    setHasEdited(true);
      setStepErrors({});
    },
    [],
  );

  // ── OrgUnit toggle ─────────────────────────────────────────────────────────
  function handleOrgUnitToggle(orgUnitId: string) {
    setForm((prev) => {
      const ids = prev.orgUnitIds;
      if (ids.includes(orgUnitId)) {
        return { ...prev, orgUnitIds: ids.filter((id) => id !== orgUnitId) };
      } else {
        return { ...prev, orgUnitIds: [...ids, orgUnitId] };
      }
    });
    setReleaseConfirmed(false);
    setHasEdited(true);
    setStepErrors({});
  }

  function handlePrimaryChange(orgUnitId: string) {
    setForm((prev) => {
      const ids = prev.orgUnitIds.filter((id) => id !== orgUnitId);
      return { ...prev, orgUnitIds: [orgUnitId, ...ids] };
    });
    setReleaseConfirmed(false);
    setHasEdited(true);
  }

  // ── Federation team selection ──────────────────────────────────────────────
  function handleSelectFederationTeam(team: UnmappedFederationTeam | null) {
    if (team === null) {
      setForm((prev) => ({
        ...prev,
        federationProvider: null,
        federationExternalTeamId: null,
        federationExternalSeasonId: null,
        federationProviderTeamName: null,
        federationProviderLeagueName: null }));
    } else {
      setForm((prev) => ({
        ...prev,
        federationProvider: team.provider,
        federationExternalTeamId: team.externalTeamId,
        federationExternalSeasonId: team.externalSeasonId,
        federationProviderTeamName: team.providerTeamName,
        federationProviderLeagueName: team.providerLeagueName }));
    }
    setReleaseConfirmed(false);
    setHasEdited(true);
  }

  // ── Participation type change — clear competition when not COMPETITION ─────
  function handleParticipationTypeChange(value: ParticipationType) {
    setForm((prev) => ({
      ...prev,
      participationType: value,
      // Clear competition selection when switching away from COMPETITION type
      competitionId: value === "COMPETITION" ? prev.competitionId : null }));
    setReleaseConfirmed(false);
    setHasEdited(true);
    setStepErrors({});
  }

  function handleTournamentOnlyChange(checked: boolean) {
    setForm((prev) => ({
      ...prev,
      tournamentOnly: checked,
      competitionId: checked && !tournamentSeries.some((series) => series.id === prev.competitionId)
        ? null
        : prev.competitionId,
    }));
    setReleaseConfirmed(false);
    setHasEdited(true);
    setStepErrors({});
  }

  // ── Cancel with unsaved-changes guard ─────────────────────────────────────
  function handleCancel() {
    if (hasEdited) {
      setShowDiscardDialog(true);
    } else {
      router.push("/dashboard/teams");
    }
  }

  function handleConfirmDiscard() {
    setShowDiscardDialog(false);
    router.push("/dashboard/teams");
  }

  // ── Final submission ───────────────────────────────────────────────────────
  async function handleSubmit() {
    if (submissionLock.current || dataLoading || !eligibleData || optionalBlocksSubmit) return;
    const errors = Object.assign({}, ...effectiveSteps.map(step => validateStep(step.index, form, competitions)));
    if (!eligibleData.seasons.some(season => season.id === form.seasonId)) errors.seasonId = "Wähle eine gültige Saison aus.";
    if (form.orgUnitIds.some(id => !eligibleData.orgUnits.some(unit => unit.id === id))) errors.orgUnitIds = "Organisationseinheit ist nicht verfügbar.";
    if (!draft && !releaseConfirmed) errors.release = "Bestätige die Freigabe in der Vorschau.";
    if (Object.keys(errors).length) {
      setStepErrors(errors);
      requestAnimationFrame(() => validationRef.current?.focus());
      return;
    }
    submissionLock.current = true;
    const controller = new AbortController();
    submitController.current = controller;
    setStepErrors({});
    setSubmitting(true);
    setSubmitError(null);

    try {
      const payload = {
        seasonId: form.seasonId,
        orgUnitIds: form.orgUnitIds,
        primaryOrgUnitId: form.orgUnitIds[0],
        draft,
        existingTeamId: form.existingTeamId ?? undefined,
        team: {
          name: form.teamName,
          slug: form.teamSlug || normalizeTeamSlug(form.teamName),
          shortName: form.teamShortName || undefined,
          alternativeName: form.teamAlternativeName || undefined,
          genderGroup: form.teamGenderGroup || undefined,
          ageGroup: form.teamAgeGroup || undefined,
          sortOrder: form.teamSortOrder },
        participationType: form.participationType,
        tournamentOnly: form.tournamentOnly || undefined,
        standingsEnabled: form.standingsEnabled ? undefined : false,
        competitionId: form.competitionId ?? undefined,
        federationMapping:
          form.federationProvider &&
          form.federationExternalTeamId !== null &&
          form.federationExternalSeasonId !== null
            ? {
                provider: form.federationProvider,
                externalTeamId: form.federationExternalTeamId,
                externalSeasonId: form.federationExternalSeasonId,
                providerTeamName: form.federationProviderTeamName,
                providerLeagueName: form.federationProviderLeagueName }
            : undefined,
        websiteVisible: !draft && form.websiteVisible,
        infoboardVisible: !draft && form.infoboardVisible };

      const res = await fetch("/api/teams/register", {
        method: "POST",
        headers: { "Content-Type": "application/json",
          ...(eligibilityContext ? {[TEAM_REGISTRATION_SCOPE_HEADER]:eligibilityContext} : {}) },
        credentials:"same-origin", cache:"no-store", signal:controller.signal,
        body: JSON.stringify(payload) });

      const data = await res.json().catch(() => null);
      if (controller.signal.aborted) return;
      if (res.redirected || res.status === 401 || res.status === 403 || data?.code === TEAM_REGISTRATION_CONTEXT_CHANGED) {
        setOptionalFailure("context");
        return;
      }

      if (!res.ok) {
        throw new Error(
          data?.error ?? "Team konnte nicht registriert werden.",
        );
      }

      setHasEdited(false);
      toast.success(draft ? "Team-Entwurf gespeichert." : "Team wurde erstellt.");
      router.push("/dashboard/teams/" + data.teamId);
      router.refresh();
    } catch (err) {
      if (!controller.signal.aborted) setSubmitError(
        err instanceof Error
          ? err.message
          : "Ein unbekannter Fehler ist aufgetreten.",
      );
    } finally {
      if (submitController.current === controller) {
        submitController.current = null;
        submissionLock.current = false;
        if (!controller.signal.aborted) setSubmitting(false);
      }
    }
  }

  // ── Data loading / error guard ────────────────────────────────────────────
  if (dataError) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12 text-center">
        <AlertTriangle
          className="mx-auto mb-4 h-10 w-10 text-[var(--sce-danger)]"
          aria-hidden="true"
        />
        <h2 className="text-base font-semibold text-[var(--foreground)]">
          Fehler beim Laden
        </h2>
        <p className="mt-2 text-sm text-[var(--text-2)]">{dataError}</p>
        <Button
          variant="secondary"
          className="mt-6"
          onClick={() => window.location.reload()}
        >
          Erneut versuchen
        </Button>
      </div>
    );
  }


  const selectedUnit = eligibleData?.orgUnits.find(unit => unit.id === form.orgUnitIds[0]);
  const selectedSeason = eligibleData?.seasons.find(season => season.id === form.seasonId);
  const secondaryUnits = form.orgUnitIds.slice(1).map(id => eligibleData?.orgUnits.find(unit => unit.id === id)?.name).filter(Boolean);
  const panel = "rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-4";
  const heading = "text-base font-semibold text-[var(--foreground)]";

  return (
    <SceWorkspaceChrome
      className="flex flex-col"
      breadcrumbs={[
        { label: "Dashboard", href: "/dashboard" },
        { label: "Teams", href: "/dashboard/teams" },
        { label: "Team erstellen" },
      ]}
      header={{ eyebrow: "Teams", title: "Team erstellen",
        description: "Stammdaten, Organisation, Sportangebot und Sichtbarkeit an einem Ort." }}
    >
      {dataLoading ? <p role="status" className="p-5 text-sm text-[var(--text-2)]">Team-Einstellungen werden geladen …</p> : (
        <form ref={formRef} onSubmit={event => { event.preventDefault(); void handleSubmit(); }} className="space-y-5">
          <fieldset disabled={submitting} className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <div className="min-w-0 space-y-5">
              <section className={panel} aria-labelledby="team-identity-heading">
                <h2 id="team-identity-heading" className={heading}>Stammdaten</h2>
                <StepTeamIdentity form={form} existingTeams={eligibleData?.existingTeams ?? []}
                  onFieldChange={handleFieldChange} validationErrors={stepErrors}/>
                <label className="block text-sm font-medium" htmlFor="creation-status">Status</label>
                <select id="creation-status" className="fca-select w-full" value={draft ? "draft" : "active"}
                  onChange={event => {
                    setDraft(event.target.value === "draft");
                    setReleaseConfirmed(false);
                    setHasEdited(true);
                    if (event.target.value === "draft") setForm(prev => ({...prev, websiteVisible: false, infoboardVisible: false}));
                  }}>
                  <option value="draft">Entwurf (inaktiv)</option>
                  <option value="active">Aktiv</option>
                </select>
              </section>
              <section className={panel} aria-labelledby="team-organisation-heading">
                <h2 id="team-organisation-heading" className={heading}>Saison und Organisation</h2>
                <StepSeasonAndOrgUnit seasons={eligibleData?.seasons ?? []} orgUnits={eligibleData?.orgUnits ?? []}
                  selectedSeasonId={form.seasonId} selectedOrgUnitIds={form.orgUnitIds}
                  onSeasonChange={id => handleFieldChange("seasonId", id)} onOrgUnitToggle={handleOrgUnitToggle}
                  onPrimaryChange={handlePrimaryChange} loading={false}/>
                <dl className="space-y-1 rounded-lg bg-[var(--surface-2)] p-3 text-sm">
                  <div><dt className="font-medium">Hauptorganisationseinheit</dt><dd>{selectedUnit?.name ?? "Noch nicht ausgewählt"}</dd></div>
                  <div><dt className="font-medium">Weitere Organisationseinheiten</dt><dd>{secondaryUnits.join(", ") || "Keine"}</dd></div>
                  <div><dt className="font-medium">Mitgliedschaft</dt><dd>{selectedUnit?.defaultMembershipName ?? "Keine aktive Standardkategorie hinterlegt"}</dd></div>
                </dl>
              </section>
              <section className={panel} aria-labelledby="team-sport-heading">
                <h2 id="team-sport-heading" className={heading}>Sportangebot</h2>
                {eligibleData?.sportLabel && <p className="text-sm text-[var(--text-2)]">Sportart: {eligibleData.sportLabel} (Organisation)</p>}
                <StepParticipation participationType={form.participationType} onParticipationTypeChange={handleParticipationTypeChange}
                  tournamentOnly={form.tournamentOnly} standingsEnabled={form.standingsEnabled}
                  onTournamentOnlyChange={handleTournamentOnlyChange}
                  onStandingsEnabledChange={checked => handleFieldChange("standingsEnabled", checked)}/>
                {optionalContextChanged ? <p role="alert" className="text-sm text-[var(--sce-danger)]">Verwaltungskontext geändert. Bitte Seite neu laden, bevor du fortfährst.</p>
                  : optionalPending && needsOptional && (optionalFailure === "network"
                    ? <div role="alert" className="text-sm text-[var(--sce-danger)]">
                        Optionale Wettkampf- und Verbandsdaten konnten nicht geladen werden.{" "}
                        <button type="button" className="min-h-11 underline" onClick={() => {setOptionalFailure(null);setOptionalRetry(count=>count+1);}}>Erneut versuchen</button>
                      </div>
                    : <p role="status" className="text-sm text-[var(--text-2)]">Optionale Wettkampf- und Verbandsdaten werden geladen …</p>)}
                {!optionalPending && effectiveSteps.some(step => step.index === STEP_COMPETITION) && (
                  <Suspense fallback={<p role="status" className="text-sm text-[var(--text-2)]">Wettkämpfe werden geladen …</p>}>
                    <StepCompetition competitions={competitions} tournamentOnly={form.tournamentOnly} selectedCompetitionId={form.competitionId}
                      onSelectCompetition={id => handleFieldChange("competitionId", id)} loading={false}/>
                  </Suspense>
                )}
                <details ref={federationDisclosureRef} className="border-t border-[var(--border)] pt-3"
                  onToggle={event => { if (event.currentTarget.open) setFederationActivated(true); }}>
                  <summary className="cursor-pointer font-medium text-sm">Verbandszuordnung (optional)</summary>
                  {federationActivated && !optionalPending && <div className="pt-3">
                    <Suspense fallback={<p role="status" className="text-sm text-[var(--text-2)]">Verbandszuordnung wird geladen …</p>}>
                      <StepFederation unmappedFederationTeams={eligibleData?.unmappedFederationTeams ?? []}
                        form={form} onSelectFederationTeam={handleSelectFederationTeam} loading={false} providerUnavailable={false}/>
                    </Suspense>
                  </div>}
                </details>
              </section>
            </div>
            <div className="min-w-0 space-y-5">
              <section className={panel} aria-labelledby="team-publication-heading">
                <h2 id="team-publication-heading" className={heading}>Veröffentlichung</h2>
                <p className="text-sm font-medium text-[var(--foreground)]">Intern · nur berechtigte Personen</p>
                <StepPublication disabled={draft} websiteVisible={!draft && form.websiteVisible} infoboardVisible={!draft && form.infoboardVisible}
                  onWebsiteVisibleChange={value => handleFieldChange("websiteVisible", value)}
                  onInfoboardVisibleChange={value => handleFieldChange("infoboardVisible", value)}/>
                {draft && <p className="rounded-lg bg-[var(--surface-2)] p-3 text-sm text-[var(--text-2)]">Entwürfe bleiben inaktiv und sind weder auf der Website noch auf dem Infoboard sichtbar. Für eine Veröffentlichung zuerst den Status auf Aktiv setzen.</p>}
              </section>
              <section className={panel} aria-labelledby="team-preview-heading">
                <h2 id="team-preview-heading" className={heading}>Vorschau</h2>
                <div className="min-w-0">
                  <p className="font-semibold break-words">{form.teamName || "Neues Team"}</p>
                  <p className="mt-1 text-sm text-[var(--text-2)]">{eligibleData?.sportLabel ?? "Sportart offen"} · {selectedSeason?.name ?? "Saison offen"}</p>
                </div>
                <dl className="divide-y divide-[var(--border)] text-sm">
                  <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 py-2"><dt>Primärorganisation</dt><dd className="min-w-0 break-words font-semibold">{selectedUnit?.name ?? "Organisation offen"}</dd></div>
                  <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 py-2"><dt>Website</dt><dd className="font-semibold">{!draft && form.websiteVisible ? "Sichtbar" : "Nicht sichtbar"}</dd></div>
                  <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 py-2"><dt>Infoboard</dt><dd className="font-semibold">{!draft && form.infoboardVisible ? "Sichtbar" : "Nicht sichtbar"}</dd></div>
                </dl>
                {!draft && <SwitchToggle id="team-creation-release-confirmation" checked={releaseConfirmed} onChange={setReleaseConfirmed}
                  label="Ich habe die Angaben und die Sichtbarkeit geprüft und gebe das Team frei."/>}
              </section>
            </div>
          </fieldset>
          {(Object.keys(stepErrors).length > 0 || submitError) && <div ref={validationRef} tabIndex={-1} aria-live="assertive">
            <ValidationSummary errors={[...Object.values(stepErrors).filter((error): error is string => Boolean(error)), ...(submitError ? [submitError] : [])]}/>
          </div>}
          <div className={cn("flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4",
            "sm:sticky sm:bottom-0 sm:bg-[var(--surface)] sm:pb-[max(1rem,env(safe-area-inset-bottom))]")}>
            <Button type="button" variant="secondary" onClick={handleCancel} disabled={submitting}>Abbrechen</Button>
            <Button type="submit" variant="primary" loading={submitting} disabled={submitting || optionalBlocksSubmit}
              iconLeft={submitting ? undefined : <ApprovalSceIcon className="h-4 w-4"/>}>
              {draft ? "Entwurf speichern" : "Team erstellen"}
            </Button>
          </div>
        </form>
      )}
      {showDiscardDialog && <DiscardDialog onKeep={() => setShowDiscardDialog(false)} onDiscard={handleConfirmDiscard}/>}
    </SceWorkspaceChrome>
  );
}

// ---------------------------------------------------------------------------
// Discard dialog
// ---------------------------------------------------------------------------

function DiscardDialog({
  onKeep,
  onDiscard }: {
  onKeep: () => void;
  onDiscard: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="discard-dialog-title"
      aria-describedby="discard-dialog-desc"
    >
      <div
        className="absolute inset-0 bg-black/40 backdrop-blur-[2px]"
        aria-hidden="true"
        onClick={onKeep}
      />
      <div className="relative z-10 max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-xl)]">
        <h3
          id="discard-dialog-title"
          className="text-base font-semibold text-[var(--foreground)]"
        >
          Änderungen verwerfen?
        </h3>
        <p
          id="discard-dialog-desc"
          className="mt-2 text-sm text-[var(--text-2)]"
        >
          Deine Eingaben wurden noch nicht gespeichert.
        </p>
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <Button type="button" variant="secondary" onClick={onKeep}>
            Weiter bearbeiten
          </Button>
          <Button type="button" variant="danger" onClick={onDiscard}>
            Verwerfen
          </Button>
        </div>
      </div>
    </div>
  );
}
