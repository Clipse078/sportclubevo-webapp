"use client";

import TeamVisibilityControls from "@/components/admin/teams/TeamVisibilityControls";

type Props = {
  teamId: string;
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
  websiteVisible,
  infoboardVisible,
  canManage,
}: Props) {
  return (
    <details
      className="max-w-full rounded-xl border border-[var(--border)] bg-white"
      data-testid="team-cockpit-header-bar"
    >
      <summary className="min-h-11 cursor-pointer px-4 py-3 text-sm font-semibold marker:text-[var(--sce-primary)]">Sichtbarkeit</summary>
      <div className="px-2 pb-2">
        <TeamVisibilityControls
          teamId={teamId}
          websiteVisible={websiteVisible}
          infoboardVisible={infoboardVisible}
          canManage={canManage}
        />
      </div>
    </details>
  );
}
