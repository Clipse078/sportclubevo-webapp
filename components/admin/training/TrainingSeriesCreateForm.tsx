"use client";

/**
 * components/admin/training/TrainingSeriesCreateForm.tsx
 *
 * @deprecated SCE-ACTIVITY-CREATE-01D — production create uses `TrainingCreateForm`
 * with `SceActivityComposer`. Retained for legacy unit tests and reference only.
 *
 * PLANNING-CREATION-UX-01B — guided TrainingCenter creation workflow.
 *
 * Replaces the generic TrainingSeriesForm (mode="create") on
 * /dashboard/training/new with a single, premium-minimal guided form,
 * numbered/structured consistently with TournamentCreateForm
 * (PLANNING-CREATION-UX-01A / TOURNAMENTCENTER-01D):
 *
 *   1 · Team           — Tenant Team (TeamSeason) + series identity
 *   2 · Termin          — the initial occurrence's date + start/end time
 *   3 · Wiederholung    — Ja/Nein; "Ja" adds a recurrence end date
 *   4 · Spielfeld/Halle — live Frei/Belegt availability (01A foundation)
 *   5 · Garderobe       — live Frei/Belegt availability (01A foundation)
 *   (review/submit step removed — direct save; four-eye reserved for future tenant setting)
 *
 * PLANNING-CREATION-UX-01B-C1: the six steps now render as ONE bordered
 * surface with divided rows (not six separate cards) — same logical flow
 * and same six numbered steps, just visually one guided workflow instead of
 * six administrative panels. Steps 1/2 additionally collapse to a one-line
 * summary once their own fields are complete and focus moves elsewhere
 * (see GuidedStep below) so filled-in information stops taking as much
 * vertical space as the step currently being worked on. This is plain local
 * UI state — no wizard route/step machine: every field stays reachable and
 * editable at any time via "Bearbeiten", in any order.
 *
 * Preserves the EXISTING canonical architecture end to end:
 *   - Still posts to POST /api/training-series (createTrainingSeries +
 *     synchronous first-occurrence generation) — TrainingSeriesForm
 *     (mode="edit") is untouched and keeps handling edits.
 *   - Still uses the EXISTING weekdaySchedules contract; the guided flow
 *     simply derives ONE weekday from the chosen date rather than exposing
 *     the full multi-weekday picker during creation. Additional weekdays
 *     can still be added afterwards via the existing edit form.
 *   - RESOURCE-AVAILABILITY-UX-01-C1 / -C1-V root-cause fix: the selected
 *     Spielfeld/Halle + Garderobe resources are submitted as PART OF the
 *     SAME POST /api/training-series request (`facilityResourceIds`),
 *     which persists them as TrainingAllocation rows server-side in the
 *     same invocation that creates the series and generates its
 *     TrainingSessions, and rolls the WHOLE series back if any requested
 *     resource cannot be allocated — see that route's doc comment for the
 *     full root-cause writeup. Previously this used two-phase client-driven
 *     requests (lib/training/create-training-series-orchestration.ts:
 *     create the series, THEN a separate follow-up request per resource),
 *     which left the series permanently resource-less whenever anything
 *     interrupted the client between requests, or reported it as
 *     "created" even when a resource failed to attach. This request now
 *     either fully succeeds or fully fails — a resubmission after failure
 *     never risks a duplicate series, so no special partial-failure UI
 *     state is needed here. The standalone allocations page
 *     (TrainingAllocationEditor, for series that already exist) still uses
 *     the per-resource allocation endpoint; R4A migrated it to the canonical
 *     PlanningResourcePicker UX (see PLANNING-UX-07R4A).
 *   - Availability is read from the EXISTING PLANNING-CREATION-UX-01A
 *     GET /api/facilities/availability endpoint for the initial occurrence
 *     only — no recurring-series-wide conflict analysis is introduced here.
 *
 * Validation/lifecycle (see module doc + PR description for the full
 * finding): TrainingSeries has exactly one permission tier today
 * (trainings.manage — the same permission that gates reaching this page at
 * all) and no draft/pending review state. `canValidateDirectly` is wired
 * from that EXISTING permission so the button reflects reality instead of
 * inventing a new review queue; when false, the guided form explains why
 * direct submission isn't available rather than pretending to queue it.
 */

import { SceClockField } from "@/components/sce/activity-datetime/SceClockField";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { FocusEvent, ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Loader2, CalendarDays, Check, Repeat } from "lucide-react";
import {
  type FacilityGroup,
  type ResourceAvailabilityAnnotation,
} from "@/components/admin/training/FacilityResourceSelector";
import { PlanningSingleResourceAssignment } from "@/components/admin/shared/planning/PlanningSingleResourceAssignment";
import PlanningEditorOperationalWorkspace from "@/components/admin/shared/planning-editor/PlanningEditorOperationalWorkspace";
import { SportingActivityFormIdentitySummary } from "@/components/sporting-activity/SportingActivityFormIdentitySummary";
import PlanningPublicationPanel from "@/components/admin/shared/planning-editor/PlanningPublicationPanel";
import PlanningEditorZeitstandardLink from "@/components/admin/shared/planning-editor/PlanningEditorZeitstandardLink";
import PlanningEditorWorkSection from "@/components/admin/shared/planning-editor/PlanningEditorWorkSection";
import TrainingRecordPublicationSection from "@/components/admin/training/record/TrainingRecordPublicationSection";
import PlanningEditorCollaborationSection from "@/components/admin/shared/planning-editor/PlanningEditorCollaborationSection";
import PlanningEditorParticipantsSection from "@/components/admin/shared/planning-editor/PlanningEditorParticipantsSection";
import TeamSeasonSearchablePicker from "@/components/admin/shared/TeamSeasonSearchablePicker";
import { cn } from "@/lib/cn";
import {
  TRAINING_FORM_COMPACT_TIME_INPUT_CLASS,
  TRAINING_FORM_STICKY_FOOTER_CLASS,
  TRAINING_FORM_STICKY_FOOTER_RESERVE_CLASS,
  TRAINING_FORM_TIME_FIELD_WIDTH_CLASS,
} from "@/components/admin/training/form/training-form-layout";
import { weekdayFromDate, zonedTimeToUtc } from "@/lib/training/recurrence";
import type { Weekday } from "@/lib/training/types";
import {
  addMinutesToTrainingWallClockTime,
  DEFAULT_TRAINING_WALL_CLOCK_START,
  formatConfiguredTrainingDurationLabel,
} from "@/lib/training/training-schedule-presentation";
import { defaultTrainingCreateEndTime } from "@/lib/training/training-create-schedule-defaults";

// ── Types ──────────────────────────────────────────────────────────────────

export type TeamSeasonOption = {
  id: string;
  teamId: string;
  teamName: string;
  seasonName: string;
  category?: string;
  genderGroup?: string | null;
};

type GenerationResult = {
  occurrencesInWindow: number;
  created: number;
  updated: number;
  unchanged: number;
};

/** Shape of one row in GET /api/facilities/availability's `availability` array. */
type ResourceAvailabilityRow = ResourceAvailabilityAnnotation & { resourceId: string };

type ResourceDraftRow = {
  localId: string;
  facilityResourceId: string;
  facilityResourceName: string;
  facilityName: string;
};

type TrainingSeriesCreateFormProps = {
  teamSeasons: TeamSeasonOption[];
  pitchHallFacilityGroups: FacilityGroup[];
  dressingRoomFacilityGroups: FacilityGroup[];
  /**
   * Reserved for a future tenant setting (Vier-Augen-Prinzip für Trainingsplanung).
   * When four-eye is OFF (default), creation is always direct-save regardless of this flag.
   */
  canValidateDirectly: boolean;
  /** Resolved tenant/platform standard from Zeitstandards (Trainings). */
  defaultTrainingDurationMinutes: number;
  canManageFacilities?: boolean;
  canEditTeamPublication?: boolean;
};

const WEEKDAY_LABELS: Record<Weekday, string> = {
  MONDAY: "Montag",
  TUESDAY: "Dienstag",
  WEDNESDAY: "Mittwoch",
  THURSDAY: "Donnerstag",
  FRIDAY: "Freitag",
  SATURDAY: "Samstag",
  SUNDAY: "Sonntag",
};

/**
 * PLANNING-CREATION-UX-01B-C1: the guided form never collects a timezone
 * (POST /api/training-series defaults an omitted `timezone` to this exact
 * value — see app/api/training-series/route.ts). Availability must resolve
 * the chosen wall-clock date/time to a UTC instant the same way, or the
 * interval sent to GET /api/facilities/availability silently drifts from
 * the UTC startAt/endAt real TrainingSessions are generated with (see
 * lib/training/recurrence.ts#zonedTimeToUtc), causing genuinely overlapping
 * bookings to be missed.
 */
const DEFAULT_TRAINING_SERIES_TIMEZONE = "Europe/Zurich";

let localIdCounter = 0;
function nextLocalId(prefix: string): string {
  localIdCounter += 1;
  return `${prefix}-${localIdCounter}`;
}

function resolveResourceDisplay(
  facilityGroups: FacilityGroup[],
  facilityResourceId: string,
): { name: string; facilityName: string } {
  for (const group of facilityGroups) {
    const resource = group.resources.find((r) => r.id === facilityResourceId);
    if (resource) {
      return { name: resource.name, facilityName: group.facilityName };
    }
  }
  return { name: facilityResourceId, facilityName: "" };
}

/** "YYYY-MM-DD" + N days → "YYYY-MM-DD", using UTC calendar-date arithmetic (matches lib/training/recurrence.ts). */
function addDaysToDateKey(dateKey: string, days: number): string {
  const date = new Date(`${dateKey}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}


/**
 * PLANNING-CREATION-UX-01B-C1 — collapses a step to a one-line summary once
 * its own information is complete, so "done" steps stop consuming the same
 * height as the step currently being filled in. Purely local UI state (a
 * blur-triggered boolean) — NOT a wizard route/step machine: every step's
 * fields stay mounted-on-demand and reachable again via "Bearbeiten" any
 * time, in any order, with no navigation or gating involved.
 */
function handleStepBlur(event: FocusEvent<HTMLDivElement>, isComplete: boolean, collapse: () => void): void {
  if (!isComplete) return;
  const next = event.relatedTarget as Node | null;
  if (next && event.currentTarget.contains(next)) return;
  collapse();
}

type GuidedStepProps = {
  index: number;
  title: string;
  hint: ReactNode;
  complete: boolean;
  collapsed: boolean;
  summary?: ReactNode;
  onExpand?: () => void;
  onBlurCapture?: (event: FocusEvent<HTMLDivElement>) => void;
  children: ReactNode;
};

/** One numbered row of the guided flow — expanded while incomplete/active, a compact summary line once done. */
function GuidedStep({ index, title, hint, complete, collapsed, summary, onExpand, onBlurCapture, children }: GuidedStepProps) {
  const isCollapsed = complete && collapsed;
  return (
    <div className="px-4 py-3" onBlur={onBlurCapture}>
      <div className="flex items-center gap-2.5">
        <span
          className={
            complete
              ? "flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--sce-primary)] text-white"
              : "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[var(--border-strong)] text-[0.7rem] font-semibold text-[var(--text-2)]"
          }
          aria-hidden
        >
          {complete ? <Check className="h-3.5 w-3.5" /> : index}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-[var(--foreground)]">{title}</h2>
          {isCollapsed && summary ? (
            <p className="truncate text-xs text-[var(--text-2)]">{summary}</p>
          ) : (
            <p className="text-xs text-[var(--text-2)]">{hint}</p>
          )}
        </div>
        {isCollapsed && onExpand ? (
          <button
            type="button"
            onClick={onExpand}
            className="shrink-0 text-xs font-medium text-[var(--sce-primary)] hover:underline"
          >
            Bearbeiten
          </button>
        ) : null}
      </div>
      {isCollapsed ? null : <div className="mt-2.5 pl-[2.125rem]">{children}</div>}
    </div>
  );
}

// ── Component ─────────────────────────────────────────────────────────────

export default function TrainingSeriesCreateForm({
  teamSeasons,
  pitchHallFacilityGroups,
  dressingRoomFacilityGroups,
  canValidateDirectly: _canValidateDirectlyReserved,
  defaultTrainingDurationMinutes,
  canManageFacilities = false,
  canEditTeamPublication = false,
}: TrainingSeriesCreateFormProps) {
  void _canValidateDirectlyReserved;
  const router = useRouter();
  const formId = useId();

  // ── 1 · Team ────────────────────────────────────────────────────────────
  const [teamSeasonId, setTeamSeasonId] = useState("");
  const [title, setTitle] = useState("");
  const [titleTouched, setTitleTouched] = useState(false);

  const selectedTeamSeason = useMemo(
    () => teamSeasons.find((ts) => ts.id === teamSeasonId) ?? null,
    [teamSeasons, teamSeasonId],
  );

  // Auto-suggest a title from the selected team, same convention as the
  // legacy events/trainings create form — but never overwrite a title the
  // admin has already edited by hand.
  useEffect(() => {
    if (titleTouched || !selectedTeamSeason) return;
    setTitle(`${selectedTeamSeason.teamName} Training`);
  }, [selectedTeamSeason, titleTouched]);

  // ── 2 · Tag & Zeit ──────────────────────────────────────────────────────
  const [date, setDate] = useState("");
  const [startsAt, setStartsAt] = useState(DEFAULT_TRAINING_WALL_CLOCK_START);
  const [endsAt, setEndsAt] = useState(() =>
    defaultTrainingCreateEndTime(defaultTrainingDurationMinutes),
  );
  const endsAtManuallySetRef = useRef(false);

  function handleStartsAtChange(value: string) {
    setStartsAt(value);
    if (endsAtManuallySetRef.current) return;
    const nextEnd = addMinutesToTrainingWallClockTime(value, defaultTrainingDurationMinutes);
    if (nextEnd) setEndsAt(nextEnd);
  }

  function handleEndsAtChange(value: string) {
    endsAtManuallySetRef.current = true;
    setEndsAt(value);
  }

  const derivedWeekday = useMemo<Weekday | null>(() => {
    if (!date) return null;
    try {
      return weekdayFromDate(new Date(`${date}T00:00:00.000Z`));
    } catch {
      return null;
    }
  }, [date]);

  const timesValid = !!startsAt && !!endsAt && startsAt < endsAt;

  // ── 3 · Wiederholung ────────────────────────────────────────────────────
  const [isRecurring, setIsRecurring] = useState(false);
  const [validUntil, setValidUntil] = useState("");

  // PLANNING-CREATION-UX-01B-C1: per-step collapse state for the "1 Team" /
  // "2 Termin" steps only (see GuidedStep doc comment) — collapses to a
  // one-line summary once that step's own fields are complete AND focus has
  // moved elsewhere, re-expandable any time via "Bearbeiten".
  const [teamCollapsed, setTeamCollapsed] = useState(false);
  const [terminCollapsed, setTerminCollapsed] = useState(false);

  const teamStepComplete = !!teamSeasonId && !!title.trim();
  const terminStepComplete = !!date && timesValid;

  // Resolves the effective [validFrom, validUntil] window the API will
  // receive: a single occurrence when not recurring (validUntil = date + 1
  // day — both bounds of the recurrence engine are inclusive, and the very
  // next calendar day never shares the same weekday, so exactly one
  // occurrence is produced), or the admin-chosen end date when recurring.
  const effectiveValidUntil = isRecurring ? validUntil : date ? addDaysToDateKey(date, 1) : "";

  // ── 4/5 · Spielfeld/Halle + Garderobe (draft, pre-creation) ────────────
  const [resources, setResources] = useState<ResourceDraftRow[]>([]);
  const [dressingRooms, setDressingRooms] = useState<ResourceDraftRow[]>([]);

  const allocatedResourceIds = useMemo(() => new Set(resources.map((r) => r.facilityResourceId)), [resources]);
  const allocatedDressingRoomIds = useMemo(
    () => new Set(dressingRooms.map((r) => r.facilityResourceId)),
    [dressingRooms],
  );

  const addResourceDraft = useCallback(
    (facilityResourceId: string) => {
      if (allocatedResourceIds.has(facilityResourceId)) return;
      const display = resolveResourceDisplay(pitchHallFacilityGroups, facilityResourceId);
      setResources((prev) => [
        ...prev,
        { localId: nextLocalId("resource"), facilityResourceId, facilityResourceName: display.name, facilityName: display.facilityName },
      ]);
    },
    [pitchHallFacilityGroups, allocatedResourceIds],
  );
  const removeResourceDraft = useCallback((localId: string) => {
    setResources((prev) => prev.filter((r) => r.localId !== localId));
  }, []);

  const addDressingRoomDraft = useCallback(
    (facilityResourceId: string) => {
      if (allocatedDressingRoomIds.has(facilityResourceId)) return;
      const display = resolveResourceDisplay(dressingRoomFacilityGroups, facilityResourceId);
      setDressingRooms((prev) => [
        ...prev,
        { localId: nextLocalId("dressing-room"), facilityResourceId, facilityResourceName: display.name, facilityName: display.facilityName },
      ]);
    },
    [dressingRoomFacilityGroups, allocatedDressingRoomIds],
  );
  const removeDressingRoomDraft = useCallback((localId: string) => {
    setDressingRooms((prev) => prev.filter((r) => r.localId !== localId));
  }, []);

  // PLANNING-CREATION-UX-01B: once the initial occurrence's date + valid
  // start/end times are known, immediately show which Spielfeld/Halle and
  // Garderobe resources are Frei/Belegt for that exact interval — reusing
  // the EXISTING 01A availability endpoint/service. Deliberately scoped to
  // the single initial occurrence only, never the full recurrence.
  const [pitchAvailability, setPitchAvailability] = useState<Map<string, ResourceAvailabilityAnnotation>>(new Map());
  const [dressingRoomAvailability, setDressingRoomAvailability] = useState<Map<string, ResourceAvailabilityAnnotation>>(
    new Map(),
  );

  useEffect(() => {
    if (!date || !timesValid) {
      setPitchAvailability(new Map());
      setDressingRoomAvailability(new Map());
      return;
    }

    let active = true;
    // Resolve the chosen wall-clock date/time to the same UTC instant a
    // generated TrainingSession would get (see DEFAULT_TRAINING_SERIES_TIMEZONE
    // doc comment) instead of sending a bare "YYYY-MM-DDTHH:mm" string, which
    // Date parsing would otherwise resolve in the runtime's local timezone.
    const startAtIso = zonedTimeToUtc(date, startsAt, DEFAULT_TRAINING_SERIES_TIMEZONE).toISOString();
    const endAtIso = zonedTimeToUtc(date, endsAt, DEFAULT_TRAINING_SERIES_TIMEZONE).toISOString();

    async function loadAvailability() {
      const params = new URLSearchParams({ startAt: startAtIso, endAt: endAtIso });

      async function fetchGroup(group: "PITCH_HALL" | "DRESSING_ROOM") {
        try {
          const res = await fetch(`/api/facilities/availability?${params.toString()}&group=${group}`, {
            cache: "no-store",
          });
          const data = (await res.json().catch(() => null)) as { availability?: ResourceAvailabilityRow[] } | null;
          if (!res.ok || !data?.availability) return new Map<string, ResourceAvailabilityAnnotation>();
          return new Map(data.availability.map((a) => [a.resourceId, a]));
        } catch {
          return new Map<string, ResourceAvailabilityAnnotation>();
        }
      }

      const [pitch, room] = await Promise.all([fetchGroup("PITCH_HALL"), fetchGroup("DRESSING_ROOM")]);
      if (!active) return;
      setPitchAvailability(pitch);
      setDressingRoomAvailability(room);
    }

    loadAvailability();

    return () => {
      active = false;
    };
  }, [date, startsAt, endsAt, timesValid]);

  // ── Submission ───────────────────────────────────────────────────────────
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ seriesId: string; generation: GenerationResult } | null>(null);

  // PLANNING-CREATION-UX-01B: compact, always-visible completeness nudge.
  const missingItems = useMemo(() => {
    const items: string[] = [];
    if (!teamSeasonId) items.push("Team");
    if (!title.trim()) items.push("Trainingsname");
    if (!date) items.push("Datum");
    if (!timesValid) items.push("Start-/Endzeit");
    if (isRecurring && !validUntil) items.push("Wiederholung bis");
    if (date && timesValid) {
      if (resources.length === 0) items.push("Spielfeld / Halle");
      if (dressingRooms.length === 0) items.push("Garderobe");
    }
    return items;
  }, [teamSeasonId, title, date, timesValid, isRecurring, validUntil, resources.length, dressingRooms.length]);

  // Spielfeld/Halle and Garderobe are nudged (see missingItems above) but —
  // consistent with TournamentCreateForm — not required to submit: an admin
  // may finish resource assignment afterwards via the existing allocations
  // page.
  const hasRequiredFields =
    !!teamSeasonId && !!title.trim() && !!date && timesValid && !!derivedWeekday && (!isRecurring || !!validUntil);

  const canSubmit = !submitting && hasRequiredFields;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!hasRequiredFields || !derivedWeekday) {
      setError("Bitte alle erforderlichen Angaben ausfüllen.");
      return;
    }

    setSubmitting(true);

    // RESOURCE-AVAILABILITY-UX-01-C1 / -C1-V root-cause fix: the selected
    // Spielfeld/Halle + Garderobe resources are sent as PART OF this single
    // request — POST /api/training-series persists the series' default
    // TrainingAllocation rows itself, in the same server-side invocation
    // that creates the series and generates its TrainingSessions, and rolls
    // the whole series back if any requested resource cannot be allocated
    // (see the route's doc comment). Previously these resources were
    // submitted via SEPARATE, sequential follow-up requests (one per
    // resource, after this one already succeeded), which could either be
    // interrupted mid-flight (leaving the series without any resources) or
    // fail individually while still reporting the series as "created" —
    // this endpoint now either fully succeeds or fully fails, so a
    // resubmission after a failure here is always safe (no partially
    // created series is ever left behind to duplicate).
    const facilityResourceIds = [...resources, ...dressingRooms].map((r) => r.facilityResourceId);

    try {
      const res = await fetch("/api/training-series", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          teamSeasonId,
          title: title.trim(),
          validFrom: date,
          validUntil: effectiveValidUntil,
          weekdaySchedules: [{ weekday: derivedWeekday, startsAt, endsAt }],
          facilityResourceIds,
        }),
      });
      const data = (await res.json().catch(() => null)) as
        | {
            series?: { id: string };
            generation?: GenerationResult;
            firstSessionId?: string | null;
            error?: string;
          }
        | null;
      if (!res.ok || !data?.series) {
        throw new Error(data?.error ?? "Trainingsserie konnte nicht erstellt werden.");
      }

      setResult({ seriesId: data.series.id, generation: data.generation as GenerationResult });
      if (data.firstSessionId) {
        router.push(`/dashboard/training/sessions/${data.firstSessionId}/edit`);
      } else {
        router.push(`/dashboard/training/series/${data.series.id}/edit`);
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Trainingsserie konnte nicht erstellt werden.");
    } finally {
      setSubmitting(false);
    }
  }

  const submitLabel = "Training erstellen";

  return (
    <form
      onSubmit={handleSubmit}
      className={`space-y-5 ${TRAINING_FORM_STICKY_FOOTER_RESERVE_CLASS}`}
      data-testid="training-create-form"
    >
      {missingItems.length > 0 ? (
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm" data-testid="training-create-guided-progress">
          <p className="text-xs text-[var(--text-2)]">
            Noch {missingItems.length} {missingItems.length === 1 ? "Angabe fehlt" : "Angaben fehlen"}
          </p>
          <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs font-medium text-[var(--foreground)]" data-testid="training-create-guided-progress-list">
            {missingItems.map((item) => (
              <li key={item} className="flex items-center gap-1">
                <span className="text-[var(--muted)]" aria-hidden>•</span>
                {item}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div
          className="rounded-lg border border-emerald-500/30 bg-emerald-500/[0.08] px-3 py-2 text-sm text-emerald-200"
          data-testid="training-create-guided-progress"
        >
          Bereit zum Erstellen
        </div>
      )}

      <SportingActivityFormIdentitySummary
        activityKind="TRAINING"
        typeLabel="TRAINING"
        title="Neues Training"
      />

      <PlanningEditorOperationalWorkspace
        testId="training-create-operational-workspace"
        secondaryRail={
          selectedTeamSeason ? (
            <PlanningPublicationPanel testId="training-create-publication-panel">
              <TrainingRecordPublicationSection
                teamId={selectedTeamSeason.teamId}
                teamSeasonId={selectedTeamSeason.id}
                initialPublication={{ trainingWebsiteVisible: false, infoboardVisible: false }}
                canEditTeamPublication={canEditTeamPublication}
                teamSettingsHref={`/dashboard/teams/${selectedTeamSeason.teamId}/settings`}
              />
            </PlanningPublicationPanel>
          ) : null
        }
        primary={
      <div className="divide-y divide-[var(--border)] overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
        <GuidedStep
          index={1}
          title="Team"
          hint="Team · Saison und Trainingsname."
          complete={teamStepComplete}
          collapsed={teamCollapsed}
          summary={selectedTeamSeason ? `${selectedTeamSeason.teamName} · ${selectedTeamSeason.seasonName} — „${title}“` : undefined}
          onExpand={() => setTeamCollapsed(false)}
          onBlurCapture={(e) => handleStepBlur(e, teamStepComplete, () => setTeamCollapsed(true))}
        >
          <div className="grid gap-3">
            <label className="block space-y-1">
              <span className="fca-label">Team / Saison</span>
              {teamSeasons.length === 0 ? (
                <p className="mt-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-700 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-400">
                  Kein Team mit Schreibzugriff verfügbar. Bitte wenden Sie sich an die Koordination.
                </p>
              ) : (
                <TeamSeasonSearchablePicker
                  options={teamSeasons}
                  value={teamSeasonId}
                  onChange={setTeamSeasonId}
                  required
                  testId="training-create-team-season-select"
                />
              )}
            </label>

            {selectedTeamSeason ? (
              <label className="block space-y-1">
                <span className="fca-label">Trainingsname</span>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    setTitleTouched(true);
                  }}
                  placeholder="z. B. Junioren D-7 D1 Training"
                  className="fca-input"
                  required
                  data-testid="training-create-title"
                />
              </label>
            ) : null}
          </div>
        </GuidedStep>

        <GuidedStep
          index={2}
          title="Termin"
          hint="Datum und Uhrzeit des ersten Trainingstermins."
          complete={terminStepComplete}
          collapsed={terminCollapsed}
          summary={
            date
              ? `${date} · ${startsAt}–${endsAt}${derivedWeekday ? ` (${WEEKDAY_LABELS[derivedWeekday]})` : ""}`
              : undefined
          }
          onExpand={() => setTerminCollapsed(false)}
          onBlurCapture={(e) => handleStepBlur(e, terminStepComplete, () => setTerminCollapsed(true))}
        >
          <div className="flex flex-wrap items-end gap-3">
            <label className="block min-w-[10rem] flex-1 space-y-1">
              <span className="fca-label">Datum</span>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="fca-input"
                required
                data-testid="training-create-date"
              />
            </label>
            <label className={cn("block space-y-1", TRAINING_FORM_TIME_FIELD_WIDTH_CLASS)}>
              <span className="fca-label">Start</span>
              <SceClockField
                value={startsAt}
                onChange={(clockText) => handleStartsAtChange(clockText)}
                className={TRAINING_FORM_COMPACT_TIME_INPUT_CLASS}
                required
                data-testid="training-create-starts-at"
              />
            </label>
            <label className={cn("block space-y-1", TRAINING_FORM_TIME_FIELD_WIDTH_CLASS)}>
              <span className="fca-label">Ende</span>
              <SceClockField
                value={endsAt}
                onChange={(clockText) => handleEndsAtChange(clockText)}
                className={TRAINING_FORM_COMPACT_TIME_INPUT_CLASS}
                required
                data-testid="training-create-ends-at"
              />
            </label>
            {derivedWeekday ? (
              <p
                className="flex items-center gap-1.5 pb-2 text-xs text-[var(--text-2)]"
                data-testid="training-create-weekday-label"
              >
                <CalendarDays className="h-3.5 w-3.5" aria-hidden />
                {WEEKDAY_LABELS[derivedWeekday]}
              </p>
            ) : null}
          </div>
          <p
            className="mt-1 text-xs text-[var(--muted)]"
            data-testid="training-create-standard-duration"
          >
            Standarddauer · {formatConfiguredTrainingDurationLabel(defaultTrainingDurationMinutes)}
          </p>
          {date && !timesValid ? <p className="mt-1 text-xs text-rose-600">Start muss vor Ende liegen.</p> : null}
        </GuidedStep>

        <div className="px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[var(--border-strong)] text-[0.7rem] font-semibold text-[var(--text-2)]" aria-hidden>
              3
            </span>
            <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-[var(--foreground)]">
                <Repeat className="h-3.5 w-3.5 text-[var(--sce-primary)]" aria-hidden />
                Wiederholung
              </div>
              <div className="flex gap-1 rounded-lg border border-[var(--border)] p-0.5" role="radiogroup" aria-label="Wiederholung">
                <button
                  type="button"
                  onClick={() => setIsRecurring(false)}
                  aria-pressed={!isRecurring}
                  data-testid="training-create-recurrence-no"
                  className={cn(
                    "flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                    !isRecurring
                      ? "bg-[var(--sce-primary)] text-white"
                      : "text-[var(--text-2)] hover:bg-[var(--surface-2)]",
                  )}
                >
                  Einmalig
                </button>
                <button
                  type="button"
                  onClick={() => setIsRecurring(true)}
                  aria-pressed={isRecurring}
                  data-testid="training-create-recurrence-yes"
                  className={cn(
                    "flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                    isRecurring
                      ? "bg-[var(--sce-primary)] text-white"
                      : "text-[var(--text-2)] hover:bg-[var(--surface-2)]",
                  )}
                >
                  Wiederkehrend
                </button>
              </div>
            </div>
          </div>

          {isRecurring ? (
            <div className="mt-2.5 pl-[2.125rem]">
              <label className="block space-y-1 md:w-1/2">
                <span className="fca-label">Wiederholen bis</span>
                <input
                  type="date"
                  value={validUntil}
                  onChange={(e) => setValidUntil(e.target.value)}
                  min={date || undefined}
                  className="fca-input"
                  required={isRecurring}
                  data-testid="training-create-valid-until"
                />
              </label>
              {date ? (
                <p className="mt-1.5 text-xs text-[var(--text-2)]">
                  Wöchentlich an {derivedWeekday ? WEEKDAY_LABELS[derivedWeekday] : "—"}, bis zum gewählten Datum.
                </p>
              ) : null}
            </div>
          ) : (
            <p className="mt-1.5 pl-[2.125rem] text-xs text-[var(--text-2)]">Einmaliges Training am {date || "gewählten Tag"}.</p>
          )}
        </div>

        <div className="px-4 py-3">
          <div className="mb-3 flex items-center gap-2.5">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[var(--border-strong)] text-[0.7rem] font-semibold text-[var(--text-2)]" aria-hidden>
              4
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-semibold text-[var(--foreground)]">Spielfeld / Halle</h2>
            </div>
          </div>
          <div className="pl-[2.125rem]">
            <PlanningSingleResourceAssignment
              kind="pitch_hall"
              showSubjectLabel={false}
              subjectLabel="Spielfeld / Halle"
              resourceName={resources[0]?.facilityResourceName ?? null}
              unassignedLabel="Kein Spielfeld / keine Halle zugewiesen"
              facilityGroups={pitchHallFacilityGroups}
              selectedResourceIds={allocatedResourceIds}
              onSelect={addResourceDraft}
              onDeselect={(id) => {
                const row = resources.find((r) => r.facilityResourceId === id);
                if (row) removeResourceDraft(row.localId);
              }}
              availabilityByResourceId={pitchAvailability}
              canManage
              testId="training-create-resource"
            />
          </div>
        </div>

        <div className="px-4 py-3">
          <div className="mb-3 flex items-center gap-2.5">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[var(--border-strong)] text-[0.7rem] font-semibold text-[var(--text-2)]" aria-hidden>
              5
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-semibold text-[var(--foreground)]">Garderobe</h2>
            </div>
          </div>
          <div className="pl-[2.125rem]">
            <PlanningSingleResourceAssignment
              kind="dressing_room"
              showSubjectLabel={false}
              subjectLabel="Garderobe"
              resourceName={dressingRooms[0]?.facilityResourceName ?? null}
              unassignedLabel="Keine Garderobe zugewiesen"
              facilityGroups={dressingRoomFacilityGroups}
              selectedResourceIds={allocatedDressingRoomIds}
              onSelect={addDressingRoomDraft}
              onDeselect={(id) => {
                const row = dressingRooms.find((r) => r.facilityResourceId === id);
                if (row) removeDressingRoomDraft(row.localId);
              }}
              availabilityByResourceId={dressingRoomAvailability}
              canManage
              testId="training-create-dressing-room"
            />
          </div>
        </div>

      </div>
        }
      />

      <PlanningEditorZeitstandardLink
        canManageFacilities={canManageFacilities}
        label="Zeitstandards (Trainingsdauer)"
      />

      <PlanningEditorParticipantsSection
        headingId="training-create-participants-heading"
        testId="training-create-participants-section"
        persisted={false}
      />

      <PlanningEditorWorkSection
        headingId="training-create-work-heading"
        testId="training-create-work-section"
        persisted={false}
        locale="de-CH"
        tasksPanel={null}
      />

      <PlanningEditorCollaborationSection
        headingId="training-create-collaboration-heading"
        testId="training-create-collaboration-section"
        persisted={false}
        tenantSlug=""
        canEdit={false}
        currentUserId={null}
        locale="de-CH"
        timezone={DEFAULT_TRAINING_SERIES_TIMEZONE}
      />

      {result ? (
        <div className="fca-status-box fca-status-box-success text-sm" data-testid="training-create-success">
          Training erstellt — {result.generation.occurrencesInWindow} Termin
          {result.generation.occurrencesInWindow === 1 ? "" : "e"} generiert.
        </div>
      ) : null}

      {error ? <div className="fca-status-box fca-status-box-error">{error}</div> : null}

      <div className={TRAINING_FORM_STICKY_FOOTER_CLASS}>
        <button
          type="submit"
          disabled={!canSubmit}
          data-testid="training-create-submit"
          className="fca-button-primary"
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Wird erstellt…
            </>
          ) : (
            submitLabel
          )}
        </button>

        <button type="button" onClick={() => router.push("/dashboard/training")} className="fca-button-secondary">
          Abbrechen
        </button>
      </div>
      <p className="sr-only" id={`${formId}-hint`}>
        Team, Tag, Start-/Endzeit und eine Wiederholungsentscheidung sind erforderlich, um ein Training zu erstellen.
      </p>
    </form>
  );
}
