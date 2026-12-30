import { listStaff } from "@/lib/teams/staff-service";
import { PersonAvatar } from "@/components/shared/PersonAvatar";
﻿import TeamCockpitOverviewContent from "@/components/admin/teams/overview/TeamCockpitOverviewContent";
import ContextRelatedTasksPanel from "@/components/admin/aufgaben/contextual/ContextRelatedTasksPanel";
import {
  TEAM_COCKPIT_CATEGORY_LABELS,
  TEAM_COCKPIT_PARTICIPATION_TYPE_LABELS,
  requireTeamCockpitAccess,
} from "@/lib/teams/team-cockpit-layout";
import { buildTeamCockpitMetrics } from "@/lib/teams/team-cockpit-metrics";
import { getTeamCockpitSportingData } from "@/lib/teams/team-cockpit-sporting-data";
import { getTeamTrainingSchedule } from "@/lib/teams/team-training-schedule";
import { getOrgUnits } from "@/lib/org/queries";
import { getEligibleCompetitions } from "@/lib/competitions/queries";
import { auth } from "@/auth";
import { readCockpitTeamInventory } from "@/lib/club-operations/team-inventory-reader";
import TeamMaterialSummary from "@/components/admin/teams/overview/TeamMaterialSummary";
import { resolveTeamDocumentAccess } from "@/lib/teams/team-document-auth";
import { getTenantClubCrestUrlCached } from "@/lib/server/request-cache";

type Props = {
  params: Promise<{
    teamId: string;
  }>;
};

export default async function TeamOverviewPage({ params }: Props) {
  const { teamId } = await params;
  const { viewerId, tenantId, tenantKey, tenant, team, canManage, canViewAttendance } =
    await requireTeamCockpitAccess(teamId);

  const session = await auth();
  const photoAccess =
    session?.user?.id != null
      ? await resolveTeamDocumentAccess({
          userId: session.user.id,
          membershipId: session.user.activeMembershipId,
          tenantId,
          tenantKey,
          teamId,
        })
      : null;
  const canManagePhoto = photoAccess?.canManageDocuments ?? false;
  const materialPromise = session?.user?.id === viewerId && !session.user.isImpersonating &&
    (!session.user.effectiveUserId || session.user.effectiveUserId === viewerId) &&
    (!session.user.actorUserId || session.user.actorUserId === viewerId)
    ? readCockpitTeamInventory({ tenantId, userId: viewerId, teamId, today: new Intl.DateTimeFormat("sv-SE", {
        timeZone: tenant.timezone || "UTC",
      }).format(new Date()) }).catch(() => null)
    : Promise.resolve(null);

  const activeSeason =
    team.teamSeasons.find((entry) => entry.id === team.currentTeamSeasonId) ?? null;

  const roles = activeSeason ? await listStaff({ tenantId, teamId, teamSeasonId: activeSeason.id }) : [];
  const staff = new Map<string, { name: string; imageUrl: string | null }>();
  for (const { person, status } of activeSeason?.trainerTeamMembers ?? []) {
    if (status === "ACTIVE") staff.set(person.id, {
      name: person.displayName || [person.firstName, person.lastName].join(" "), imageUrl: person.imageUrl,
    });
  }
  for (const row of roles ?? []) staff.set(row.personId, row);

  function portraits(members: NonNullable<typeof activeSeason>["playerSquadMembers"] | NonNullable<typeof activeSeason>["trainerTeamMembers"]) {
    return members?.filter((member) => member.status === "ACTIVE").slice(0, 3).map(({ id, person }) => (
      <span key={id} className="rounded-full ring-2 ring-white">
        <PersonAvatar name={person.displayName || [person.firstName, person.lastName].join(" ")} imageUrl={person.imageUrl} size={28} />
      </span>
    ));
  }

  const showMatches = activeSeason?.tournamentOnly !== true;
  const showStandings = showMatches && team.currentSeasonSfvMapping != null && activeSeason?.standingsEnabled !== false;
  const tenantClubCrestUrlPromise = showMatches && activeSeason
    ? getTenantClubCrestUrlCached(tenantId)
    : Promise.resolve(null);

  const [availableOrgUnits, availableCompetitions, trainingSchedule, sportingData] =
    await Promise.all([
      getOrgUnits(tenantId),
      getEligibleCompetitions(tenantId),
      team.currentTeamSeasonId
        ? getTeamTrainingSchedule(tenantId, team.currentTeamSeasonId)
        : Promise.resolve([]),
      showMatches && team.currentTeamSeasonId && activeSeason
        ? tenantClubCrestUrlPromise.then((tenantLogoUrl) =>
            getTeamCockpitSportingData({
            tenantId,
            tenantClubName: tenant.name,
            tenantLogoUrl,
            teamId: team.id,
            teamSeasonId: team.currentTeamSeasonId!,
            seasonKey: activeSeason.season.key,
            teamDisplayName: team.displayName ?? team.name,
            teamShortName: team.shortName,
            canonicalCompetition: team.competition
              ? {
                  name: team.competition.name ?? "",
                  shortName: team.competition.shortName,
                }
              : null,
            sfvMapping: team.currentSeasonSfvMapping,
            includeStandings: showStandings,
            limits: { nextMatches: 1, results: 1 },
          }),
          )
        : Promise.resolve(null),
    ]);

  const cockpitMetrics = buildTeamCockpitMetrics({
    team,
    categoryLabels: TEAM_COCKPIT_CATEGORY_LABELS,
    participationTypeLabels: TEAM_COCKPIT_PARTICIPATION_TYPE_LABELS,
  });

  const formatConfig = {
    locale: tenant?.locale,
    timezone: tenant?.timezone,
  };

  const material = await materialPromise;
  return (
    <TeamCockpitOverviewContent
      team={team}
      nextMatch={sportingData?.nextMatches[0] ?? null}
      latestResult={sportingData?.results[0] ?? null}
      standings={sportingData?.standings ?? null}
      showStandings={showStandings}
      showMatches={showMatches}
      trainingSchedule={trainingSchedule}
      composition={{
        showAttendance: canViewAttendance,
        seasonLabel: cockpitMetrics.seasonLabel,
        players: portraits(activeSeason?.playerSquadMembers ?? []),
        coaches: Array.from(staff.entries()).slice(0, 3).map(([id, person]) => (
          <span key={id} className="rounded-full ring-2 ring-white">
            <PersonAvatar name={person.name} imageUrl={person.imageUrl} size={28} />
          </span>
        )),
      }}
      playerCount={cockpitMetrics.playerCount}
      trainerCount={staff.size}
      formatConfig={formatConfig}
      canManage={canManage}
      canManagePhoto={canManagePhoto}
      availableOrgUnits={availableOrgUnits.map((ou) => ({
        id: ou.id,
        name: ou.name,
        key: ou.key,
        type: ou.type,
      }))}
      availableCompetitions={availableCompetitions.map((c) => ({
        id: c.id,
        officialName: c.officialName,
        shortName: c.shortName,
      }))}
      materialPanel={material !== null ? <TeamMaterialSummary teamId={team.id} material={material} /> : null}
      relatedTasksPanel={
        <ContextRelatedTasksPanel
          contextType="TEAM"
          contextId={team.id}
          locale={tenant?.locale ?? "de-CH"}
          timeZone={tenant?.timezone ?? "Europe/Zurich"}
        />
      }
    />
  );
}
