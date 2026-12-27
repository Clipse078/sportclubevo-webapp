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
  const { team, canManage, canDelete } = await requireTeamCockpitAccess(teamId);

  const displayTitle = buildTeamCockpitDisplayTitle(team);

  return (
    <PageShell fullWidth>
      <DetailPagePattern
        title={displayTitle}
        description={buildTeamCockpitMetaLine(team)}
        headerBadge={
          <Badge variant={team.isActive ? "success" : "outline"}>
            {team.isActive ? "Aktiv" : "Archiviert"}
          </Badge>
        }
        breadcrumbs={[
          { label: "Teams", href: "/dashboard/teams" },
          { label: displayTitle },
        ]}
        headerActions={
          <TeamCockpitVisibilityBar
            teamId={team.id}
            websiteVisible={team.websiteVisible}
            infoboardVisible={team.infoboardVisible}
            canManage={canManage}
          />
        }
        summary={
          <TeamCockpitNav
            teamId={team.id}
            canManage={canManage}
            canDelete={canDelete}
            showStandings={team.currentSeasonSfvMapping != null && team.currentSeasonPublication?.standingsEnabled !== false}
          />
        }
      >
        {children}
      </DetailPagePattern>
    </PageShell>
  );
}
