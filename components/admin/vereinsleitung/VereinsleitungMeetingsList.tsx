/**
 * DB-backed meetings list. Data is fetched server-side in meetings/page.tsx
 * and passed as props.
 *
 * VISIBILITY NOTE: The meetings array passed here is visibility-filtered on the
 * server. RESTRICTED and PRIVATE meetings are excluded when the actor cannot see them.
 * The empty state MUST NOT reveal whether hidden meetings exist.
 */

import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";
import Link from "@/components/sce/navigation/IntentLink";
import { useLinkStatus } from "next/link";
import { ChevronRight, Clock3, Edit } from "lucide-react";
import { MeetingLocationGlyph } from "@/components/admin/meetings/MeetingLocationGlyph";
import ReviewStageBadge from "@/components/admin/shared/ReviewStageBadge";
import VisibilityScopeBadge from "@/components/admin/shared/VisibilityScopeBadge";
import { Badge } from "@/components/ui";
import { SCE_CD_RECORD_ROW_CLASS } from "@/components/admin/club-development/sce-club-development-surface-styles";
import type { MeetingListItem } from "@/lib/meetings/queries";
import { formatMeetingPresenceLabel, parseMeetingLocation } from "@/lib/meetings/meeting-presence-location";
import { formatDateShort, formatTime, type TenantFormatConfig } from "@/lib/tenant-runtime/formatters";

const STATUS_LABELS: Record<MeetingListItem["status"], string> = {
  PLANNED: "Geplant",
  COMPLETED: "Abgeschlossen",
  CANCELLED: "Abgesagt",
};

type StatusVariant = "default" | "success" | "danger";

const STATUS_VARIANTS: Record<MeetingListItem["status"], StatusVariant> = {
  PLANNED: "default",
  COMPLETED: "success",
  CANCELLED: "danger",
};

function formatPlannedDuration(minutes: number | null | undefined) {
  if (minutes == null || minutes <= 0) return null;
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest > 0 ? `${hours} h ${rest} min` : `${hours} h`;
}

export type MeetingRow = Pick<MeetingListItem,
  "slug" | "title" | "meetingDate" | "location" | "attendeeCount" |
  "plannedDurationMin" | "status" | "reviewStage" | "visibilityScope"
>;

type VereinsleitungMeetingsListProps = {
  meetings: MeetingRow[];
  groupLabel?: string;
  canManage?: boolean;
  locale?: string;
  timezone?: string;
};

function MeetingLinkFeedback() {
  const { pending } = useLinkStatus();
  return pending ? (
    <span role="status" className="pointer-events-none absolute inset-0 rounded-lg bg-[var(--surface-2)] ring-1 ring-inset ring-[var(--sce-primary)]">
      <span className="sr-only">Sitzung wird geladen</span>
      <span aria-hidden className="absolute inset-y-2 left-0 w-1 rounded-full bg-[var(--sce-primary)] motion-safe:animate-pulse" />
    </span>
  ) : null;
}

export default function VereinsleitungMeetingsList({
  meetings,
  groupLabel,
  canManage = false,
  locale = "de-CH",
  timezone = "Europe/Zurich",
}: VereinsleitungMeetingsListProps) {
  const Title = groupLabel ? "h4" : "h3";
  const fmtCfg: TenantFormatConfig = { locale, timezone };
  return (
    <ul aria-label={groupLabel} className="list-none space-y-2">
      {meetings.map((meeting) => {
        const detailHref = `/vereinsleitung/meetings/${meeting.slug}`;
        const editHref = `/vereinsleitung/meetings/${meeting.slug}/edit`;
        const dateLabel = formatDateShort(meeting.meetingDate, fmtCfg);
        const timeLabel = formatTime(meeting.meetingDate, fmtCfg);
        const meetingLabel = `${meeting.title} · ${dateLabel}, ${timeLabel} Uhr`;
        const presence = parseMeetingLocation(meeting.location);
        const durationLabel = formatPlannedDuration(meeting.plannedDurationMin);

        return (
          <li key={meeting.slug} className={meetings.length > 20 ? "[content-visibility:auto] [contain-intrinsic-block-size:auto_120px] sm:[contain-intrinsic-block-size:auto_70px]" : undefined}>
            <article
              className={`group relative min-w-0 [overflow-wrap:anywhere] ${SCE_CD_RECORD_ROW_CLASS}`}
              data-testid={`vereinsleitung-meeting-card-${meeting.slug}`}
            >
              <Link
                href={detailHref}
                className="absolute inset-0 z-0 rounded-lg active:bg-[var(--surface-2)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring,var(--blue))]"
                aria-label={`${meetingLabel} — Sitzung öffnen`}
                data-testid="vereinsleitung-meeting-card-link"
              >
                <MeetingLinkFeedback />
              </Link>

              <div className="pointer-events-none relative z-[1] flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 flex-1 pr-2">
                  <Title
                    className="[overflow-wrap:anywhere] text-base font-semibold text-[var(--foreground)] group-hover:text-[var(--sce-primary)]"
                    data-testid="vereinsleitung-meeting-card-title"
                  >
                    {meeting.title}
                  </Title>

                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-2)]">
                    <span
                      className="inline-flex items-center gap-1.5 tabular-nums font-medium text-[var(--foreground)]"
                      data-testid={`vereinsleitung-meeting-date-${meeting.slug}`}
                    >
                      {dateLabel}
                    </span>
                    <span
                      className="inline-flex items-center gap-1 tabular-nums"
                      data-testid={`vereinsleitung-meeting-time-${meeting.slug}`}
                    >
                      <Clock3 className="h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden />
                      {timeLabel} Uhr
                      {durationLabel ? ` · ${durationLabel}` : ""}
                    </span>

                    {meeting.attendeeCount ? (
                      <span className="inline-flex items-center gap-1.5">
                        <ProductDomainSceIcon name="people" size={16} />
                        {meeting.attendeeCount} Teilnehmer
                      </span>
                    ) : null}

                    {meeting.location ? (
                      <span className="inline-flex max-w-full items-center gap-1 text-[var(--muted)]">
                        <MeetingLocationGlyph presence={presence} />
                        <span className="min-w-0 [overflow-wrap:anywhere]">{formatMeetingPresenceLabel(presence)}</span>
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 sm:max-w-[46%] sm:justify-end">
                  <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
                    <Badge variant={STATUS_VARIANTS[meeting.status]} size="sm">
                      {STATUS_LABELS[meeting.status]}
                    </Badge>
                    <ReviewStageBadge stage={meeting.reviewStage} size="sm" />
                    <VisibilityScopeBadge scope={meeting.visibilityScope} />
                  </div>

                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    {canManage ? (
                      <Link
                        href={editHref}
                        title="Sitzung bearbeiten"
                        aria-label={`Bearbeiten · ${meetingLabel}`}
                        className="pointer-events-auto relative z-[2] inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-xl px-2 py-1 text-sm font-medium text-[var(--muted)] underline-offset-2 hover:text-[var(--foreground)] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring,var(--blue))]"
                        data-testid="vereinsleitung-meeting-card-edit"
                      >
                        <Edit className="h-4 w-4" aria-hidden />
                        <span className="sr-only">Bearbeiten</span>
                      </Link>
                    ) : null}
                    <span
                      className="inline-flex items-center gap-0.5 text-xs font-semibold text-[var(--sce-primary)]"
                      data-testid="vereinsleitung-meeting-card-open-label"
                      aria-hidden
                    >
                      <span className="sr-only">Öffnen</span>
                      <ChevronRight className="h-3.5 w-3.5" aria-hidden />
                    </span>
                  </div>
                </div>
              </div>
            </article>
          </li>
        );
      })}
    </ul>
  );
}

export type MeetingListItemShape = MeetingListItem;
