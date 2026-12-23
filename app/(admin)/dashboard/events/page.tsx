import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import Link from "next/link";
import {
  CalendarDays,
  Plus,
  Upload,
  Volleyball } from "lucide-react";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { TournamentSceIcon, TrainingSceIcon } from "@/components/icons/domain-sce-icon-components";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { getAvailableTeamSeasons } from "@/lib/teams/queries";
import { getEventsListData } from "@/lib/events/queries";
import { requireActiveTenantId } from "@/lib/tenants/active-tenant";
import { PlanningActivitiesPageFrame } from "@/components/admin/planning/PlanningActivitiesPageFrame";
import SeasonContextSelector from "@/components/admin/shared/SeasonContextSelector";

type SeasonOption = {
  key: string;
  name: string;
  isActive: boolean;
};

type EventItem = {
  type: string;
  season: { key: string };
};

type EventsPageProps = {
  searchParams?: Promise<{
    season?: string;
    submitted?: string;
    count?: string;
  }>;
};

function getSubmittedMessage(submitted?: string, count?: string) {
  if (submitted !== "1") {
    return null;
  }

  const parsedCount = Number(count ?? "1");
  const safeCount =
    Number.isFinite(parsedCount) && parsedCount > 0 ? parsedCount : 1;

  if (safeCount === 1) {
    return "Event wurde zur Prüfung eingereicht.";
  }

  return String(safeCount) + " Trainings wurden zur Prüfung eingereicht.";
}

const EVENT_TYPES = [
  {
    key: "MATCH",
    label: "Matches",
    description:
      "Ligaspiele, Freundschaftsspiele und weitere Matchformate pro Team. Speist Homepage, Spielplan, Wochenplan, Teamseiten und Infoboard.",
    icon: Volleyball,
    iconColor: "text-blue-600",
    iconBg: "border-blue-200 bg-blue-50",
    sources: ["ClubCorner / fvnws", "Manuell", "CSV / Excel"],
    createHref: "/dashboard/events/matches/new",
    badgeClass: "border-blue-200 bg-blue-50 text-blue-700" },
  {
    key: "TOURNAMENT",
    label: "Turniere",
    description:
      "Turnierdaten pro Team — PlayMore, Hallenturniere und interne Turniere. Wird auf Website, Wochenplan und Infoboard ausgespielt.",
    icon: TournamentSceIcon,
    iconColor: "text-amber-600",
    iconBg: "border-amber-200 bg-amber-50",
    sources: ["ClubCorner / fvnws", "Manuell", "CSV / Excel"],
    createHref: "/dashboard/events/tournaments/new",
    badgeClass: "border-amber-200 bg-amber-50 text-amber-700" },
  {
    key: "TRAINING",
    label: "Trainings",
    description:
      "Trainingssessions werden zentral verwaltet und speisen Trainingsplan, Wochenplan, Teamseiten und Infoboard.",
    icon: TrainingSceIcon,
    iconColor: "text-emerald-600",
    iconBg: "border-emerald-200 bg-emerald-50",
    sources: ["Manuell", "CSV / Excel"],
    createHref: "/dashboard/events/trainings/new",
    badgeClass: "border-emerald-200 bg-emerald-50 text-emerald-700" },
  {
    key: "OTHER",
    label: "Weitere Events",
    description:
      "Vereinsanlässe wie Generalversammlung, Lager, Party oder Sponsor-Apéro. Primär auf der Website Events-Seite ausgespielt.",
    icon: CalendarDays,
    iconColor: "text-violet-600",
    iconBg: "border-violet-200 bg-violet-50",
    sources: ["Manuell", "CSV / Excel"],
    createHref: "/dashboard/events/other/new",
    badgeClass: "border-violet-200 bg-violet-50 text-violet-700" },
] as const;

export default async function EventsPage({ searchParams }: EventsPageProps) {
  const { user } = await requireAnyPermission([
    PERMISSIONS.EVENTS_VIEW,
    PERMISSIONS.EVENTS_MANAGE,
  ]);

  const params = (await searchParams) ?? {};
  const tenantId = await requireActiveTenantId();
  const [seasons, events, { platform, tenant }] = await Promise.all([
    getAvailableTeamSeasons(),
    getEventsListData(tenantId),
    getRequestEffectivePermissions(user.effectiveUserId ?? user.id, tenantId),
  ]);
  const availableSeasons = seasons as SeasonOption[];
  const allEvents = events as EventItem[];
  const canCreate = platform.includes(PERMISSIONS.EVENTS_MANAGE) || tenant.includes(PERMISSIONS.EVENTS_MANAGE);
  const canImport = canCreate || platform.includes(PERMISSIONS.EVENTS_IMPORT) || tenant.includes(PERMISSIONS.EVENTS_IMPORT);

  const fallbackSeason =
    availableSeasons.find((s) => s.isActive)?.key ??
    availableSeasons[0]?.key ??
    "";

  const selectedSeasonKey =
    params.season &&
    availableSeasons.some((s) => s.key === params.season)
      ? params.season
      : fallbackSeason;

  const submittedMessage = getSubmittedMessage(params.submitted, params.count);

  // Event counts for the selected season
  const seasonEvents = allEvents.filter(
    (e) => e.season?.key === selectedSeasonKey,
  );
  const matchCount = seasonEvents.filter((e) => e.type === "MATCH").length;
  const tournamentCount = seasonEvents.filter(
    (e) => e.type === "TOURNAMENT",
  ).length;
  const trainingCount = seasonEvents.filter(
    (e) => e.type === "TRAINING",
  ).length;
  const otherCount = seasonEvents.filter((e) => e.type === "OTHER").length;

  const typeCounts: Record<string, number> = {
    MATCH: matchCount,
    TOURNAMENT: tournamentCount,
    TRAINING: trainingCount,
    OTHER: otherCount };

  return (
    <PlanningActivitiesPageFrame
      breadcrumbLeaf="Events"
      title="Events"
      description="Saisongeführte Eventverwaltung für Matches, Turniere, Trainings und weitere Vereinsanlässe."
      primaryAction={canImport ? (
        <Link href="/dashboard/events/import" className="fca-button-secondary min-h-11">
          <Upload className="h-4 w-4" />
          Import
        </Link>
      ) : null}
      contentClassName="space-y-6"
    >
      {/* Feedback */}
      {submittedMessage ? (
        <div role="status" className="fca-status-box fca-status-box-success">
          {submittedMessage}
        </div>
      ) : null}

      <SeasonContextSelector
        title="Saison"
        description={`${seasonEvents.length} Events insgesamt · ${tournamentCount + otherCount} davon Turniere und weitere Anlässe`}
        seasons={availableSeasons}
        selectedSeasonKey={selectedSeasonKey}
        basePath="/dashboard/events"
      />

      {/* Event type sections */}
      <div className="grid min-w-0 gap-4 lg:grid-cols-2 [overflow-wrap:anywhere]">
        {EVENT_TYPES.map((eventType) => {
          const Icon = eventType.icon;
          const count = typeCounts[eventType.key] ?? 0;

          return (
            <div key={eventType.key} className="sce-detail-section">
              <div className="sce-detail-section-header flex-wrap gap-3 bg-linear-to-r from-[var(--surface-2)] to-transparent">
                <div className="flex min-w-0 items-center gap-3">
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${eventType.iconBg}`}
                  >
                    <Icon className={`h-4 w-4 ${eventType.iconColor}`} />
                  </div>

                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <h2 className="text-sm font-semibold text-[var(--foreground)]">
                      {eventType.label}
                    </h2>
                    <span className="sce-count-badge">{count}</span>
                  </div>
                </div>

                {canCreate ? (
                  <Link
                    href={eventType.createHref}
                    aria-label={`Erstellen · ${eventType.label}`}
                    className="fca-button-primary min-h-11 w-full shrink-0 sm:w-auto"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Erstellen
                  </Link>
                ) : null}
              </div>

              <div className="sce-detail-section-body">
                <p className="text-sm text-[var(--text-2)]">
                  {eventType.description}
                </p>

                <div className="mt-4">
                  <p className="sce-data-label mb-2">Datenquellen</p>
                  <div className="flex flex-wrap gap-2">
                    {eventType.sources.map((source) => (
                      <span
                        key={source}
                        className={`inline-flex min-h-6 items-center rounded-full border px-2 py-0.5 text-xs font-semibold ${eventType.badgeClass}`}
                      >
                        {source}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Quick actions footer */}
      <div className="sce-detail-section">
        <div className="sce-detail-section-header flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-white">
              <Upload className="h-4 w-4 text-[var(--blue)]" />
            </div>
            <span className="text-sm font-semibold text-[var(--foreground)]">
              Import & Ausspielung
            </span>
          </div>
        </div>

        <div className="sce-detail-section-body">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 space-y-1.5 [overflow-wrap:anywhere]">
              <p className="text-sm text-[var(--text-2)]">
                Events können via CSV/Excel oder ClubCorner importiert werden.
                Nach Freigabe werden sie auf Website, Infoboard und Wochenplan
                ausgespielt.
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                {["Website", "Infoboard", "Wochenplan", "Teamseiten"].map(
                  (target) => (
                    <span
                      key={target}
                      className="inline-flex min-h-6 items-center rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-2 text-xs font-semibold text-[var(--muted)]"
                    >
                      {target}
                    </span>
                  ),
                )}
              </div>
            </div>

            {canImport ? (
              <Link
                href="/dashboard/events/import"
                className="fca-button-secondary min-h-11 shrink-0"
              >
                <Upload className="h-3.5 w-3.5" />
                Zum Import
              </Link>
            ) : null}
          </div>
        </div>
      </div>
    </PlanningActivitiesPageFrame>
  );
}
