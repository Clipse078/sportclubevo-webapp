import type { ReactNode } from "react";
import TeamCockpitNav from "@/components/admin/teams/TeamCockpitNav";
import TeamCockpitVisibilityBar from "@/components/admin/teams/TeamCockpitVisibilityBar";
import {
  buildTeamCockpitDisplayTitle,
  buildTeamCockpitMetaLine,
  requireTeamCockpitAccess,
} from "@/lib/teams/team-cockpit-layout";
import { PageShell } from "@/components/ui/page";
import { DetailPagePattern } from "@/components/ui/patterns";
import { Badge } from "@/components/ui";
import { auth } from "@/auth";
import { canShowTeamMaterial, resolveTeamMaterialActor } from "@/lib/club-operations/team-material-access";

type LayoutProps = {
  children: ReactNode;
  params: Promise<{ teamId: string }>;
};

/**
 * TEAM-COCKPIT-PREMIUM-01D: shared Team Cockpit workspace shell.
 * Authorization and tenant-scoped team lookup run here so nested routes
 * inherit the same boundary without bypassing access checks.
 */
export default async function TeamCockpitLayout({
  children,
  params,
}: LayoutProps) {
  const { teamId } = await params;
  const { viewerId, tenantId, tenant, team, canManage, canDelete, canViewAttendance } = await requireTeamCockpitAccess(teamId);

  const materialActor = resolveTeamMaterialActor((await auth())?.user, { viewerId, tenantId, timezone: tenant.timezone });
  const showMaterial = materialActor ? await canShowTeamMaterial(materialActor).catch(() => false) : false;
  const displayTitle = buildTeamCockpitDisplayTitle(team);
  const showMatches = team.currentSeasonPublication?.tournamentOnly !== true;

  return (
    <PageShell fullWidth>
      <DetailPagePattern
        title={displayTitle}
        description={buildTeamCockpitMetaLine(team)}
        headerBadge={
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant={team.isActive ? "success" : "outline"}>
              {team.isActive ? "Aktiv" : "Archiviert"}
            </Badge>
            {!showMatches && <Badge variant="outline">Turnierbetrieb</Badge>}
          </div>
        }
        breadcrumbs={[
          { label: "Teams", href: "/dashboard/teams" },
          { label: displayTitle },
        ]}
        headerActions={
          <TeamCockpitVisibilityBar
            teamId={team.id}
            teamSeasonId={team.currentTeamSeasonId}
            seasonName={team.currentSeasonPublication?.seasonName}
            seasonActive={team.isActive && team.currentSeasonPublication?.seasonStatus === "ACTIVE"}
            websiteEnabledForTeam={team.websiteVisible}
            infoboardEnabledForTeam={team.infoboardVisible}
            websiteVisible={team.currentSeasonPublication?.websiteVisible === true}
            infoboardVisible={team.currentSeasonPublication?.infoboardVisible === true}
            canManage={canManage}
          />
        }
        summary={
          <TeamCockpitNav
            teamId={team.id}
            canManage={canManage}
            canDelete={canDelete}
            showAttendance={canViewAttendance}
            showMaterial={showMaterial}
            showMatches={showMatches}
            showStandings={team.currentSeasonSfvMapping != null && team.currentSeasonPublication?.standingsEnabled !== false}
          />
        }
      >
        {children}
      </DetailPagePattern>
    </PageShell>
  );
}
