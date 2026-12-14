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
import { ChevronRight, Clock3, Edit, MapPin } from "lucide-react";
import ReviewStageBadge from "@/components/admin/shared/ReviewStageBadge";
import VisibilityScopeBadge from "@/components/admin/shared/VisibilityScopeBadge";
import { Badge } from "@/components/ui/Badge";
import { SCE_CD_RECORD_ROW_CLASS } from "@/components/admin/club-development/sce-club-development-surface-styles";
import type { MeetingListItem } from "@/lib/meetings/queries";
import { formatMeetingLocationDisplay } from "@/lib/meetings/meeting-presence-location";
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
  canManage = false,
  locale = "de-CH",
  timezone = "Europe/Zurich",
}: VereinsleitungMeetingsListProps) {
  const fmtCfg: TenantFormatConfig = { locale, timezone };
  return (
    <ul className="list-none space-y-2">
      {meetings.map((meeting) => {
        const detailHref = `/vereinsleitung/meetings/${meeting.slug}`;
        const editHref = `/vereinsleitung/meetings/${meeting.slug}/edit`;
        const durationLabel = formatPlannedDuration(meeting.plannedDurationMin);

        return (
          <li key={meeting.slug} className={meetings.length > 20 ? "[content-visibility:auto] [contain-intrinsic-block-size:auto_120px] sm:[contain-intrinsic-block-size:auto_70px]" : undefined}>
            <article
              className={`group relative ${SCE_CD_RECORD_ROW_CLASS}`}
              data-testid={`vereinsleitung-meeting-card-${meeting.slug}`}
            >
              <Link
                href={detailHref}
                className="sce-mtg-link"
                aria-label={`${meeting.title} — Sitzung öffnen`}
                data-testid="vereinsleitung-meeting-card-link"
              >
                <MeetingLinkFeedback />
              </Link>

              <div className="sce-mtg-body">
                <div className="min-w-0 flex-1 pr-2">
                  <h3
                    className="sce-mtg-title"
                    data-testid="vereinsleitung-meeting-card-title"
                  >
                    {meeting.title}
                  </h3>

                  <div className="sce-mtg-metadata">
                    <span
                      className="sce-mtg-date"
                      data-testid={`vereinsleitung-meeting-date-${meeting.slug}`}
                    >
                      {formatDateShort(meeting.meetingDate, fmtCfg)}
                    </span>
                    <span
                      className="inline-flex items-center gap-1 tabular-nums"
                      data-testid={`vereinsleitung-meeting-time-${meeting.slug}`}
                    >
                      <Clock3 className="h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden />
                      {formatTime(meeting.meetingDate, fmtCfg)} Uhr
                      {durationLabel ? ` · ${durationLabel}` : ""}
                    </span>

                    {meeting.attendeeCount ? (
                      <span className="inline-flex items-center gap-1.5">
                        <ProductDomainSceIcon name="people" size={16} />
                        {meeting.attendeeCount} Teilnehmer
                      </span>
                    ) : null}

                    {meeting.location ? (
                      <span className="sce-mtg-location">
                        <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden />
                        <span className="truncate">{formatMeetingLocationDisplay(meeting.location)}</span>
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="sce-mtg-state">
                  <div className="sce-mtg-badges">
                    <Badge variant={STATUS_VARIANTS[meeting.status]} size="sm">
                      {STATUS_LABELS[meeting.status]}
                    </Badge>
                    <ReviewStageBadge stage={meeting.reviewStage} size="sm" />
                    <VisibilityScopeBadge scope={meeting.visibilityScope} />
                  </div>

                  <div className="flex items-center gap-2">
                    {canManage ? (
                      <Link
                        href={editHref}
                        className="pointer-events-auto relative z-[2] inline-flex items-center gap-1 rounded-md px-1 py-0.5 text-[11px] font-medium text-[var(--muted)] underline-offset-2 hover:text-[var(--foreground)] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring,var(--blue))]"
                        data-testid="vereinsleitung-meeting-card-edit"
                      >
                        <Edit className="h-3.5 w-3.5" aria-hidden />
                        Bearbeiten
                      </Link>
                    ) : null}
                    <span
                      className="sce-mtg-open"
                      data-testid="vereinsleitung-meeting-card-open-label"
                      aria-hidden
                    >
                      Öffnen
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