import type { ReactNode } from "react";
import type {
  TeamCockpitMatch,
  TeamCockpitResult,
  TeamCockpitStandings,
} from "@/lib/teams/team-cockpit-sporting-data";
import type { TeamTrainingScheduleEntry } from "@/lib/teams/team-training-schedule";
import type { TenantFormatConfig } from "@/lib/tenant-runtime/formatters";
import TeamSportingSnapshot from "./TeamSportingSnapshot";
import TeamTrainingSummary from "./TeamTrainingSummary";
import TeamCompositionSummary from "./TeamCompositionSummary";
import TeamOverviewSettingsSection from "./TeamOverviewSettingsSection";
import TeamPhotoSection from "./TeamPhotoSection";

type OrgUnitOption = {
  id: string;
  name: string;
  key: string;
  type: string;
};

type CompetitionOption = {
  id: string;
  officialName: string;
  shortName: string | null;
};

type Team = {
  id: string;
  name: string;
  shortName: string | null;
  alternativeName: string | null;
  infoboardDisplayName: string | null;
  infoboardTrainingDisplayName: string | null;
  infoboardMatchDisplayName: string | null;
  infoboardTournamentDisplayName: string | null;
  photoUrl?: string | null;
  slug: string;
  category: string;
  genderGroup: string | null;
  ageGroup: string | null;
  sortOrder: number;
  isActive: boolean;
  websiteVisible: boolean;
  infoboardVisible: boolean;
  orgUnitId: string | null;
  providerMapping?: {
    provider: string;
    teamName: string | null;
    isActive: boolean;
    lastSyncedAt: string;
  } | null;
  competition?: {
    id: string | null;
    name: string | null;
    shortName: string | null;
  } | null;
  currentTeamSeasonId?: string | null;
  currentParticipationType?: string | null;
  currentSeasonOrgUnit?: OrgUnitOption | null;
  currentSeasonPublication?: {
    seasonName: string;
    showNextMatch: boolean;
    showNextTournament: boolean;
    standingsEnabled?: boolean;
    tournamentOnly?: boolean;
    squadWebsiteVisible: boolean;
    trainerTeamWebsiteVisible: boolean;
    trainingWebsiteVisible: boolean;
  } | null;
};

type Props = {
  team: Team;
  nextMatch: TeamCockpitMatch | null;
  latestResult: TeamCockpitResult | null;
  standings: TeamCockpitStandings | null;
  showStandings?: boolean;
  showMatches?: boolean;
  sportCategory?: string | null;
  hasLeagueProvider?: boolean;
  trainingSchedule: TeamTrainingScheduleEntry[];
  composition?: Pick<React.ComponentProps<typeof TeamCompositionSummary>, 'players' | 'coaches' | 'seasonLabel' | 'showAttendance'>;
  playerCount: number;
  trainerCount: number;
  formatConfig: TenantFormatConfig;
  canManage: boolean;
  canManagePhoto: boolean;
  availableOrgUnits: OrgUnitOption[];
  availableCompetitions: CompetitionOption[];
  relatedTasksPanel?: ReactNode;
};

/**
 * TEAM-COCKPIT-PREMIUM-01E: concise Team Cockpit Übersicht content.
 * Shared identity, season, competition, and navigation live in layout.tsx.
 */
export default function TeamCockpitOverviewContent({
  team,
  nextMatch,
  latestResult,
  standings,
  showStandings,
  showMatches = true,
  sportCategory,
  hasLeagueProvider,
  trainingSchedule,
  composition,
  playerCount,
  trainerCount,
  formatConfig,
  canManage,
  canManagePhoto,
  availableOrgUnits,
  availableCompetitions,
  relatedTasksPanel,
}: Props) {
  return (
    <div className="space-y-4" data-testid="team-cockpit-overview-content">
      <div className="grid gap-4 lg:grid-cols-2">
        <TeamTrainingSummary entries={trainingSchedule} />
        <TeamCompositionSummary
          teamId={team.id}
          {...composition}
          playerCount={playerCount}
          trainerCount={trainerCount}
        />
      </div>

      {showMatches && (
        <TeamSportingSnapshot
          teamId={team.id}
          nextMatch={nextMatch}
          latestResult={latestResult}
          standings={standings}
          showStandings={showStandings}
          formatConfig={formatConfig}
        />
      )}

      {relatedTasksPanel}

      {(canManage || canManagePhoto || team.photoUrl) && (
        <details className="rounded-2xl border border-[var(--border)] bg-white">
          <summary className="cursor-pointer px-5 py-4 text-sm font-semibold marker:text-[var(--sce-primary)]">
            {canManage || canManagePhoto ? "Team verwalten" : "Teamfoto"}
          </summary>
          <div className="border-t border-[var(--border)] p-4 sm:p-5">
            {(canManagePhoto || team.photoUrl) && (
              <TeamPhotoSection
                teamId={team.id}
                teamDisplayName={team.shortName ?? team.name}
                initialPhotoUrl={team.photoUrl ?? null}
                canManagePhoto={canManagePhoto}
              />
            )}

            <TeamOverviewSettingsSection
              initialTeam={team}
              canManage={canManage}
              sportCategory={sportCategory}
              hasLeagueProvider={hasLeagueProvider}
              availableOrgUnits={availableOrgUnits}
              availableCompetitions={availableCompetitions}
            />
          </div>
        </details>
      )}
    </div>
  );
}
