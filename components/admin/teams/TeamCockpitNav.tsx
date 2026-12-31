"use client";

import SceContextTabs from "@/components/sce/context-tabs/SceContextTabs";
import { SceContextTabProvider, useContextDetailTab } from "@/lib/context-tabs/use-context-detail-tab";
import {
  buildTeamBasePath,
  buildTeamCockpitTabNavigationConfig,
  isTabActive,
  type TeamCockpitTabId,
} from "@/lib/teams/team-cockpit-tab-config";

function TeamSectionPicker() {
  const { activeTab, visibleTabs, navigateToTab } = useContextDetailTab<TeamCockpitTabId>();
  return (
    <label className="flex min-w-0 flex-col gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 focus-within:ring-2 focus-within:ring-[var(--sce-primary)] sm:flex-row sm:items-center sm:gap-3 sm:py-0 xl:hidden">
      <span className="text-sm font-medium text-[var(--text-2)]">Teambereich</span>
      <select
        value={activeTab}
        onChange={(event) => {
          const tab = visibleTabs.find((item) => item.key === event.target.value);
          if (tab) navigateToTab(tab.key);
        }}
        className="min-h-12 w-full min-w-0 sm:flex-1 bg-transparent text-base font-semibold text-[var(--sce-primary)]"
      >
        {visibleTabs.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
      </select>
    </label>
  );
}

type Props = {
  teamId: string;
  canManage: boolean;
  canDelete: boolean;
  showStandings?: boolean;
  showMatches?: boolean;
  showAttendance?: boolean;
  showMaterial?: boolean;
};

/**
 * Team Cockpit secondary navigation — Finance-aligned `SceContextTabs` on route segments.
 */
export default function TeamCockpitNav({ teamId, canManage, canDelete, showStandings, showMatches, showAttendance, showMaterial }: Props) {
  const showAdministration = canManage || canDelete;
  const config = buildTeamCockpitTabNavigationConfig({
    teamId,
    showAdministration,
    showStandings,
    showMatches,
    showAttendance,
    showMaterial,
  });

  return (
    <SceContextTabProvider config={config}>
      <TeamSectionPicker />
      <div className="hidden xl:block">
        <SceContextTabs<TeamCockpitTabId>
          config={config}
          ariaLabel="Team Cockpit"
          testId="team-cockpit-nav"
          idPrefix="team-cockpit-tab"
        />
      </div>
    </SceContextTabProvider>
  );
}

export { buildTeamBasePath, isTabActive };
