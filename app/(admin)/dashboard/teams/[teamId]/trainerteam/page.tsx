import TeamRosterStaffNav from "@/components/admin/teams/TeamRosterStaffNav";
import { rosterActor } from "@/lib/org/roster-access";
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
  const planningSeasonId = team.isActive && season?.status === "ACTIVE" && await rosterActor(tenantId) ? season.season.id : undefined;
  const nav = <TeamRosterStaffNav teamId={teamId} active="staff" planningSeasonId={planningSeasonId} />;
  if (!team.isActive || !season || season.status !== "ACTIVE") return <div className="grid min-w-0 gap-4">{nav}{legacy}</div>;
  const rows = await listStaff({ tenantId, teamId, teamSeasonId: season.id });
  if (!rows) return <div className="grid min-w-0 gap-4">{nav}{legacy}</div>;
  const trainers = season.trainerTeamMembers.filter(m => m.status === "ACTIVE").length;
  return (
    <div className="grid min-w-0 gap-4">
      {nav}
      <p className="text-sm text-[var(--text-2)]">Eine Staff-Funktion beschreibt die Aufgabe im Team. Trainerzugänge werden separat verwaltet und bleiben beim Entfernen einer Funktion bestehen.</p>
      <TeamStaffPanel teamId={teamId} seasonId={season.id} season={season.season.name} teamName={team.name}
        rows={canManage ? rows : rows.map(row => ({ ...row, readDocuments: false, recordAttendance: false }))}
        canManage={canManage} />
      <details className="min-w-0 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] px-4 py-2 shadow-sm sm:px-5" open={trainers > 0}>
        <summary className="min-h-11 cursor-pointer rounded-lg py-3 text-base font-semibold marker:text-[var(--sce-primary)] focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]">Trainerzugänge · {trainers}</summary>
        <p className="mb-4 max-w-prose text-sm leading-relaxed text-[var(--text-2)]">Aktive Trainerzugänge erlauben auch die Verwaltung von Teamdokumenten. Diese Rechte gelten unabhängig von den Staff-Rollen.</p>
        {legacy}
      </details>
    </div>
  );
}
