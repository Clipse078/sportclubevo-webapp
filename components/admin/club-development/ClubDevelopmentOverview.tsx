import { PersonAvatar } from "@/components/shared/PersonAvatar";
import styles from "./Overview.module.css";
import Link from "next/link";
import { ArrowRight, CalendarDays, TrendingDown, TrendingUp } from "lucide-react";
import SceClubDevelopmentEmptyState from "./SceClubDevelopmentEmptyState";
import SceClubDevelopmentSectionShell from "./SceClubDevelopmentSectionShell";
import VereinsentwicklungUebersichtRecordSections from "./VereinsentwicklungUebersichtRecordSections";
import {
  SCE_CD_OVERVIEW_SECTION_STACK_CLASS,
  SCE_CD_SECTION_BODY_COMPACT_CLASS,
} from "./sce-club-development-surface-styles";
import { formatMeetingLocationDisplay } from "@/lib/meetings/meeting-presence-location";
import type { VereinsentwicklungLeadershipDashboard } from "@/lib/club-development/vereinsentwicklung-leadership-dashboard";
import type { VereinsentwicklungOverviewPreview } from "@/lib/club-development/vereinsentwicklung-overview-preview";
import { CD_LEADERSHIP_DASHBOARD_COPY } from "@/lib/club-development/product-copy";

type ClubDevelopmentOverviewProps = {
  dashboard: VereinsentwicklungLeadershipDashboard;
  overviewPreview?: VereinsentwicklungOverviewPreview;
  orgEinheitQuery?: Record<string, string>;
  canSeeMeetings: boolean;
};

function formatSwissDate(date: Date) {
  return new Intl.DateTimeFormat("de-CH", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(date));
}

function formatSwissDateTime(date: Date) {
  return new Intl.DateTimeFormat("de-CH", {
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Zurich",
  }).format(new Date(date));
}

function ScopeBadge({ label }: { label: string }) {
  return (
    <span className="inline-flex rounded-md border border-[var(--border)] px-2 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wide text-[var(--text-2)]">
      {label}
    </span>
  );
}

function StatBlock({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className={styles.stat}>
      <p className="text-xs font-medium text-[var(--text-2)]">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-[var(--foreground)]">{value}</p>
      {hint ? <p className="mt-0.5 text-xs text-[var(--text-2)]">{hint}</p> : null}
    </div>
  );
}

export default function ClubDevelopmentOverview({
  dashboard,
  overviewPreview,
  orgEinheitQuery = {},
  canSeeMeetings,
}: ClubDevelopmentOverviewProps) {
  const { membership, actionRows, nextMeeting, meetingsListHref } = dashboard;

  const trendIcon =
    membership.trendKind === "up" ? (
      <TrendingUp className="h-4 w-4 text-emerald-600" aria-hidden />
    ) : membership.trendKind === "down" ? (
      <TrendingDown className="h-4 w-4 text-amber-700" aria-hidden />
    ) : null;

  return (
    <div className={styles.overview+" "+SCE_CD_OVERVIEW_SECTION_STACK_CLASS} data-testid="vereinsentwicklung-leadership-dashboard">
      {overviewPreview && actionRows.length === 0 && <VereinsentwicklungUebersichtRecordSections preview={overviewPreview} orgEinheitQuery={orgEinheitQuery} />}

      <SceClubDevelopmentSectionShell
        headerAside={actionRows.length ? <span className={styles.count}>{actionRows.length}</span> : undefined}
        title="Handlungsbedarf"
        testId="vereinsentwicklung-section-handlungsbedarf"
        bodyClassName={SCE_CD_SECTION_BODY_COMPACT_CLASS}
      >
        {actionRows.length === 0 ? (
          <SceClubDevelopmentEmptyState message="Keine offenen Punkte, die Ihre Aufmerksamkeit brauchen." />
        ) : (
          <ul className="divide-y divide-[var(--border)]/55">
            {actionRows.map((row) => (
              <li key={row.id}>
                <Link
                  href={row.href}
                  className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 rounded-xl px-2 py-3 transition focus-visible:outline-2 hover:bg-[color-mix(in_srgb,var(--surface-2)_55%,transparent)]"
                >
                  {row.kind === "registration" && row.title !== "Anmeldung" && <PersonAvatar name={row.title} />}
                  <div className="min-w-0 flex-[1_1_14rem]">
                    <p className="text-sm font-semibold text-[var(--foreground)] [overflow-wrap:anywhere]">
                      {row.title}
                    </p>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-[var(--text-2)]">{row.kind==="task_overdue"&&<CalendarDays size={14} aria-hidden/>}{row.meta}</p>
                  </div>
                  {row.owner?.name && (
                    <span className="inline-flex min-w-0 max-w-full items-center gap-2 text-xs">
                      <PersonAvatar name={row.owner.name} imageUrl={row.owner.imageUrl} size={24} />
                      <span className="truncate">{row.owner.name}</span>
                    </span>
                  )}
                  <ScopeBadge label={row.scope === "me" ? "Meine Aufgaben" : "Vereinsweit"} />
                  <ArrowRight className="h-4 w-4 shrink-0 text-[var(--text-2)]" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </SceClubDevelopmentSectionShell>

      {overviewPreview && actionRows.length > 0 && <VereinsentwicklungUebersichtRecordSections preview={overviewPreview} orgEinheitQuery={orgEinheitQuery} />}

      <div className={styles.context}>
      {canSeeMeetings ? (
        <SceClubDevelopmentSectionShell
          title="Nächste Sitzung"
          href={meetingsListHref}
          linkLabel="Alle Sitzungen"
          testId="vereinsentwicklung-section-meetings"
          bodyClassName={SCE_CD_SECTION_BODY_COMPACT_CLASS}
        >
          {!nextMeeting ? (
            <SceClubDevelopmentEmptyState message="Keine geplanten Sitzungen in Sicht." />
          ) : (
            <Link
              href={nextMeeting.href}
              className={styles.meeting}
            >
              <span aria-hidden className={styles.date}>
                {new Intl.DateTimeFormat("de-CH",{day:"2-digit",month:"short",timeZone:"Europe/Zurich"}).format(new Date(nextMeeting.meeting.meetingDate))}
              </span>
              <p className="text-base font-semibold text-[var(--foreground)]">{nextMeeting.meeting.title}</p>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-2)]">
                <CalendarDays className="h-3.5 w-3.5 shrink-0" aria-hidden />
                <span>{formatSwissDateTime(new Date(nextMeeting.meeting.meetingDate))}</span>
                {nextMeeting.meeting.location ? (
                  <span>· {formatMeetingLocationDisplay(nextMeeting.meeting.location)}</span>
                ) : null}
              </p>
            </Link>
          )}
        </SceClubDevelopmentSectionShell>
      ) : null}

      <SceClubDevelopmentSectionShell
        title="Verein in Zahlen"
        headerAside={<ScopeBadge label={membership.scopeLabel} />}
        testId="vereinsentwicklung-section-membership"
        bodyClassName={SCE_CD_SECTION_BODY_COMPACT_CLASS}
      >
        {!membership.accessible ? (
          <SceClubDevelopmentEmptyState message="Keine Berechtigung für Mitgliederzahlen." />
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-[var(--text-2)]">
              Zahlen gelten für den gewählten Bereich ({membership.scopeLabel}). Die Personen-Übersicht
              übernimmt keinen automatischen Org-Einheit- oder Zeitraumfilter.
            </p>
            <div className={styles.stats}>
              <StatBlock
                label="Mitgliederbestand"
                value={String(membership.headcount ?? "—")}
                hint={
                  membership.standDateIso
                    ? `Stand ${formatSwissDate(new Date(membership.standDateIso))}`
                    : undefined
                }
              />
              <StatBlock
                label="Eintritte"
                value={membership.entriesCurrent === null ? "—" : String(membership.entriesCurrent)}
                hint={membership.currentPeriodLabel}
              />
              <StatBlock
                label="Austritte"
                value={membership.exitsCurrent === null ? "—" : String(membership.exitsCurrent)}
                hint={membership.currentPeriodLabel}
              />
            </div>
            {membership.trendKind === "unavailable" ? (
              <p className="text-xs text-[var(--text-2)]">Keine Verlaufsdaten</p>
            ) : membership.trendLabel ? (
              <p className="inline-flex items-center gap-1.5 text-xs text-[var(--text-2)]">
                {trendIcon}
                <span>{membership.trendLabel}</span>
              </p>
            ) : null}
            <Link
              href={membership.drillDownHref}
              className="flex min-h-11 w-fit items-center gap-1 text-sm font-medium text-[var(--sce-primary)] hover:underline"
              data-testid="vereinsentwicklung-membership-open-persons"
            >
              {CD_LEADERSHIP_DASHBOARD_COPY.openPersonsAction}
              <ArrowRight className="h-3 w-3" aria-hidden />
            </Link>
          </div>
        )}
      </SceClubDevelopmentSectionShell>
      </div>
    </div>
  );
}