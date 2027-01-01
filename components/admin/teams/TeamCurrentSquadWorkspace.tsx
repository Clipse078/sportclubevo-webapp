import TeamSquadManagementCard from "@/components/admin/teams/TeamSquadManagementCard";
import TeamInboundPlayerReleaseSection from "@/components/admin/teams/TeamInboundPlayerReleaseSection";
import TeamPlayerReleaseSection from "@/components/admin/teams/TeamPlayerReleaseSection";
import type { TeamRosterSeasonEntry } from "./TeamRosterSeasonSection";

type Props = {
  teamId: string;
  teamAgeGroup: string | null;
  canManage: boolean;
  canManagePeople: boolean;
  currentSeason: TeamRosterSeasonEntry;
  targets?: { id: string; label: string; sameSeason: boolean }[];
  highlightInboundPlayerReleases: boolean;
};

// The current squad is a separate server workspace. It does not import
// trainer management and its already-authorized data remains unchanged.
export default function TeamCurrentSquadWorkspace({
  teamId, teamAgeGroup, canManage, canManagePeople, currentSeason, targets, highlightInboundPlayerReleases,
}: Props) {
  return (
    <div className="space-y-6">
      <TeamSquadManagementCard
        teamId={teamId}
        canManage={canManage}
        canManagePeople={canManagePeople}
        targets={targets}
        sectionId="spielerkader"
        teamSeason={{
          id: currentSeason.id,
          displayName: currentSeason.displayName,
          shortName: currentSeason.shortName,
          status: currentSeason.status,
          squadWebsiteVisible: currentSeason.squadWebsiteVisible ?? true,
          season: currentSeason.season,
          teamAgeGroup,
          playerSquadMembers: currentSeason.playerSquadMembers ?? [],
        }}
      />
      <TeamInboundPlayerReleaseSection
        teamId={teamId}
        teamSeasonId={currentSeason.id}
        highlightFromDeepLink={highlightInboundPlayerReleases}
      />

      <TeamPlayerReleaseSection teamId={teamId} teamSeasonId={currentSeason.id} />
    </div>
  );
}
