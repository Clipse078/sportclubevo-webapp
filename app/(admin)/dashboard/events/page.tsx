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
import { getEventSeasonCounts } from "@/lib/events/queries";
import { requireActiveTenantId } from "@/lib/tenants/active-tenant";
import { PlanningActivitiesPageFrame } from "@/components/admin/planning/PlanningActivitiesPageFrame";
import SeasonContextSelector from "@/components/admin/shared/SeasonContextSelector";

type SeasonOption = {
  id: string;
  key: string;
  name: string;
  isActive: boolean;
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
      "Liga- und Freundschaftsspiele der Teams.",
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
      "PlayMore, Hallenturniere und vereinsinterne Turniere.",
    icon: TournamentSceIcon,
    iconColor: "text-amber-800",
    iconBg: "border-amber-200 bg-amber-50",
    sources: ["ClubCorner / fvnws", "Manuell", "CSV / Excel"],
    createHref: "/dashboard/events/tournaments/new",
    badgeClass: "border-amber-200 bg-amber-50 text-amber-900" },
  {
    key: "TRAINING",
    label: "Trainings",
    description:
      "Einzeltrainings und Trainingsserien der Teams.",
    icon: TrainingSceIcon,
    iconColor: "text-emerald-800",
    iconBg: "border-emerald-200 bg-emerald-50",
    sources: ["Manuell", "CSV / Excel"],
    createHref: "/dashboard/events/trainings/new",
    badgeClass: "border-emerald-200 bg-emerald-50 text-emerald-900" },
  {
    key: "OTHER",
    label: "Weitere Events",
    description:
      "Generalversammlung, Lager, Feste und Sponsor-Apéros.",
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
  const [seasons, groups, { platform, tenant }] = await Promise.all([
    getAvailableTeamSeasons(),
    getEventSeasonCounts(tenantId),
    getRequestEffectivePermissions(user.effectiveUserId ?? user.id, tenantId),
  ]);
  const availableSeasons = seasons as SeasonOption[];
  const canCreate = platform.includes(PERMISSIONS.EVENTS_MANAGE) || tenant.includes(PERMISSIONS.EVENTS_MANAGE);
  const canImport = canCreate || platform.includes(PERMISSIONS.EVENTS_IMPORT) || tenant.includes(PERMISSIONS.EVENTS_IMPORT);

  const selectedSeason =
    availableSeasons.find((season) => season.key === params.season) ??
    availableSeasons.find((season) => season.isActive) ??
    availableSeasons[0];
  const submittedMessage = getSubmittedMessage(params.submitted, params.count);

  const typeCounts = new Map<string, number>();
  let total = 0;
  for (const group of groups) {
    if (!selectedSeason || group.seasonId !== selectedSeason.id) continue;
    typeCounts.set(group.type, group._count._all);
    total += group._count._all;
  }
  const holidays = typeCounts.get("VACATION_PERIOD") ?? 0;
  const summary = total === 1 ? "1 Event" : total + " Events";
  const holidayNote = holidays === 1 ? "1 Ferienzeitraum" : holidays + " Ferienzeiträume";

  return (
    <PlanningActivitiesPageFrame
      breadcrumbLeaf="Events"
      title="Events"
      description="Matches, Turniere, Trainings und Vereinsanlässe nach Saison."
      primaryAction={canImport ? (
        <Link href="/dashboard/events/import" className="fca-button-secondary min-h-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)]">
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
        description={holidays ? `${summary} · davon ${holidayNote}` : summary}
        seasons={availableSeasons}
        selectedSeasonKey={selectedSeason?.key}
        basePath="/dashboard/events"
      />

      {/* Event type sections */}
      <div className="grid min-w-0 gap-4 lg:grid-cols-2 [overflow-wrap:anywhere]">
        {EVENT_TYPES.map((eventType) => {
          const Icon = eventType.icon;
          const count = typeCounts.get(eventType.key) ?? 0;

          return (
            <div key={eventType.key} className="sce-detail-section">
              <div className="sce-detail-section-header flex-wrap gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border [[data-sce-theme=white]_&]:bg-linear-to-br from-white/75 to-transparent forced-colors:bg-none! ${eventType.iconBg}`}
                  >
                    <Icon aria-hidden="true" className={`h-4 w-4 ${eventType.iconColor}`} />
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
                    className="fca-button-primary min-h-11 w-full shrink-0 sm:w-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)]"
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

      <p className="text-sm text-[var(--text-2)] [overflow-wrap:anywhere]">
        Je nach Freigabe erscheinen Events auf der Website, auf Teamseiten, im Wochenplan oder auf dem Infoboard.
      </p>
    </PlanningActivitiesPageFrame>
  );
}
