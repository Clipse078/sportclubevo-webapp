import TeamTrainerRosterSection from "@/components/admin/teams/TeamTrainerRosterSection";
import { listTrainerAssignmentOnlySuggestions } from "@/lib/teams/roster-onboarding-queries";
import type { TeamRosterSeasonEntry } from "./TeamRosterSeasonSection";

type Props = {
  tenantId: string;
  teamId: string;
  canManage: boolean;
  canManagePeople: boolean;
  currentSeason: TeamRosterSeasonEntry;
};

// Keep the original tenant-scoped suggestions gate and exact roster projection.
export default async function TeamCurrentTrainerWorkspace({ tenantId, teamId, canManage, canManagePeople, currentSeason }: Props) {
  const assignmentOnlySuggestions = canManage ? await listTrainerAssignmentOnlySuggestions({
    tenantId, teamId, teamSeasonId: currentSeason.id,
  }) : [];
  return (
    <TeamTrainerRosterSection
      teamId={teamId}
      canManage={canManage}
      canManagePeople={canManagePeople}
      teamSeason={{
        id: currentSeason.id,
        displayName: currentSeason.displayName,
        status: currentSeason.status,
        trainerTeamWebsiteVisible: currentSeason.trainerTeamWebsiteVisible ?? true,
        season: currentSeason.season,
        trainerTeamMembers: currentSeason.trainerTeamMembers ?? [],
      }}
      assignmentOnlySuggestions={assignmentOnlySuggestions}
    />
  );
}
