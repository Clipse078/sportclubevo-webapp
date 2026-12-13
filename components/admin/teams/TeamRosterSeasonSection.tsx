"use client";

import { useState } from "react";
import TeamSquadManagementCard from "@/components/admin/teams/TeamSquadManagementCard";
import TeamTrainerManagementCard from "@/components/admin/teams/TeamTrainerManagementCard";

type SquadMember = {
  version?: string;
  showInMatchPlan?: boolean;
  id: string;
  status: string;
  shirtNumber: number | null;
  positionLabel: string | null;
  isCaptain: boolean;
  isViceCaptain: boolean;
  isWebsiteVisible: boolean;
  sortOrder: number;
  remarks: string | null;
  person: {
    id: string;
    firstName: string;
    imageUrl?: string | null;
    lastName: string;
    displayName: string | null;
    email: string | null;
    phone: string | null;
    dateOfBirth?: string | null;
  };
};

type TrainerMember = {
  id: string;
  status: string;
  roleLabel: string | null;
  isWebsiteVisible: boolean;
  sortOrder: number;
  remarks: string | null;
  person: {
    id: string;
    firstName: string;
    imageUrl?: string | null;
    lastName: string;
    displayName: string | null;
    email: string | null;
    phone: string | null;
  };
};

export type TeamRosterSeasonEntry = {
  id: string;
  displayName: string;
  shortName: string | null;
  status: string;
  websiteVisible: boolean;
  infoboardVisible: boolean;
  squadWebsiteVisible?: boolean;
  trainerTeamWebsiteVisible?: boolean;
  season: {
    id: string;
    key: string;
    name: string;
    startDate: string;
    endDate: string;
    isActive: boolean;
  };
  playerSquadMembers?: SquadMember[];
  trainerTeamMembers?: TrainerMember[];
};

type RosterMode = "all" | "squad" | "trainer";

type Props = {
  teamId: string;
  teamAgeGroup: string | null;
  canManage: boolean;
  canManagePeople?: boolean;
  entry: TeamRosterSeasonEntry;
  anchorTargets?: boolean;
  mode?: RosterMode;
};

export default function TeamRosterSeasonSection({
  teamId,
  teamAgeGroup,
  canManage,
  canManagePeople = false,
  entry,
  anchorTargets = false,
  mode = "all",
}: Props) {
  const showSquad = mode === "all" || mode === "squad";
  const showTrainer = mode === "all" || mode === "trainer";

  return (
    <div className="space-y-6">
      <div className="border-b border-[var(--border)] pb-3">
        <p className="text-sm font-semibold text-[var(--foreground)]">{entry.season.name}</p>
        <p className="mt-0.5 text-sm text-[var(--muted)]">{entry.displayName}</p>
      </div>

      <div
        className={
          showSquad && showTrainer ? "grid gap-8 xl:grid-cols-2" : "grid gap-8"
        }
      >
        {showSquad ? (
          <TeamSquadManagementCard
            teamId={teamId}
            canManage={canManage}
            canManagePeople={canManagePeople}
            sectionId={anchorTargets ? "spielerkader" : undefined}
            teamSeason={{
              id: entry.id,
              displayName: entry.displayName,
              shortName: entry.shortName,
              status: entry.status,
              squadWebsiteVisible: entry.squadWebsiteVisible ?? true,
              season: entry.season,
              teamAgeGroup,
              playerSquadMembers: entry.playerSquadMembers ?? [],
            }}
          />
        ) : null}

        {showTrainer ? (
          <TeamTrainerManagementCard
            teamId={teamId}
            canManage={canManage}
            canManagePeople={canManagePeople}
            sectionId={anchorTargets ? "trainerteam" : undefined}
            teamSeason={{
              id: entry.id,
              displayName: entry.displayName,
              status: entry.status,
              trainerTeamWebsiteVisible: entry.trainerTeamWebsiteVisible ?? true,
              season: entry.season,
              trainerTeamMembers: entry.trainerTeamMembers ?? [],
            }}
          />
        ) : null}
      </div>
    </div>
  );
}

type HistoricalSeasonsProps = {
  teamId: string;
  teamAgeGroup: string | null;
  canManage: boolean;
  canManagePeople?: boolean;
  seasons: TeamRosterSeasonEntry[];
  mode?: RosterMode;
};

export function TeamHistoricalSeasonRosters({
  teamId,
  teamAgeGroup,
  canManage,
  canManagePeople = false,
  seasons,
  mode = "all",
}: HistoricalSeasonsProps) {
  const [selected, setSelected] = useState("");
  const entry = seasons.find((item) => item.id === selected) ?? seasons[0];

  if (!entry) {
    return null;
  }

  return (
    <details className="min-w-0 rounded-2xl border border-[var(--border)] bg-white">
      <summary className="cursor-pointer px-4 py-4 text-sm font-semibold marker:text-[var(--sce-primary)]">
        Weitere Saisons ({seasons.length})
      </summary>
      <div className="space-y-4 border-t border-[var(--border)] bg-[var(--surface-2)] p-3 sm:p-5">
        {seasons.length > 1 && (
          <label className="flex flex-wrap items-center gap-3 text-sm font-medium">
            Saison auswählen
            <select className="min-h-11 max-w-full rounded-xl border border-[var(--border-strong)] bg-white px-3 text-base"
              value={entry.id} onChange={(event) => setSelected(event.target.value)}>
              {seasons.map((item) => (
                <option key={item.id} value={item.id}>{item.season.name} · {item.displayName}</option>
              ))}
            </select>
          </label>
        )}
        <TeamRosterSeasonSection
          key={entry.id}
          teamId={teamId}
          teamAgeGroup={teamAgeGroup}
          canManage={canManage}
          canManagePeople={canManagePeople}
          entry={entry}
          mode={mode}
        />
      </div>
    </details>
  );
}
