import { effectiveSportOffer } from "@/lib/tenant-runtime/sport-offer-profile";
import {canUseTeamOrderCart} from "@/lib/club-operations/team-order-cart-actions";
import { canViewTeamMaterial } from "@/lib/club-operations/team-material-access";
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
  const { team, canManage, canDelete, canViewAttendance,tenantId,viewerId } = await requireTeamCockpitAccess(teamId);
  const showMaterial=await canViewTeamMaterial(tenantId,viewerId)||Boolean(team.currentTeamSeasonId&&await canUseTeamOrderCart(tenantId,viewerId,team.id,team.currentTeamSeasonId));

  const displayTitle = buildTeamCockpitDisplayTitle(team);
  const seasonStatus = !team.isActive ? "Archiviert" : !team.currentTeamSeasonId ? "Nicht zugeordnet" :
    team.currentSeasonPublication?.seasonStatus === "ACTIVE" ? "Aktiv" :
      team.currentSeasonPublication?.seasonStatus === "ARCHIVED" ? "Archiviert" : "Inaktiv";
  const { showMatches, showStandings } = effectiveSportOffer({ hasSeason: Boolean(team.currentTeamSeasonId), tournamentOnly: team.currentSeasonPublication?.tournamentOnly, standingsEnabled: team.currentSeasonPublication?.standingsEnabled, hasLeagueProvider: team.currentSeasonSfvMapping != null });

  return (
    <PageShell fullWidth>
      <DetailPagePattern
        title={displayTitle}
        description={buildTeamCockpitMetaLine(team)}
        headerBadge={
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant={seasonStatus === "Aktiv" ? "success" : "outline"}>
              {seasonStatus}
            </Badge>
            {team.currentSeasonPublication?.tournamentOnly === true && <Badge variant="outline">Turnierbetrieb</Badge>}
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
            showStandings={showStandings}
          />
        }
      >
        {children}
      </DetailPagePattern>
    </PageShell>
  );
}
