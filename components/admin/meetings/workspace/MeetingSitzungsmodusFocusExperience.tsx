"use client";

import { useEffect, useMemo, useRef, useState, type HTMLAttributes, type ReactNode } from "react";
import TenantLogo from "@/components/admin/branding/TenantLogo";
import {
  AlertTriangle,
  Clock3,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  ChevronDown,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useMeetingAgendaTimer } from "@/components/admin/meetings/workspace/MeetingAgendaTimerProvider";
import { normalizeAgendaDurationMin } from "@/lib/meetings/agenda-duration";
import { MeetingTraktandumOutcomeActions } from "@/components/admin/meetings/workspace/MeetingTraktandumOutcomeActions";
import { MEETING_AGENDA_ITEM_STATUS_LABEL } from "@/lib/meetings/agenda-item-presentation";
import type { MeetingSubEntities, MeetingLiveData } from "@/lib/meetings/queries";
import type { MeetingTraktandumTaskCreateBaseProps } from "@/components/admin/meetings/workspace/MeetingTraktandumAufgabeCreate";
import { isTraktandumAgendaNotesDirty, useTraktandumAgendaNotesDraft } from "@/lib/meetings/meeting-traktandum-agenda-notes-draft";
import { MeetingTraktandumAgendaNotes } from "@/components/admin/meetings/workspace/MeetingTraktandumAgendaNotes";
import { MEETING_SITZUNGSMODUS_PRIMARY_ACTION_CLASS } from "@/lib/meetings/meeting-sitzungsmodus-primary-action-styles";
import type { TenantFormatConfig } from "@/lib/tenant-runtime/formatters";
import {
  buildSitzungsmodusFocusTimerCaption,
  deriveSitzungsmodusTimerProgressRatio,
  formatAgendaDurationMinLabel,
} from "@/lib/meetings/sitzungsmodus/meeting-sitzungsmodus-focus-presentation";
import { buildAgendaItemErgebnisseRows } from "@/lib/meetings/agenda-item-ergebnisse";
import type { MeetingWorkspaceTabId } from "@/lib/nav/meeting-workspace-tab-config";

export const FOCUS_TEST_ID = "meeting-sitzungsmodus-focus";

type AgendaItem = MeetingSubEntities["agendaItems"][number];
type MeetingAction = MeetingSubEntities["actions"][number];
type MeetingDecision = MeetingSubEntities["decisions"][number];

export type MeetingSitzungsmodusFocusExperienceProps = {
  clubName: string;
  clubLogoUrl?: string | null;
  meeting: MeetingLiveData;
  meetingSlug: string;
  meetingTitle: string;
  fmtCfg: TenantFormatConfig;
  participantCount: number;
  agendaItems: AgendaItem[];
  decisions: MeetingDecision[];
  actions: MeetingAction[];
  agendaLinkedTasks?: import("@/lib/meetings/agenda-item-ergebnisse").AgendaLinkedTaskSummary[];
  agendaDisplayOrder?: Map<string, number>;
  onDecisionCreated?: () => void | Promise<void>;
  onActionCreated?: () => void | Promise<void>;
  onAgendaNotesUpdated?: (agendaItemId: string, notes: string) => void;
  onMarkAgendaDiscussed?: (agendaItemId: string) => void | Promise<void>;
  meetingTaskCreate?: MeetingTraktandumTaskCreateBaseProps | null;
  onTaskCreated?: (summary: import("@/lib/meetings/agenda-item-ergebnisse").AgendaLinkedTaskSummary) => void | Promise<void>;
  canManage: boolean;
};

function formatMeetingScheduleLine(meeting: MeetingLiveData, fmtCfg: TenantFormatConfig): string | null {
  if (!meeting.meetingDate) return null;
  const start = new Date(meeting.meetingDate);
  const end =
    typeof meeting.plannedDurationMin === "number" && meeting.plannedDurationMin > 0
      ? new Date(start.getTime() + meeting.plannedDurationMin * 60_000)
      : null;
  const timeFmt = new Intl.DateTimeFormat(fmtCfg.locale ?? "de-CH", {
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: fmtCfg.timezone ?? "Europe/Zurich",
  });
  const startLabel = timeFmt.format(start);
  if (!end) return startLabel;
  const endLabel = timeFmt.format(end);
  const duration =
    typeof meeting.plannedDurationMin === "number" && meeting.plannedDurationMin > 0
      ? ` · ${meeting.plannedDurationMin} Min.`
      : "";
  return `${startLabel}–${endLabel}${duration}`;
}

export function MeetingSitzungsmodusFocusExperience(props: MeetingSitzungsmodusFocusExperienceProps) {
  const timer = useMeetingAgendaTimer();
  const topicHeadingRef = useRef<HTMLDivElement>(null);
  const [tempDuration, setTempDuration] = useState("");
  const [discussedPending, setDiscussedPending] = useState(false);
  const [discussedError, setDiscussedError] = useState<string | null>(null);
  const [agendaMobileOpen, setAgendaMobileOpen] = useState(false);

  const activeItem = timer?.activeItem ?? null;
  const { draft: activeNotesDraft } = useTraktandumAgendaNotesDraft(props.meeting.id, activeItem?.id ?? "");
  const notesBlocked = Boolean(activeItem && props.canManage && isTraktandumAgendaNotesDirty(activeNotesDraft));
  const activePosition = activeItem && timer
    ? (timer.orderedItems.find((i) => i.id === activeItem.id)?.position ?? null)
    : null;

  const agendaById = useMemo(() => new Map(props.agendaItems.map((a) => [a.id, a])), [props.agendaItems]);

  const outcomeCount = useMemo(() => {
    if (!activeItem) return 0;
    return buildAgendaItemErgebnisseRows({
      meetingSlug: props.meetingSlug,
      agendaItemId: activeItem.id,
      decisions: props.decisions,
      actions: props.actions,
      tasks: props.agendaLinkedTasks ?? [],
    }).length;
  }, [
    activeItem,
    activePosition,
    props.actions,
    props.agendaLinkedTasks,
    props.decisions,
    props.meeting.id,
    props.meetingSlug,
  ]);

  useEffect(() => {
    const el = timer?.focusCardRef.current;
    if (!el || !timer) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) timer.setFocusCardInView(entry.isIntersecting);
      },
      { threshold: 0.12, rootMargin: "-72px 0px 0px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [timer?.state.modeActive, timer]);

  if (!timer?.focusPresentationActive || !timer.state.modeActive) return null;

  const { state, presentation, remainingSec, lifecycle, orderedItems } = timer;
  const topicCount = orderedItems.length;
  const discussedCount = orderedItems.filter(item => agendaById.get(item.id)?.status === "DISCUSSED").length;
  const activeIndex = activeItem ? timer.orderedItemIds.indexOf(activeItem.id) : -1;
  const isFinalTopic = activeIndex >= 0 && activeIndex >= timer.orderedItemIds.length - 1;

  const plannedMin =
    activeItem?.durationMin ??
    (state.temporaryDurationSec ? Math.round(state.temporaryDurationSec / 60) : null);

  const needsTemp =
    activeItem &&
    (activeItem.durationMin == null || activeItem.durationMin <= 0) &&
    state.budgetSec === 0 &&
    lifecycle !== "running" &&
    lifecycle !== "paused";

  const hasDuration = state.budgetSec > 0 || Boolean(state.temporaryDurationSec);
  const progressRatio = deriveSitzungsmodusTimerProgressRatio(state, remainingSec);

  const countdownToneClass =
    presentation.kind === "warning"
      ? "text-amber-800"
      : presentation.kind === "final"
        ? "text-red-900"
        : presentation.kind === "expired" || presentation.kind === "overtime"
          ? "text-red-700"
          : "text-[var(--foreground)]";

  const scheduleLine = formatMeetingScheduleLine(props.meeting, props.fmtCfg);
  const displayMeetingTitle = (props.meetingTitle || props.meeting.title || "").trim();
  const displayClubName = props.clubName.trim();
  const tenantCrestAlt = displayClubName ? `${displayClubName} Logo` : "Club logo";

  function scrollTopicHeadingIntoView() {
    const reduceMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    requestAnimationFrame(() => {
      topicHeadingRef.current?.scrollIntoView({
        behavior: reduceMotion ? "auto" : "auto",
        block: "start",
      });
    });
  }

  function selectAgendaTopic(id: string, scrollToTopic = false) {
    if (notesBlocked || discussedPending) return;
    timer?.selectTopic(id);
    if (scrollToTopic) scrollTopicHeadingIntoView();
  }
  const timerCaption = buildSitzungsmodusFocusTimerCaption({
    presentation,
    lifecycle,
    plannedDurationMin: plannedMin,
    topicCount,
    hasActiveTopic: Boolean(activeItem),
  });

  function agendaItemStatusLabel(item: AgendaItem, isActive: boolean): string {
    if (item.status === "DISCUSSED") {
      return `Besprochen · ${formatAgendaDurationMinLabel(item.durationMin)}`;
    }
    if (isActive) {
      const phase =
        lifecycle === "running"
          ? "In Besprechung"
          : lifecycle === "paused"
            ? "Pausiert"
            : lifecycle === "expired"
              ? "Zeit abgelaufen"
              : lifecycle === "ready"
                ? "Bereit"
                : "In Besprechung";
      return `${phase} · ${formatAgendaDurationMinLabel(item.durationMin)}`;
    }
    return `Offen · ${formatAgendaDurationMinLabel(item.durationMin)}`;
  }

  const focusPositionLabel =
    activePosition != null ? `Traktandum ${activePosition} von ${topicCount}` : `Traktanden ${topicCount}`;

  return (
    <div
      className="mx-auto w-full max-w-[1320px] px-3 pb-10 pt-3 sm:px-5 lg:px-7"
      data-testid="meeting-sitzungsmodus-focus-root"
    >
      <header
        className="mb-5 flex flex-col gap-3 border-b border-[var(--border)]/70 pb-4 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
        data-testid="meeting-sitzungsmodus-focus-header"
      >
        <div
          className="flex min-w-0 flex-1 items-start gap-2.5 sm:gap-3"
          data-testid="meeting-sitzungsmodus-focus-tenant-identity"
        >
          {displayClubName ? (
            <>
              <span className="shrink-0 lg:hidden">
                <TenantLogo
                  logoUrl={props.clubLogoUrl}
                  size={46}
                  variant="header-crest"
                  displayName={displayClubName}
                  alt={tenantCrestAlt}
                />
              </span>
              <span className="hidden shrink-0 lg:inline-flex">
                <TenantLogo
                  logoUrl={props.clubLogoUrl}
                  size={66}
                  variant="header-crest"
                  displayName={displayClubName}
                  alt={tenantCrestAlt}
                />
              </span>
            </>
          ) : null}
          <div className="min-w-0 flex-1 space-y-0.5">
            {displayClubName ? (
              <p className="sce-tenant-header-identity-name min-w-0 break-words text-sm leading-tight [overflow-wrap:anywhere] lg:text-base">
                {displayClubName}
              </p>
            ) : null}
            {displayMeetingTitle ? (
              <h1
                className="text-base font-semibold text-[var(--foreground)] lg:text-lg"
                data-testid="meeting-sitzungsmodus-focus-meeting-title"
              >
                {displayMeetingTitle}
              </h1>
            ) : null}
            {scheduleLine ? (
              <p className="text-xs text-[var(--text-2)] lg:text-sm" data-testid="meeting-sitzungsmodus-focus-schedule">
                {scheduleLine}
              </p>
            ) : null}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
          <button
            type="button"
            className="fca-button-secondary text-sm"
            onClick={() => timer.setChime(!state.chimeEnabled)}
            aria-pressed={state.chimeEnabled}
            data-testid="meeting-sitzungsmodus-focus-chime"
          >
            {state.chimeEnabled ? <Volume2 className="mr-1.5 inline h-4 w-4" aria-hidden /> : <VolumeX className="mr-1.5 inline h-4 w-4" aria-hidden />}
            Ton {state.chimeEnabled ? "an" : "aus"}
          </button>
          <button
            type="button"
            className="fca-button-secondary inline-flex items-center gap-1.5 text-sm"
            disabled={notesBlocked || discussedPending}
            onClick={() => {
              timer.exitFocusPresentation();
              window.dispatchEvent(
                new CustomEvent("meeting-workspace-navigate-tab", {
                  detail: { tab: "traktanden" satisfies MeetingWorkspaceTabId },
                }),
              );
              window.requestAnimationFrame(() => {
                document
                  .getElementById("meeting-workspace-section-traktanden")
                  ?.scrollIntoView({ behavior: "auto", block: "start" });
              });
            }}
            data-testid="meeting-sitzungsmodus-exit-focus"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Zur Übersicht
          </button>
        </div>
      </header>

      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:gap-6">
        <aside className="hidden w-full min-w-[260px] max-w-[280px] shrink-0 rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] p-3.5 lg:sticky lg:top-4 lg:block lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto">
          <AgendaSidebar
            orderedItems={orderedItems}
            agendaById={agendaById}
            activeItemId={activeItem?.id ?? null}

            topicCount={topicCount}
            onSelectTopic={(id) => selectAgendaTopic(id, true)}
            navigationDisabled={notesBlocked || discussedPending}
            agendaItemStatusLabel={agendaItemStatusLabel}
            participantCount={props.participantCount}

          />
        </aside>

        <MotionSafe className="lg:hidden">
          <button
            type="button"
            className="flex min-h-11 w-full items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm font-medium"
            aria-expanded={agendaMobileOpen}
            onClick={() => setAgendaMobileOpen((open) => !open)}
            data-testid="meeting-sitzungsmodus-agenda-disclosure"
          >
            <span>{agendaMobileOpen ? "Traktanden ausblenden" : "Traktanden anzeigen"}</span>
            <ChevronDown className={`h-4 w-4 transition ${agendaMobileOpen ? "rotate-180" : ""}`} aria-hidden />
          </button>
          {agendaMobileOpen ? (
            <MotionSafe className="mt-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3">
              <AgendaSidebar
                orderedItems={orderedItems}
                agendaById={agendaById}
                activeItemId={activeItem?.id ?? null}

                topicCount={topicCount}
                onSelectTopic={(id) => {
                  selectAgendaTopic(id, true);
                  setAgendaMobileOpen(false);
                }}
                navigationDisabled={notesBlocked || discussedPending}
            agendaItemStatusLabel={agendaItemStatusLabel}
                participantCount={props.participantCount}

              />
            </MotionSafe>
          ) : null}
        </MotionSafe>

        <main className="min-w-0 flex-1">
          <div ref={timer.focusCardRef} className="space-y-5" data-testid={FOCUS_TEST_ID}>

            {topicCount === 0 ? (
              <p className="text-sm text-[var(--text-2)]" data-testid="meeting-sitzungsmodus-empty-agenda">
                Keine Traktanden in dieser Sitzung.
              </p>
            ) : null}

            {activeItem ? (
              <div
                ref={topicHeadingRef}
                className="sce-sitzungsmodus-topic-heading space-y-1"
                data-testid="meeting-sitzungsmodus-topic-heading"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-2)]">
                  <span data-sce-status-tone={lifecycle === "expired" ? "danger" : lifecycle === "running" ? "progress" : lifecycle === "paused" ? "waiting" : activeItem.status === "DISCUSSED" ? "success" : "neutral"} className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-medium">
                    {lifecycle === "expired"
                      ? "Zeit abgelaufen"
                      : lifecycle === "running"
                        ? "In Besprechung"
                        : lifecycle === "paused"
                          ? "Pausiert"
                          : lifecycle === "ready"
                            ? "Bereit"
                            : MEETING_AGENDA_ITEM_STATUS_LABEL[activeItem.status]}
                  </span>
                  <span className="tabular-nums" data-testid="meeting-sitzungsmodus-context-line">{focusPositionLabel} · {discussedCount}/{topicCount} besprochen</span>
                </div>
                <h2 className="text-xl font-semibold leading-tight text-[var(--foreground)] [overflow-wrap:anywhere] sm:text-2xl">{activeItem.title}</h2>
                {activeItem.owner ? (
                  <p className="text-sm text-[var(--text-2)]">Verantwortlich: {activeItem.owner}</p>
                ) : null}
              </div>
            ) : null}

            {topicCount > 0 && activeItem ? (
            <div
              className="rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] px-4 py-5 sm:px-6 sm:py-6"
              data-testid="meeting-sitzungsmodus-timer-surface"
            >
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  {timerCaption ? (
                    <p className="flex items-center gap-2 text-sm text-[var(--text-2)]" data-testid="meeting-sitzungsmodus-timer-caption">
                      <Clock3 size={16} aria-hidden data-icon-tone="inherit"/>{timerCaption}
                    </p>
                  ) : null}
                  <div className="mt-1 flex items-center gap-2">
                    {presentation.kind === "warning" ? (
                      <AlertTriangle className="h-5 w-5 shrink-0 text-amber-700" aria-hidden />
                    ) : null}
                    <p
                      className={`font-sans text-5xl font-semibold tabular-nums tracking-tight sm:text-6xl ${countdownToneClass}`}
                      aria-hidden="true"
                      data-testid="meeting-sitzungsmodus-countdown"
                    >
                      {presentation.display}
                    </p>
                  </div>
                  {hasDuration && lifecycle !== "none" ? (
                    <div
                      className="mt-4 h-2 w-full min-w-36 max-w-md overflow-hidden rounded-full bg-[var(--border)]"
                      role="progressbar"
                      aria-valuenow={Math.round(progressRatio * 100)}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      data-testid="meeting-sitzungsmodus-timer-progress"
                    >
                      <div
                        className={`h-full rounded-full motion-safe:transition-[width] duration-300 ${presentation.kind === "warning" ? "bg-amber-700" : ["final","expired","overtime"].includes(presentation.kind) ? "bg-red-700" : "bg-[var(--sce-primary)]"}`}
                        style={{ width: `${Math.round(progressRatio * 100)}%` }}
                      />
                    </div>
                  ) : null}
                </div>
                <MotionSafe className="flex flex-wrap gap-2">
                  {state.phase === "running" ? (
                    <button
                      type="button"
                      className={MEETING_SITZUNGSMODUS_PRIMARY_ACTION_CLASS}
                      onClick={timer.pauseTimer}
                      data-testid="meeting-sitzungsmodus-pause"
                    >
                      <Pause className="h-4 w-4" aria-hidden />
                      Pause
                    </button>
                  ) : state.phase === "paused" ? (
                    <button
                      type="button"
                      className={MEETING_SITZUNGSMODUS_PRIMARY_ACTION_CLASS}
                      onClick={timer.resumeTimer}
                      disabled={!activeItem}
                      data-testid="meeting-sitzungsmodus-resume"
                    >
                      <Play className="h-4 w-4" aria-hidden />
                      Fortsetzen
                    </button>
                  ) : lifecycle === "ready" || needsTemp ? (
                    <button
                      type="button"
                      className={MEETING_SITZUNGSMODUS_PRIMARY_ACTION_CLASS}
                      data-testid="meeting-sitzungsmodus-primary-start"
                      onClick={() => {
                        if (needsTemp) {
                          const min = normalizeAgendaDurationMin(tempDuration);
                          if (!min) return;
                          timer.startTimer(min);
                          return;
                        }
                        timer.startTimer();
                      }}
                      disabled={
                        !activeItem || Boolean(needsTemp && !normalizeAgendaDurationMin(tempDuration))
                      }
                    >
                      <Play className="h-4 w-4" aria-hidden />
                      Timer starten
                    </button>
                  ) : null}

                  {hasDuration && lifecycle !== "none" ? (
                    <button
                      type="button"
                      className="fca-button-secondary text-sm"
                      onClick={timer.extendOneMinute}
                      disabled={!activeItem}
                      data-testid="meeting-sitzungsmodus-extend"
                    >
                      +1 Min.
                    </button>
                  ) : null}
                </MotionSafe>
              </div>

              {needsTemp ? (
                <MotionSafe className="mt-3 flex flex-wrap items-end gap-2">
                  <label className="block text-xs font-semibold text-[var(--muted)]">
                    Temporäre Dauer (Min.)
                    <input
                      type="number"
                      min={1}
                      className="mt-1 block w-28 rounded-lg border border-[var(--border)] px-2 py-1.5 text-sm"
                      value={tempDuration}
                      onChange={(e) => setTempDuration(e.target.value)}
                    />
                  </label>
                </MotionSafe>
              ) : null}
            </div>
            ) : null}

            {props.meeting.id && activeItem ? (
              <MotionSafe>
                <MeetingTraktandumAgendaNotes key={activeItem.id}
                  meetingId={props.meeting.id}
                  agendaItemId={activeItem.id}
                  agendaItem={activeItem}
                  canManage={props.canManage}
                  testIdPrefix="meeting-sitzungsmodus-focus"
                  notesSectionTitle="Protokollnotizen"
                  notesSavePrimaryButtonClass={MEETING_SITZUNGSMODUS_PRIMARY_ACTION_CLASS}
                  onNotesSaved={(notes) => props.onAgendaNotesUpdated?.(activeItem.id, notes ?? "")}
                />
              </MotionSafe>
            ) : null}

            {props.meeting.id && activeItem && activePosition != null ? (
              <MotionSafe className="space-y-3" data-testid="meeting-sitzungsmodus-topic-wrapup">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[var(--foreground)]">Ergebnisse</h3>
                  <p className="text-xs text-[var(--muted)]" data-testid="meeting-sitzungsmodus-outcome-count">
                    {outcomeCount > 0 ? outcomeCount : null}
                  </p>
                </div>
                <MeetingTraktandumOutcomeActions
                  meetingId={props.meeting.id}
                  meetingSlug={props.meetingSlug}
                  meetingTitle={props.meetingTitle}
                  agendaItemId={activeItem.id}
                  agendaTitle={activeItem.title}
                  agendaPosition={activePosition}
                  agendaNotes={activeItem.notes ?? null}
                  canManage={props.canManage}
                  testIdPrefix="meeting-sitzungsmodus-focus"
                  onDecisionCreated={props.onDecisionCreated ?? (async () => {})}
                  onActionCreated={props.onActionCreated ?? (async () => {})}
                  onTaskCreated={props.onTaskCreated ?? (async () => {})}
                  meetingTaskCreate={props.meetingTaskCreate ?? null}
                  decisions={props.decisions}
                  actions={props.actions}
                  agendaLinkedTasks={props.agendaLinkedTasks ?? []}
                  onNotesUpdated={(notes) => props.onAgendaNotesUpdated?.(activeItem.id, notes)}
                  omitCaptureHeading
                />

                <MotionSafe
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 sm:p-4 space-y-2"
                  data-testid="meeting-sitzungsmodus-topic-continue"
                >
                  {notesBlocked ? <p role="status" className="text-xs text-[var(--text-2)]">Notizen speichern, bevor das Traktandum gewechselt oder abgeschlossen wird.</p> : null}
                  {discussedError ? (
                    <p className="text-sm text-red-700" role="alert">
                      {discussedError}
                    </p>
                  ) : null}
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <button
                      type="button"
                      className="fca-button-secondary text-sm"
                      hidden={isFinalTopic}
                    disabled={notesBlocked || discussedPending || isFinalTopic}
                      onClick={() => timer.nextTopic()}
                      data-testid="meeting-sitzungsmodus-continue-without-outcome"
                    >
                      Offen lassen
                    </button>
                    <button
                      type="button"
                      className={MEETING_SITZUNGSMODUS_PRIMARY_ACTION_CLASS}
                      disabled={notesBlocked || discussedPending || !props.canManage || !props.onMarkAgendaDiscussed}
                      onClick={async () => {
                        setDiscussedError(null);
                        setDiscussedPending(true);
                        try {
                          if (activeItem.status !== "DISCUSSED") await props.onMarkAgendaDiscussed?.(activeItem.id);
                      if (isFinalTopic) timer.exitFocusPresentation();
                      else timer.nextTopic();
                        } catch (error) {
                          setDiscussedError(error instanceof Error ? error.message : "Speichern fehlgeschlagen.");
                        } finally {
                          setDiscussedPending(false);
                        }
                      }}
                      data-testid="meeting-sitzungsmodus-mark-discussed-continue"
                    >
                      {discussedPending ? "Wird gespeichert…" : isFinalTopic ? "Besprochen & zur Übersicht" : "Besprochen & weiter"}
                      {!discussedPending && <ArrowRight size={16} aria-hidden/>}
                    </button>
                  </div>
                  
                </MotionSafe>
              </MotionSafe>
            ) : null}

            {activeItem && (lifecycle === "running" || lifecycle === "paused" || lifecycle === "expired") ? (
              <MotionSafe
                className="border-t border-[var(--border)]/60 pt-3"
                data-testid="meeting-sitzungsmodus-secondary"
              >
                <button
                  type="button"
                  className="fca-button-ghost inline-flex items-center gap-1 text-xs"
                  onClick={timer.requestReset}
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                  Zurücksetzen
                </button>
              </MotionSafe>
            ) : null}

            {timer.resetConfirmOpen ? <ResetConfirmDialog timer={timer} /> : null}

            <span className="sr-only" data-testid="meeting-sitzungsmodus-lifecycle">
              {lifecycle}
            </span>
            <span className="sr-only">Verbleibende Sekunden: {Math.round(remainingSec)}</span>
          </div>
        </main>
      </div>
    </div>
  );
}

type AgendaSidebarProps = {
  orderedItems: Array<{ id: string; title: string; durationMin: number | null; position: number }>;
  agendaById: Map<string, AgendaItem>;
  activeItemId: string | null;

  topicCount: number;
  onSelectTopic: (id: string) => void;
  navigationDisabled: boolean;
  agendaItemStatusLabel: (item: AgendaItem, isActive: boolean) => string;
  participantCount: number;

};

function AgendaSidebar({
  orderedItems,
  agendaById,
  activeItemId,

  topicCount,
  onSelectTopic,
  navigationDisabled,
  agendaItemStatusLabel,
  participantCount,

}: AgendaSidebarProps) {
  return (
    <nav aria-label="Traktanden" className="space-y-3" data-testid="meeting-sitzungsmodus-agenda-sidebar">
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[var(--text-2)]">
          <span>Traktanden · {topicCount}</span>
          <span className="tabular-nums">{orderedItems.filter(row=>agendaById.get(row.id)?.status === "DISCUSSED").length}/{topicCount}</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-[var(--border)]" aria-hidden>
          <div className="h-full rounded-full bg-[var(--sce-primary)]" style={{width:(topicCount ? 100*orderedItems.filter(row=>agendaById.get(row.id)?.status === "DISCUSSED").length/topicCount : 0)+"%"}}/>
        </div>
      </div>
      <ul className="space-y-0.5">
        {orderedItems.map((row) => {
          const item = agendaById.get(row.id);
          if (!item) return null;
          const isActive = row.id === activeItemId;
          const discussed = item.status === "DISCUSSED";
          return (
            <li key={row.id}>
              <button
                type="button"
                className={`relative w-full min-h-14 rounded-xl border py-2.5 pl-3 pr-2 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)] ${
                  isActive
                    ? "border-[var(--sce-primary)]/30 bg-[var(--surface)]"
                    : "border-transparent bg-transparent hover:bg-[var(--surface)]"
                }`}
                disabled={navigationDisabled}
                onClick={() => onSelectTopic(row.id)}
                data-testid={`meeting-sitzungsmodus-agenda-item-${row.id}`}
                aria-current={isActive ? "step" : undefined}
              >
                <span
                  className={`absolute bottom-1.5 left-0 top-1.5 w-[3px] rounded-full ${isActive ? "bg-[var(--sce-primary)]" : "bg-transparent"}`}
                  aria-hidden
                />
                <div className="flex items-start gap-2">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center text-[11px] font-semibold tabular-nums text-[var(--muted)]">
                    {discussed ? <CheckCircle2 className="h-4 w-4 text-emerald-700" data-icon-tone="inherit" aria-hidden /> : String(row.position).padStart(2, "0")}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium leading-snug text-[var(--foreground)] [overflow-wrap:anywhere]">
                      {row.title}
                    </span>
                    <span className="mt-0.5 block text-[11px] leading-snug text-[var(--text-2)]">
                      {agendaItemStatusLabel(item, isActive)}
                    </span>
                  </span>
                </div>
              </button>
            </li>
          );
        })}
      </ul>

      <p className="text-[11px] text-[var(--text-2)]">{participantCount} Teilnehmende</p>
    </nav>
  );
}

function ResetConfirmDialog({ timer }: { timer: NonNullable<ReturnType<typeof useMeetingAgendaTimer>> }) {
  return (
    <MotionSafe
      className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3 text-sm"
      role="alertdialog"
      aria-labelledby="meeting-timer-reset-title"
    >
      <p id="meeting-timer-reset-title" className="font-medium">
        Fortschritt zurücksetzen?
      </p>
      <p className="mt-1 text-[var(--text-2)]">
        Der Timer für das aktuelle Traktandum wird auf die geplante Dauer zurückgesetzt.
      </p>
      <MotionSafe className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="fca-button-primary text-sm" onClick={timer.confirmReset}>
          Zurücksetzen bestätigen
        </button>
        <button type="button" className="fca-button-secondary text-sm" onClick={timer.cancelReset}>
          Abbrechen
        </button>
      </MotionSafe>
    </MotionSafe>
  );
}

function MotionSafe({
  children,
  className,
  ...rest
}: { children: ReactNode; className?: string } & HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={className} data-reduced-motion-safe="true" {...rest}>
      {children}
    </div>
  );
}