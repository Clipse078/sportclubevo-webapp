import {UploadCloud} from "lucide-react";
import {importAccess} from "@/lib/people/member-import-service";
import Link from "next/link";
import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";
import { resolveRequestAnyPermission } from "@/lib/permissions/resolve-request-any-permission";
import { getTenantClubCrestUrlCached } from "@/lib/server/request-cache";
import { buildClubIdentity } from "@/lib/sporting-activity-design/club-identity";
import { Plus } from "lucide-react";
import TeamsOverviewGrid from "@/components/admin/teams/TeamsOverviewGrid";
import { TeamSeasonPicker } from "@/components/admin/teams/TeamsOverviewGrid";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { notFound } from "next/navigation";
import { readTeamDirectoryAnalytics } from "@/lib/teams/team-directory-analytics-reader";
import { getAvailableTeamSeasons, getTeamsListData } from "@/lib/teams/queries";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { PageShell } from "@/components/ui/page";
import { ListPagePattern } from "@/components/ui/patterns";

type TeamsPageProps = {
  searchParams?: Promise<{
    season?: string;
  }>;
};

export default async function TeamsPage({ searchParams }: TeamsPageProps) {
  await requireAnyPermission([
    PERMISSIONS.TEAMS_VIEW,
    PERMISSIONS.TEAMS_MANAGE,
  ]);

  const tenant = await getActiveTenant();
  if (!tenant) {
    notFound();
  }

  const params = (await searchParams) ?? {};
  const availableSeasons = await getAvailableTeamSeasons();

  const fallbackSeason =
    availableSeasons.find((season) => season.isActive)?.key ??
    availableSeasons[0]?.key ??
    "";

  const selectedSeasonKey =
    params.season && availableSeasons.some((season) => season.key === params.season)
      ? params.season
      : fallbackSeason;

  const selectedSeason =
    availableSeasons.find((season) => season.key === selectedSeasonKey) ?? null;

  const [teams, logoUrl, access, canImport, analytics] = await Promise.all([
    getTeamsListData(tenant.id, selectedSeasonKey),
    getTenantClubCrestUrlCached(tenant.id),
    resolveRequestAnyPermission([PERMISSIONS.TEAMS_MANAGE], tenant.id),
    importAccess(),
    selectedSeason ? readTeamDirectoryAnalytics(tenant.id, selectedSeason.id) : null,
  ]);
  const canManage = access.kind === "granted";
  // The directory and analytics are read concurrently. A team-season change
  // between the two snapshots must not display conflicting seasonal counts.
  const activeTeams = new Map(teams.filter(team => team.isActive && team.activeSeason?.seasonKey === selectedSeasonKey &&
    team.activeSeason.status === "ACTIVE").map(team => [team.id, team]));
  const safeAnalytics = analytics?.ok && (analytics.teams.length !== activeTeams.size ||
    analytics.teams.some(team => {
      const row = activeTeams.get(team.teamId);
      return !row || row.websiteVisible !== team.website || row.infoboardVisible !== team.infoboard;
    }))
    ? { ok: false as const, reason: "integrity" as const } : analytics;

  return (
    <PageShell fullWidth>
      <ListPagePattern
        eyebrow="Verein"
        title="Teams"
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Teams" },
        ]}
        headerActions={canManage && <>
            {canImport && <Link href="/dashboard/mitglieder?import=1" className="inline-flex items-center gap-2 min-h-11 rounded-xl border border-[var(--border)] bg-white px-4 py-2 text-sm font-semibold"><UploadCloud size={16} aria-hidden/>Mitglieder importieren</Link>}
          <Link href="/dashboard/teams/register" className="fca-button-primary min-h-11">
            <Plus className="h-4 w-4" />
            Neues Team
            </Link></>
        }
        stats={teams.length === 0 && availableSeasons.length > 0 && (
          <TeamSeasonPicker seasons={availableSeasons} selected={selectedSeasonKey} />
        )}
        isEmpty={teams.length === 0}
        emptyIcon={<ProductDomainSceIcon name="people" size={48} />}
        emptyHeading="Keine Teams vorhanden"
        emptyDescription={
          selectedSeason?.name
            ? `Für die Saison „${selectedSeason.name}" sind noch keine Teams erfasst.`
            : "Noch keine Teams im System erfasst."
        }
        emptyAction={canManage &&
          <Link href="/dashboard/teams/register" className="fca-button-primary">
            Erstes Team registrieren
          </Link>
        }
      >
        <TeamsOverviewGrid
          key={selectedSeasonKey}
          seasons={availableSeasons.map(({key,name,isActive}) => ({key,name,isActive}))}
          selectedSeasonKey={selectedSeasonKey}
          teams={teams}
          club={buildClubIdentity({ id: tenant.id, displayName: tenant.name, logoUrl })}
          selectedSeasonName={selectedSeason?.name}
          analytics={safeAnalytics}
        />
      </ListPagePattern>
    </PageShell>
  );
}
