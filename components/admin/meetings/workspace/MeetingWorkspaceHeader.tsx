"use client";

import { sceStatusTone } from "@/lib/design-system/status-tone";
import { useRouter } from "next/navigation";
import { useState } from "react";
import Link from "next/link";
import { Loader2, MapPin, Play, Users } from "lucide-react";
import { MEETING_SITZUNGSMODUS_PRIMARY_ACTION_CLASS } from "@/lib/meetings/meeting-sitzungsmodus-primary-action-styles";
import { SceDateTile } from "@/components/design-system/date";
import type { TenantFormatConfig } from "@/lib/tenant-runtime/formatters";
import type { MeetingLiveData } from "@/lib/meetings/queries";
import {
  getMeetingLifecyclePresentation,
  getMeetingPrimaryAction,
} from "@/lib/meetings/meeting-lifecycle";
import { useMeetingAgendaTimer } from "@/components/admin/meetings/workspace/MeetingAgendaTimerProvider";
import {
  dispatchMeetingGuidedEnterSitzungsmodus,
  getSitzungsmodusSummaryActionLabel,
} from "@/lib/meetings/sitzungsmodus/meeting-guided-sitzungsmodus";
import { shouldOfferGuidedSitzungsmodusSummary } from "@/lib/meetings/sitzungsmodus/meeting-guided-summary-action";
import { protocolReviewStageStatusLabel } from "@/lib/meetings/meeting-approval-presentation";
import {
  formatMeetingPresenceLabel,
  parseMeetingLocation,
} from "@/lib/meetings/meeting-presence-location";

type Props = {
  children?: React.ReactNode;
  title: string;
  meeting: MeetingLiveData;
  slug: string;
  canManage: boolean;
  fmtCfg: TenantFormatConfig;
  agendaCount: number;
  participantCount: number;
  decisionCount: number;
  actionCount: number;
  pendingDecisionApprovals: number;
  hasInvitedParticipants?: boolean;
  onNavigateToSection?: (sectionId: string) => void;
  hasTimerScope?: boolean;
};

function formatTime(date: Date, timeZone: string) {
  return new Intl.DateTimeFormat("de-CH", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  }).format(new Date(date));
}

export default function MeetingWorkspaceHeader({
  children,
  title,
  meeting,
  slug,
  canManage,
  fmtCfg,
  agendaCount,
  participantCount,
  decisionCount,
  actionCount,
  pendingDecisionApprovals,
  hasInvitedParticipants,
  onNavigateToSection,
  hasTimerScope = false,
}: Props) {
  const router = useRouter();
  const agendaTimer = useMeetingAgendaTimer();
  const [lifecycleLoading, setLifecycleLoading] = useState(false);
  const [lifecycleError, setLifecycleError] = useState<string | null>(null);
  const presence = parseMeetingLocation(meeting.location);
  const presenceLabel = formatMeetingPresenceLabel(presence);

  const lifecycle = getMeetingLifecyclePresentation({
    status: meeting.status ?? "PLANNED",
    meetingDate: meeting.meetingDate,
    participantCount,
    agendaCount,
    decisionCount,
    actionCount,
    hasInvitedParticipants,
    conductedAt: meeting.conductedAt,
    reviewStage: meeting.reviewStage,
    protocolApprovalRequired: meeting.protocolApprovalRequired,
  });

  const lifecyclePrimary = getMeetingPrimaryAction({
    status: meeting.status ?? "PLANNED",
    meetingDate: meeting.meetingDate,
    participantCount,
    agendaCount,
    decisionCount,
    actionCount,
    hasInvitedParticipants,
    conductedAt: meeting.conductedAt,
  });

  const guidedSitzungsmodusPrimary =
    shouldOfferGuidedSitzungsmodusSummary({
      canManage,
      hasTimerScope,
      agendaCount,
      status: meeting.status ?? "PLANNED",
    }) && agendaTimer
      ? {
          label: getSitzungsmodusSummaryActionLabel(agendaTimer.state),
          isGuidedSitzungsmodus: true as const,
        }
      : null;

  const primary = guidedSitzungsmodusPrimary ?? {
    ...lifecyclePrimary,
    isGuidedSitzungsmodus: false as const,
  };

  const protocolSummary = meeting.protocolApprovalRequired
    ? protocolReviewStageStatusLabel(meeting.reviewStage, true)
    : null;

  async function handlePrimaryAction() {
    if (primary.isGuidedSitzungsmodus) {
      dispatchMeetingGuidedEnterSitzungsmodus({ revealFocus: true });
      return;
    }
    if (!primary.isGuidedSitzungsmodus && primary.lifecycleAction && canManage) {
      setLifecycleError(null);
      setLifecycleLoading(true);
      try {
        const res = await fetch(`/api/meetings/${meeting.id}/lifecycle`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: primary.lifecycleAction }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setLifecycleError((data as { error?: string }).error ?? "Aktion fehlgeschlagen.");
          return;
        }
        router.refresh();
      } catch {
        setLifecycleError("Netzwerkfehler.");
      } finally {
        setLifecycleLoading(false);
      }
      return;
    }
    if (!primary.isGuidedSitzungsmodus && !primary.targetSectionId) return;
    if (onNavigateToSection && primary.targetSectionId) {
      onNavigateToSection(primary.targetSectionId);
      return;
    }
    if (primary.targetSectionId) {
      const el = document.getElementById(primary.targetSectionId);
      el?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  const showPrimary =
    canManage &&
    (primary.isGuidedSitzungsmodus || primary.targetSectionId !== "meeting-section-traktanden") &&
    (primary.isGuidedSitzungsmodus ||
      ("lifecycleAction" in primary && primary.lifecycleAction !== undefined) ||
      ("targetSectionId" in primary && primary.targetSectionId !== null));

  return (
    <header className="min-w-0 space-y-3 [overflow-wrap:anywhere]" data-testid="meeting-workspace-header">
      <div className="flex flex-wrap items-start gap-3 sm:gap-5">
        <div className="flex shrink-0 flex-col items-center gap-1">
          <SceDateTile
            value={meeting.meetingDate}
            fmtCfg={fmtCfg}
            size="default"
            testId="meeting-header-date-tile"
          />
          <span className="text-xs font-medium tabular-nums text-[var(--foreground)]">
            {formatTime(meeting.meetingDate, fmtCfg.timezone ?? "Europe/Zurich")} Uhr
          </span>
        </div>

        <div className="min-w-0 flex-[1_1_19rem] space-y-2">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <MeetingHeaderTitleBlock title={title} />
            {showPrimary ? (
              <button
                type="button"
                onClick={() => void handlePrimaryAction()}
                disabled={lifecycleLoading}
                className={
                  primary.isGuidedSitzungsmodus
                    ? MEETING_SITZUNGSMODUS_PRIMARY_ACTION_CLASS
                    : "inline-flex max-w-full items-center gap-1.5 rounded-lg min-h-11 bg-[var(--sce-primary)] px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition hover:opacity-90 disabled:opacity-50"
                }
                data-testid="meeting-primary-action"
              >
                {lifecycleLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                ) : primary.isGuidedSitzungsmodus ? (
                  <Play className="h-4 w-4 fill-current" aria-hidden />
                ) : null}
                {primary.label}
              </button>
            ) : null}
          </div>

          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--text-2)]">
            <li className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5 text-[var(--muted)]" aria-hidden />
                {presenceLabel}
              </span>
              {presence.onlineUrl ? (
                <a
                  href={presence.onlineUrl}
                  className="font-semibold text-[var(--sce-primary)] underline-offset-2 hover:underline"
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="meeting-online-link"
                >
                  Online beitreten
                </a>
              ) : null}
            </li>
            <li className="inline-flex items-center gap-1">
              <Users className="h-3.5 w-3.5 text-[var(--muted)]" aria-hidden />
              {participantCount} Teilnehmer
            </li>
          </ul>

          {canManage ? (
            <p className="text-[11px] text-[var(--muted)]">
              <Link
                href={`/vereinsleitung/meetings/${slug}/edit`}
                className="font-semibold text-[var(--sce-primary)]"
              >
                Stammdaten bearbeiten
              </Link>
            </p>
          ) : null}
          {lifecycleError ? (
            <p className="text-xs text-rose-600" role="alert">
              {lifecycleError}
            </p>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-2">
        <dl className="flex min-w-0 flex-wrap items-center gap-2 text-xs" data-testid="meeting-workspace-status-chips">
          <StatusChip label="Sitzung" value={lifecycle.lifecycleLabel} />
          {protocolSummary && <StatusChip label="Protokollfreigabe" value={protocolSummary} muted />}
          {pendingDecisionApprovals > 0 && (
            <StatusChip label="Beschlüsse" value={`${pendingDecisionApprovals} zur Freigabe`} />
          )}
        </dl>
        {children}
      </div>
    </header>
  );
}

function StatusChip({
  label,
  value,
  muted,
}: {
  label: string;
  value: string;
  muted?: boolean;
}) {
  return (
    <div data-sce-status-tone={sceStatusTone(value)}       className={
        muted
          ? "inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1 text-[var(--text-2)]"
          : "inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[var(--foreground)]"
      }
    >
      <dt className="font-medium text-[var(--muted)]">{label}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  );
}

function MeetingHeaderTitleBlock({ title }: { title: string }) {
  return (
    <div className="min-w-0">
      <p className="break-words text-lg font-bold leading-tight tracking-tight text-[var(--foreground)] sm:text-2xl">
        {title}
      </p>
    </div>
  );
}
