"use client";

import { useState, type ReactNode } from "react";
import type { ActivityTabKey } from "./types";
import SceContextTabPanel from "@/lib/context-tabs/ContextTabPanel";

type Props = {
  tabKey: ActivityTabKey;
  activeTab: ActivityTabKey;
  children: ReactNode;
  /** Delay the first mount only. Never discard a visited editor's draft. */
  deferUntilActive?: boolean;
  className?: string;
  testId?: string;
};

/**
 * Activity tab panel — delegates to generic SCE Context Tab panel (preserves activity DOM ids).
 */
export default function ActivityTabPanel({
  tabKey,
  activeTab,
  deferUntilActive = false,
  children,
  className,
  testId,
}: Props) {
  const active = tabKey === activeTab;
  const [visited, setVisited] = useState(!deferUntilActive || active);
  if (active && !visited) setVisited(true);

  return (
    <SceContextTabPanel
      tabKey={tabKey}
      activeTab={activeTab}
      className={className}
      testId={testId}
      idPrefix="activity-tab"
    >
      {visited || active ? children : null}
    </SceContextTabPanel>
  );
}
