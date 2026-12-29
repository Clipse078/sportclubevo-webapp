import { notFound } from "next/navigation";
import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { readTeamAttendance } from "@/lib/attendance/team-read-access";
import { hasStaffAccess } from "@/lib/teams/staff-service";
import TeamAttendanceSection from "@/components/admin/teams/TeamAttendanceSection";
import { requireTeamCockpitAccess } from "@/lib/teams/team-cockpit-layout";
import { getTeamAttendanceOverview } from "@/lib/attendance/queries";
import { SectionCard } from "@/components/ui/page";

type Props = {
  params: Promise<{ teamId: string }>;
};

export default async function TeamAnwesenheitPage({ params }: Props) {
  const { teamId } = await params;
  const { tenantId, team, canManage, viewerId, canViewAttendance } = await requireTeamCockpitAccess(teamId);

  const teamSeasonId = team.currentTeamSeasonId;
  if (!teamSeasonId) {
    return (
      <SectionCard title="Anwesenheit">
        <p className="text-sm text-[var(--muted)]">
          {team.teamSeasons.length > 0
            ? "Für die aktuelle Geschäftsjahr-Saison ist keine Anwesenheit verfügbar."
            : "Noch keine Team-Saison vorhanden. Anwesenheit erfordert mindestens eine Team-Saison."}
        </p>
      </SectionCard>
    );
  }

  if (!canViewAttendance) notFound();
  const session = await getRequestAuthSession();
  if (!session?.user || session.user.activeTenantId !== tenantId ||
      (session.user.effectiveUserId ?? session.user.id) !== viewerId) notFound();
  const result = await readTeamAttendance(session.user, { teamId, teamSeasonId }, async () => {
    const [overview, staff] = await Promise.all([
      getTeamAttendanceOverview(tenantId, teamSeasonId),
      canManage ? false : hasStaffAccess({ tenantId, teamId, teamSeasonId, userId: viewerId }, "recordAttendance"),
    ]);
    return { overview, staff };
  });
  if (!result.ok) notFound();

  return (
    <TeamAttendanceSection
      teamId={team.id}
      teamSeasonId={teamSeasonId}
      initialOverview={result.data.overview}
      canManage={(canManage && result.canManage) || result.data.staff}
    />
  );
}
