import { effectiveSportOffer } from "@/lib/tenant-runtime/sport-offer-profile";
import TeamStandingsView from "@/components/admin/teams/standings/TeamStandingsView";
import { requireTeamCockpitAccess } from "@/lib/teams/team-cockpit-layout";
import { getTeamCockpitSportingData } from "@/lib/teams/team-cockpit-sporting-data";
import { getTenantClubCrestUrlCached } from "@/lib/server/request-cache";

type Props = {
  params: Promise<{ teamId: string }>;
};

export default async function TeamRanglistePage({ params }: Props) {
  const { teamId } = await params;
  const { tenantId, team, tenant } = await requireTeamCockpitAccess(teamId);

  const activeSeason =
    team.teamSeasons.find((entry) => entry.id === team.currentTeamSeasonId) ?? null;
  const hasProviderMapping = team.currentSeasonSfvMapping != null;
  if (!effectiveSportOffer({ hasSeason: activeSeason != null, tournamentOnly: activeSeason?.tournamentOnly, standingsEnabled: activeSeason?.standingsEnabled, hasLeagueProvider: hasProviderMapping }).showStandings) {
    return <TeamStandingsView standings={null} hasProviderMapping={false} />;
  }

  const tenantClubCrestUrl = await getTenantClubCrestUrlCached(tenantId);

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
            results: 0,
          },
        })
      : null;

  return (
    <TeamStandingsView
      standings={sportingData?.standings ?? null}
      hasProviderMapping={hasProviderMapping}
    />
  );
}
