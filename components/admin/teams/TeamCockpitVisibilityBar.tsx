"use client";

import TeamVisibilityControls from "@/components/admin/teams/TeamVisibilityControls";

type Props = {
  teamId: string;
  teamSeasonId: string | null;
  seasonName?: string;
  seasonActive: boolean;
  websiteEnabledForTeam: boolean;
  infoboardEnabledForTeam: boolean;
  websiteVisible: boolean;
  infoboardVisible: boolean;
  canManage: boolean;
};

/**
 * TEAM-COCKPIT-PREMIUM-01D: shared workspace header controls — visibility
 * toggles preserved in the stable team context across all cockpit routes.
 */
export default function TeamCockpitVisibilityBar({
  teamId,
  teamSeasonId,
  seasonName,
  seasonActive,
  websiteEnabledForTeam,
  infoboardEnabledForTeam,
  websiteVisible,
  infoboardVisible,
  canManage,
}: Props) {
  return (
    <details
      className="min-w-0 max-w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] open:shadow-sm"
      data-testid="team-cockpit-header-bar"
    >
      <summary className="min-h-11 cursor-pointer rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)] px-4 py-3 text-sm font-semibold marker:text-[var(--sce-primary)]">Sichtbarkeit</summary>
      <div className="space-y-2 px-3 pb-3">
        <p className="text-xs text-[var(--text-2)]">
          {seasonName ?? "Keine aktuelle Team-Saison"}
          {canManage && seasonActive ? " · Änderungen werden sofort gespeichert." : ""}
        </p>
        <TeamVisibilityControls
          key={JSON.stringify([teamSeasonId, websiteVisible, infoboardVisible, websiteEnabledForTeam, infoboardEnabledForTeam])}
          teamId={teamId}
          teamSeasonId={teamSeasonId ?? undefined}
          websiteVisible={seasonActive && websiteEnabledForTeam && websiteVisible}
          infoboardVisible={seasonActive && infoboardEnabledForTeam && infoboardVisible}
          websiteBlocked={!websiteEnabledForTeam}
          infoboardBlocked={!infoboardEnabledForTeam}
          canManage={canManage && seasonActive && Boolean(teamSeasonId)}
        />
        {canManage && seasonActive && (!websiteEnabledForTeam || !infoboardEnabledForTeam) && (
          <p className="text-xs text-[var(--text-2)]">Team-Freigaben werden in den Team-Einstellungen verwaltet.</p>
        )}
      </div>
    </details>
  );
}
