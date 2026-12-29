import TeamParticipationSection from "@/components/admin/teams/TeamParticipationSection";
import { requireTeamCockpitAccess } from "@/lib/teams/team-cockpit-layout";
import { getUpcomingParticipationForTeam } from "@/lib/participation/queries";
import { SectionCard } from "@/components/ui/page";
import { notFound } from "next/navigation";
import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { readTeamSeasonData } from "@/lib/teams/team-season-read-access";
import { resolveTeamCommunicationAuthorization } from "@/lib/communication/team/team-communication-authorization";
import { resolvePlayerReleaseAccess } from "@/lib/match-squad/player-release-auth";

type Props = {
  params: Promise<{ teamId: string }>;
};

export default async function TeamTeilnahmenPage({ params }: Props) {
  const { teamId } = await params;
  const { tenantId, tenantKey, team, viewerId } = await requireTeamCockpitAccess(teamId);
  const teamSeasonId = team.currentTeamSeasonId;
  if (!teamSeasonId) {
    return (
      <SectionCard title="Teilnahmen">
        <p className="text-sm text-[var(--muted)]">
          {team.teamSeasons.length > 0
            ? "Für die aktuelle Geschäftsjahr-Saison sind keine Teilnahmen verfügbar."
            : "Noch keine Team-Saison vorhanden. Teilnahmen erfordern mindestens eine Team-Saison."}
        </p>
      </SectionCard>
    );
  }

  const session = await getRequestAuthSession();
  if (!session?.user || session.user.activeTenantId !== tenantId ||
      (session.user.effectiveUserId ?? session.user.id) !== viewerId) notFound();

  const scope = { tenantId, tenantKey, teamId, userId: viewerId };
  const result = await readTeamSeasonData(session.user, { teamId, teamSeasonId }, async () => {
    const [upcomingParticipation, commAuth, releaseAccess] = await Promise.all([
      getUpcomingParticipationForTeam(tenantId, teamSeasonId, teamId),
      resolveTeamCommunicationAuthorization(scope),
      resolvePlayerReleaseAccess({ ...scope, teamSeasonId }),
    ]);
    return { upcomingParticipation, commAuth, releaseAccess };
  });
  if (!result.ok) notFound();
  const { upcomingParticipation, commAuth, releaseAccess } = result.data;

  return (
    <TeamParticipationSection
      teamId={team.id}
      teamSeasonId={upcomingParticipation.teamSeasonId}
      initialUpcoming={upcomingParticipation}
      canSendEventCommunication={commAuth?.canSend === true}
      canManagePlayerRelease={releaseAccess?.canManageSource === true}
    />
  );
}
