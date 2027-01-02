import { TeamHistoricalSeasonRosters } from "@/components/admin/teams/TeamHistoricalSeasonRosters";
import type { TeamRosterSeasonEntry } from "@/components/admin/teams/TeamRosterSeasonSection";

type RosterMode = "all" | "squad" | "trainer";

type Props = {
  tenantId: string;
  teamId: string;
  teamAgeGroup: string | null;
  canManage: boolean;
  canManagePeople: boolean;
  teamSeasons: TeamRosterSeasonEntry[];
  currentTeamSeasonId: string | null;
  mode?: RosterMode;
  targets?: { id: string; label: string; sameSeason: boolean }[];
  highlightInboundPlayerReleases?: boolean;
};

function sortTeamSeasonsDesc(entries: TeamRosterSeasonEntry[]) {
  return [...entries].sort((a, b) => {
    const aTime = new Date(a.season.startDate).getTime();
    const bTime = new Date(b.season.startDate).getTime();
    return bTime - aTime;
  });
}

export default async function TeamRosterOverviewCard({
  tenantId,
  teamId,
  teamAgeGroup,
  canManage,
  canManagePeople,
  teamSeasons,
  currentTeamSeasonId,
  mode = "all",
  targets,
  highlightInboundPlayerReleases = false,
}: Props) {
  const showSquad = mode === "all" || mode === "squad";
  const showTrainer = mode === "all" || mode === "trainer";
  const sortedSeasons = sortTeamSeasonsDesc(teamSeasons);
  const currentSeason = currentTeamSeasonId
    ? (sortedSeasons.find((entry) => entry.id === currentTeamSeasonId) ?? null)
    : null;
  const historicalSeasons = currentSeason
    ? sortedSeasons.filter((entry) => entry.id !== currentSeason.id)
    : sortedSeasons;

  // Select only the requested server workspace, preserving the existing
  // all-mode and historical roster behavior without the unused client graph.
  const [Squad, Trainer] = await Promise.all([
    currentSeason && showSquad ? import("./TeamCurrentSquadWorkspace").then(module => module.default) : null,
    currentSeason && showTrainer ? import("./TeamCurrentTrainerWorkspace").then(module => module.default) : null,
  ]);

  return (
    <div className="space-y-6" data-testid="team-roster-overview">
      {currentSeason ? (
        <div
          className={
            showSquad && showTrainer ? "grid gap-8 xl:grid-cols-2" : "grid gap-8"
          }
        >
          {Squad && <Squad teamId={teamId} teamAgeGroup={teamAgeGroup} canManage={canManage}
            canManagePeople={canManagePeople} currentSeason={currentSeason} targets={targets}
            highlightInboundPlayerReleases={highlightInboundPlayerReleases} />}
          {Trainer && <Trainer tenantId={tenantId} teamId={teamId} canManage={canManage}
            canManagePeople={canManagePeople} currentSeason={currentSeason} />}
        </div>
      ) : (
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-4 py-5 text-sm text-[var(--muted)]">
          {teamSeasons.length > 0
            ? mode === "trainer"
              ? "Für die aktuelle Geschäftsjahr-Saison ist kein Trainerteam hinterlegt. Historische Saisons sind unten verfügbar."
              : mode === "squad"
                ? "Für die aktuelle Geschäftsjahr-Saison ist kein Kader hinterlegt. Historische Saisons sind unten verfügbar."
                : "Für die aktuelle Geschäftsjahr-Saison ist kein Kader hinterlegt. Historische Saisons sind unten verfügbar."
            : "Noch keine Team-Saison vorhanden. Für Kader und Trainerteam wird mindestens eine Team-Saison benötigt."}
        </div>
      )}

      {historicalSeasons.length > 0 ? (
        <TeamHistoricalSeasonRosters
          teamId={teamId}
          teamAgeGroup={teamAgeGroup}
          canManage={canManage}
          canManagePeople={canManagePeople}
          seasons={historicalSeasons}
          mode={mode}
        />
      ) : null}
    </div>
  );
}
