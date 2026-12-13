import TeamStaffPanel from "@/components/admin/teams/TeamStaffPanel";
import { listStaff } from "@/lib/teams/staff-service";
import TeamRosterOverviewCard from "@/components/admin/teams/TeamRosterOverviewCard";
import { requireTeamCockpitAccess } from "@/lib/teams/team-cockpit-layout";

type Props = {
  params: Promise<{ teamId: string }>;
};

export default async function TeamTrainerteamPage({ params }: Props) {
  const { teamId } = await params;
  const { tenantId, team, canManage, canManagePeople } =
    await requireTeamCockpitAccess(teamId);

  const legacy = (
    <TeamRosterOverviewCard
      tenantId={tenantId}
      teamId={team.id}
      teamAgeGroup={team.ageGroup}
      canManage={canManage}
      canManagePeople={canManagePeople}
      teamSeasons={team.teamSeasons}
      currentTeamSeasonId={team.currentTeamSeasonId ?? null}
      mode="trainer"
    />
  );
  const season = team.teamSeasons.find(s => s.id === team.currentTeamSeasonId);
  if (!team.isActive || !season || season.status !== "ACTIVE") return legacy;
  const rows = await listStaff({ tenantId, teamId, teamSeasonId: season.id });
  if (!rows) return legacy;
  const trainers = season.trainerTeamMembers.filter(m => m.status === "ACTIVE").length;
  return (
    <div className="grid min-w-0 gap-4">
      <TeamStaffPanel teamId={teamId} seasonId={season.id} season={season.season.name}
        rows={canManage ? rows : rows.map(row => ({ ...row, readDocuments: false, recordAttendance: false }))}
        canManage={canManage} />
      <details className="rounded-2xl border border-[var(--border)] bg-white p-4" open={trainers > 0}>
        <summary className="cursor-pointer py-2 text-sm font-semibold">Trainerzugänge · {trainers}</summary>
        <p className="mb-4 text-sm text-[var(--muted)]">Aktive Trainerzugänge erlauben auch die Verwaltung von Teamdokumenten. Diese Rechte gelten unabhängig von den Staff-Rollen.</p>
        {legacy}
      </details>
    </div>
  );
}
