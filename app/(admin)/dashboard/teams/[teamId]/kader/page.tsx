import TeamRosterStaffNav from "@/components/admin/teams/TeamRosterStaffNav";
import { rosterActor } from "@/lib/org/roster-access";
import { squadDestinations } from "@/lib/teams/squad-change";
import TeamRosterOverviewCard from "@/components/admin/teams/TeamRosterOverviewCard";
import { requireTeamCockpitAccess } from "@/lib/teams/team-cockpit-layout";

type Props = {
  params: Promise<{ teamId: string }>;
  searchParams: Promise<{ freigegebeneSpieler?: string }>;
};

export default async function TeamKaderPage({ params, searchParams }: Props) {
  const { teamId } = await params;
  const query = await searchParams;
  const { tenantId, team, canManage, canManagePeople } =
    await requireTeamCockpitAccess(teamId);

  const current = team.teamSeasons.find(s => s.id === team.currentTeamSeasonId);
  const targets = canManage && team.isActive && current?.status === "ACTIVE"
    ? await squadDestinations(tenantId, current.season.id, new Date(current.season.endDate), teamId)
    : [];
  const planningSeasonId = team.isActive && current?.status === "ACTIVE" && await rosterActor(tenantId) ? current.season.id : undefined;
  return (
    <div className="grid min-w-0 gap-4">
    <TeamRosterStaffNav teamId={teamId} active="squad" planningSeasonId={planningSeasonId} />
    <TeamRosterOverviewCard
      tenantId={tenantId}
      teamId={team.id}
      teamAgeGroup={team.ageGroup}
      canManage={canManage}
      canManagePeople={canManagePeople}
      teamSeasons={team.teamSeasons}
      currentTeamSeasonId={team.currentTeamSeasonId ?? null}
      targets={targets}
      mode="squad"
      highlightInboundPlayerReleases={query.freigegebeneSpieler === "1"}
    />
    </div>
  );
}
