import { redirect } from "next/navigation";
import TeamResultsView from "@/components/admin/teams/results/TeamResultsView";
import { requireTeamCockpitAccess } from "@/lib/teams/team-cockpit-layout";
import {
  getTeamCockpitSportingData,
  TEAM_COCKPIT_RESULTS_DETAIL_LIMIT,
} from "@/lib/teams/team-cockpit-sporting-data";
import { getTenantClubCrestUrlCached } from "@/lib/server/request-cache";
import { getSpieldetailsDesignatedTeamIdForTenant } from "@/lib/integrations/sfv/tenant-config-service";

type Props = {
  params: Promise<{ teamId: string }>;
};

export default async function TeamResultatePage({ params }: Props) {
  const { teamId } = await params;
  const { tenantId, team, tenant } = await requireTeamCockpitAccess(teamId);

  const activeSeason =
    team.teamSeasons.find((entry) => entry.id === team.currentTeamSeasonId) ?? null;
  if (activeSeason?.tournamentOnly) {
    redirect(`/dashboard/teams/${encodeURIComponent(team.id)}/programm`);
  }

  const [tenantClubCrestUrl, spieldetailsTeamId] = await Promise.all([
    getTenantClubCrestUrlCached(tenantId),
    getSpieldetailsDesignatedTeamIdForTenant(tenantId),
  ]);

  const sportingData =
    team.currentTeamSeasonId && activeSeason
      ? await getTeamCockpitSportingData({
          tenantId,
          tenantClubName: tenant.name,
          tenantLogoUrl: tenantClubCrestUrl,
          teamId: team.id,
          teamSeasonId: team.currentTeamSeasonId,
          seasonKey: activeSeason.season.key,
          teamDisplayName: team.displayName ?? team.name,
          teamShortName: team.shortName,
          canonicalCompetition: team.competition
            ? {
                name: team.competition.name ?? "",
                shortName: team.competition.shortName,
              }
            : null,
          sfvMapping: team.currentSeasonSfvMapping,
          limits: {
            nextMatches: 0,
            results: TEAM_COCKPIT_RESULTS_DETAIL_LIMIT,
          },
          includeStandings: false,
        })
      : null;

  return (
    <TeamResultsView
      results={sportingData?.results ?? []}
      seasonName={activeSeason?.season.name ?? null}
      formatConfig={{
        locale: tenant?.locale,
        timezone: tenant?.timezone,
      }}
      spieldetailsTeamId={spieldetailsTeamId}
      cockpitTeamId={team.id}
    />
  );
}
